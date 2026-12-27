// Physical backup and restore rehearsal. Both clusters are in memory and cannot open user data.
import { database, migrate } from "../apps/api/src/db.ts";
import { seed } from "../apps/api/src/seed.ts";
import { search } from "../apps/api/src/search.ts";
import { answer } from "../apps/api/src/assistant.ts";
import { createApp } from "../apps/api/src/app.ts";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";

const ai = "http://127.0.0.1:1";
const reviewer = randomBytes(32).toString("hex");
const db = await database();
let archive;
try {
  await migrate(db);
  await seed(db, false);
  assert.equal((await search(db, "en", "IS 4151", ai)).items.length, 0);
  assert.equal(
    (await answer(db, { language: "en", text: "two factories", context: {} }, ai)).status,
    "limited",
  );
  const stage = createApp(db, { ai, fixtures: false, reviewer }).listen(0, "127.0.0.1");
  await once(stage, "listening");
  try {
    for (const { id, version } of await db.rows(
      "SELECT id,version FROM sources WHERE state='staged' AND id IN ('productsI','productsII','guideProducts','limsScope')",
    )) {
      const response = await fetch(
        "http://127.0.0.1:" + stage.address().port + "/v1/admin/sources/" + id,
        {
          method: "POST",
          headers: { authorization: "Bearer " + reviewer, "content-type": "application/json" },
          body: JSON.stringify({
            action: "publish",
            expectedVersion: version,
            reason: "Disposable rehearsal only",
          }),
        },
      );
      assert.equal(response.status, 204, id);
    }
  } finally {
    stage.close();
  }
  assert.deepEqual(
    (await answer(db, { language: "en", text: "two factories", context: {} }, ai)).retrieval.ids,
    ["sites"],
  );
  assert.equal(
    (await answer(db, { language: "en", text: "lab for IS 2347", context: {} }, ai)).blocks[0]
      .sources[0].id,
    "limsScope",
  );
  const [release] = await db.rows("SELECT version FROM sources WHERE id='productsI'");
  assert.equal((await search(db, "en", "IS 4151", ai)).items[0].id, "I327");
  const server = createApp(db, { ai, fixtures: false, reviewer }).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/v1/admin/sources/productsI",
      {
        method: "POST",
        headers: { authorization: "Bearer " + reviewer, "content-type": "application/json" },
        body: JSON.stringify({
          action: "withdraw",
          expectedVersion: release.version,
          reason: "Isolated restore rehearsal",
        }),
      },
    );
    assert.equal(r.status, 204);
  } finally {
    server.close();
  }
  archive = await db.snapshot();
} finally {
  await db.close();
}
const start = performance.now();
const restored = await database(undefined, "memory://", archive);
try {
  await migrate(restored);
  await seed(restored, true);
  const a = await answer(restored, { language: "en", text: "IS 4151", context: {} }, ai);
  assert.equal(a.status, "limited");
  assert.equal(a.standards.length, 0);
  assert.equal((await search(restored, "en", "IS 4151", ai)).items.length, 0);
  assert.equal((await search(restored, "en", "laptop", ai)).items[0].id, "II2");
  assert.equal(
    (await restored.rows("SELECT count(*)::int AS n FROM audit_events WHERE action='withdraw'"))[0]
      .n,
    1,
  );
  console.log(
    JSON.stringify({
      restoredMs: Math.round(performance.now() - start),
      snapshotBytes: archive.size,
      withdrawnSuppressed: true,
      auditPreserved: true,
      unaffectedSearch: true,
    }),
  );
} finally {
  await restored.close();
}
