import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { database, migrate, type Database } from "../src/db.js";
import { seed } from "../src/seed.js";
import { createApp } from "../src/app.js";
import { coverage, alertConditions } from "../src/operations.js";
import { provision, verifyRuntime, settings } from "../src/runtime.js";
import { answer } from "../src/assistant.js";

// Always disposable. The role rehearsal cannot touch the external CI database.
const db = await database();
const ai = "http://127.0.0.1:1";
const shared = { key: randomBytes(32).toString("hex"), general: 3, ask: 1 };
const role = async <T>(job: (d: Database) => Promise<T>) =>
  db.tx(async (sql) => {
    await sql.exec("SET LOCAL ROLE bis_runtime");
    return job({ ...sql, tx: (fn) => fn(sql), close: async () => {} });
  });
before(async () => {
  await migrate(db);
  await seed(db, true);
  const p = randomBytes(24).toString("hex");
  await provision(db, p);
  await provision(db, p);
});
after(async () => db.close());
async function listener(d: Database = db, draining = false) {
  const server = createApp(d, { ai, fixtures: false, shared, draining: () => draining }).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("No socket");
  return { server, url: "http://127.0.0.1:" + addr.port };
}

test("runtime role serves grounded answers but cannot replace evidence or remove audit history", async () => {
  await assert.rejects(verifyRuntime(db), /restricted/);
  await role(async (d) => {
    await verifyRuntime(d);
    const a = await answer(d, { language: "en", text: "bike helmet", context: {} }, ai);
    assert.equal(a.standards[0]?.id, "I327");
    assert.equal((await coverage(d)).guides, 24);
    await d.rows(
      "INSERT INTO audit_events(actor,action,subject,reason) VALUES('reviewer','read','test','role rehearsal')",
    );
  });
  for (const sql of [
    "DELETE FROM audit_events",
    "UPDATE product_index SET title_en='x'",
    "UPDATE source_versions SET checked=CURRENT_DATE",
    "CREATE TABLE public.evil_copy(x int)",
    "DELETE FROM interactions",
  ]) {
    await assert.rejects(
      role((d) => d.exec(sql)),
      /permission denied/,
    );
  }
});
test("active counts exclude withdrawn and expired evidence", async () => {
  assert.equal((await coverage(db)).products, 251);
  try {
    await db.rows("UPDATE sources SET state='withdrawn' WHERE id='productsII'");
    assert.equal((await coverage(db)).products, 200);
  } finally {
    await db.rows("UPDATE sources SET state='published' WHERE id='productsII'");
  }
  await assert.rejects(
    db.tx(async (s) => {
      await s.rows(
        "UPDATE source_versions SET checked=CURRENT_DATE-91 WHERE source_id LIKE 'guide%'",
      );
      assert.equal((await coverage(s)).guides, 0);
      throw Error("rollback test");
    }),
    /rollback test/,
  );
  assert.equal((await coverage(db)).guides, 24);
});
test("two API processes share the same atomic invite budget and omit client data from metrics", async (t) => {
  const a = await listener(),
    b = await listener();
  t.after(() => {
    a.server.close();
    b.server.close();
  });
  t.mock.method(Date, "now", () => 1800000001000);
  const user = "isolated-user";
  const request = (url: string, invite: string) =>
    fetch(url + "/v1/coverage?q=secret-example", { headers: { "x-bis-invite": invite } });
  assert.equal((await fetch(a.url + "/v1/coverage")).status, 403);
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => request(i % 2 ? a.url : b.url, user)),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 3);
  const limited = results.filter((r) => r.status === 429);
  assert.equal(limited.length, 5);
  assert.equal(limited[0]?.headers.get("retry-after"), "59");
  assert.equal((await request(b.url, "other-user")).status, 200);
  const rows = await db.rows("SELECT bucket FROM request_budgets");
  assert.equal(rows.length, 2);
  assert.doesNotMatch(JSON.stringify(rows), /isolated-user|other-user/);
  const text = await (await fetch(a.url + "/metrics")).text();
  assert.match(text, /bis_http_requests_total/);
  assert.doesNotMatch(text, /isolated-user|secret-example/);
  t.mock.restoreAll();
  assert.equal((await request(a.url, user)).status, 200);
});
test("unavailable database or draining instance fails readiness while liveness remains available", async (t) => {
  const broken = {
    ...db,
    rows: async () => {
      throw Error("sensitive database detail");
    },
  };
  for (const item of [await listener(broken), await listener(db, true)]) {
    t.after(() => {
      item.server.close();
    });
    const r = await fetch(item.url + "/health/ready");
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { ok: false });
    assert.equal((await fetch(item.url + "/health/live")).status, 200);
  }
});
test("alerts suppress only expected staging gaps and always surface failed dependencies", () => {
  const input = {
    api: true,
    inference: true,
    expired: 0,
    products: 0,
    guides: 0,
    operators: false,
    allowStaged: true,
  };
  assert.deepEqual(alertConditions(input), []);
  assert.deepEqual(alertConditions({ ...input, allowStaged: false }), [
    "missing-coverage",
    "missing-operators",
  ]);
  assert.deepEqual(alertConditions({ ...input, expired: 1, inference: false, api: false }), [
    "api",
    "inference",
    "expired-evidence",
  ]);
  assert.deepEqual(
    alertConditions({ ...input, allowStaged: false, products: 251, guides: 24, operators: true }),
    [],
  );
});
test("independent secrets and invalid configuration stay fail closed", () => {
  const key = randomBytes(24).toString("hex");
  assert.throws(() => settings({ EDITOR_KEY: key, RATE_KEY: key }), /distinct/);
  assert.throws(
    () => settings({ BIS_DB_ROLE: "bis_runtime", BIS_DB_PASSWORD: key, REVIEWER_KEY: key }),
    /distinct/,
  );
  assert.throws(
    () => settings({ NODE_ENV: "production", DATABASE_URL: "postgresql://[" + key }),
    (e) => !String(e).includes(key),
  );
});
test("managed PostgreSQL requires explicit verified TLS and conflicting credentials fail closed", () => {
  const env = { NODE_ENV: "production", DATABASE_URL: "postgresql://user@host/db" };
  assert.throws(() => settings(env), /verify-full/);
  assert.throws(() =>
    settings({ ...env, DATABASE_URL: env.DATABASE_URL + "?sslmode=verify-full&sslmode=disable" }),
  );
  assert.throws(() => settings({ ...env, DATABASE_URL_FILE: "unused" }), /Conflicting/);
  assert.throws(() => settings({ ...env, BIS_DB_ROLE: "bis_runtime" }));
  assert.doesNotThrow(() =>
    settings({ ...env, DATABASE_URL: env.DATABASE_URL + "?sslmode=verify-full" }),
  );
});
