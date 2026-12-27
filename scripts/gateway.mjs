// A disposable integration check between the built web proxy, restricted API and DB.
// Simulates the trusted invite header after TLS termination. The Linux test covers nginx.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";
import { database, migrate } from "../apps/api/src/db.ts";
import { seed } from "../apps/api/src/seed.ts";
import { createApp } from "../apps/api/src/app.ts";
import { provision, verifyRuntime } from "../apps/api/src/runtime.ts";

const db = await database();
const origin = "https://localhost:8443";
const value = () => randomBytes(32).toString("hex");
const reviewer = value(),
  account = randomUUID(),
  session = randomBytes(32).toString("base64url");
let api, web, frontend;
try {
  await migrate(db);
  await seed(db, false);
  await provision(db, value());
  // Synthetic account and session in the isolated DB. Browser tests exercise real WebAuthn.
  await db.rows("INSERT INTO accounts VALUES($1,'demo','demo',0,now())", [account]);
  await db.rows("INSERT INTO private_sessions(digest,owner_id) VALUES($1,$2)", [
    createHash("sha256").update(session).digest("hex"),
    account,
  ]);
  await db.exec("SET ROLE bis_runtime");
  await verifyRuntime(db);
  api = createApp(db, {
    ai: "http://127.0.0.1:1",
    fixtures: false,
    origin,
    shared: { key: value(), ask: 2 },
    reviewer,
    reviewerAccount: account,
    requireAccounts: true,
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  process.env.API_ORIGIN = "http://127.0.0.1:" + api.address().port;
  process.env.BIS_ORIGIN = origin;
  process.env.BIS_EDGE = "1";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  process.env.NODE_ENV = "production";
  frontend = next({ dev: false, dir: "apps/web", hostname: "127.0.0.1" });
  await frontend.prepare();
  web = createServer(frontend.getRequestHandler()).listen(0, "127.0.0.1");
  await once(web, "listening");
  const root = "http://127.0.0.1:" + web.address().port + "/api/";
  const invited = { "x-bis-invite": "trial" };
  const role = { ...invited, "x-bis-role-key": reviewer, cookie: "__Host-bis=" + session, origin };
  const call = (path, headers = invited, body) =>
    fetch(root + path, {
      headers: { "content-type": "application/json", ...headers },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    });
  assert.equal((await call("coverage", {})).status, 403);
  assert.equal((await call("admin", invited)).status, 401);
  const info = await call("admin", role);
  assert.equal(info.status, 200);
  const source = (await info.json()).sources.find((s) => s.id === "guideProducts");
  assert.equal(source.state, "staged");
  const path = "admin/sources/" + source.id;
  const decision = {
    action: "publish",
    expectedVersion: source.version,
    reason: "Isolated release rehearsal",
  };
  assert.equal(
    (await call(path, { ...role, origin: "https://other.invalid" }, decision)).status,
    403,
  );
  assert.equal((await call(path, role, decision)).status, 204);
  assert.equal((await (await call("coverage")).json()).guides, 17);
  const prompt = { text: "two factories", language: "en" };
  const result = await (await call("ask", invited, prompt)).json();
  assert.deepEqual(result.retrieval?.ids, ["sites"]);
  assert.equal((await call(path, role, { ...decision, action: "withdraw" })).status, 204);
  const suppressed = await (await call("ask", invited, prompt)).json();
  assert.equal(suppressed.status, "limited");
  assert.equal(suppressed.blocks.length, 0);
  const denied = await call("ask", invited, prompt);
  assert.equal(denied.status, 429);
  assert.ok(denied.headers.get("retry-after"));
  assert.equal((await call("ask", { "x-bis-invite": "second" }, prompt)).status, 200);
  const logout = await call("private/logout", role, {});
  assert.match(
    logout.headers.get("set-cookie") ?? "",
    /__Host-bis=;.*HttpOnly.*SameSite=Strict.*Max-Age=0.*Secure/,
  );
  assert.equal((await call("admin", role)).status, 401);
  console.log(
    "Invited gateway passed. Role, origin, publication, withdrawal, budget, cookie and logout verified.",
  );
} finally {
  web?.close();
  web?.closeAllConnections();
  await frontend?.close();
  api?.close();
  api?.closeAllConnections();
  await db.close();
}
