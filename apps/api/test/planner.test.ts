import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { Insight, Plan, RelatedItem, Standard } from "@bis/contracts";
import { database, migrate } from "../src/db.js";
import { seed } from "../src/seed.js";
import { createApp } from "../src/app.js";
import { provision } from "../src/runtime.js";
import { certificationPlan } from "../src/plan.js";
import { insights } from "../src/reviews.js";

const db = await database();
const reviewer = "r".repeat(40);
const server = createApp(db, { ai: "http://127.0.0.1:1", fixtures: false, reviewer }).listen(
  0,
  "127.0.0.1",
);
await once(server, "listening");
const addr = server.address();
if (!addr || typeof addr === "string") throw Error("No socket");
const root = "http://127.0.0.1:" + addr.port + "/v1/";
before(async () => {
  await migrate(db);
  await seed(db, true);
});
after(async () => {
  server.close();
  await db.close();
});
async function get<T>(path: string) {
  const r = await fetch(root + path);
  assert.equal(r.status, 200, path);
  return (await r.json()) as T;
}
async function withdrawn(id: string, job: () => Promise<void>) {
  await db.rows("UPDATE sources SET state='withdrawn' WHERE id=$1", [id]);
  try {
    await job();
  } finally {
    await db.rows("UPDATE sources SET state='published' WHERE id=$1", [id]);
  }
}

test("plan follows the listed scheme and factory location using stored guide text", async () => {
  const cards = await db.rows<{ slug: string; body_hi: string; locator: string }>(
    "SELECT slug,body_hi,locator FROM service_guides",
  );
  for (const [listing, origin, route, covered, count] of [
    ["I260", "india", "schemeI", true, 12],
    ["I260", "abroad", "fmcs", true, 4],
    ["II2", "india", "schemeII", true, 4],
    ["II2", "abroad", "schemeII", false, 4],
  ] as const) {
    const plan = await get<Plan>(`plan?listing=${listing}&version=3&origin=${origin}&language=hi`);
    assert.equal(plan.route, route);
    assert.equal(plan.covered, covered);
    assert.equal(plan.steps.length, count);
    assert.equal(plan.unavailable, 0);
    for (const step of plan.steps) {
      const card = cards.find((c) => c.slug === step.id);
      assert.equal(step.text, card?.body_hi);
      assert.equal(step.source.locator, card?.locator);
    }
  }
});
test("plan rejects bad input and hides withdrawn evidence", async () => {
  for (const [path, status] of [
    ["plan?listing=X0&version=3", 400],
    ["plan?listing=I260&version=3&extra=1", 400],
    ["plan?listing=I260&version=1", 404],
    ["plan?listing=I999&version=3", 404],
    ["related?listing=I260", 400],
  ] as const)
    assert.equal((await fetch(root + path)).status, status, path);
  await withdrawn("guideProducts", async () => {
    const plan = await get<Plan>("plan?listing=I260&version=3");
    assert.equal(plan.steps.length, 0);
    assert.equal(plan.unavailable, 12);
  });
  await withdrawn("productsI", async () => {
    assert.equal((await fetch(root + "plan?listing=I260&version=3")).status, 404);
    assert.deepEqual(await get("related?listing=I260&version=3"), []);
    const others = await get<RelatedItem[]>("related?listing=II2&version=3");
    assert.ok(others.length && others.every((r) => r.scheme === "II"));
  });
});
test("related entries separate a shared standard from similar products", async () => {
  const laptop = await get<RelatedItem[]>("related?listing=II2&version=3");
  const shared = laptop.filter((r) => r.relation === "same_standard");
  assert.equal(shared.length, 3);
  assert.ok(shared.every((r) => r.designation.includes("62368")));
  assert.ok(!laptop.some((r) => r.id === "II2"));
  // Vector similarity alone used to relate "notebook" to these.
  assert.ok(!laptop.some((r) => /pads|tables|chairs/i.test(r.title)));
  const helmet = await get<RelatedItem[]>("related?listing=I327&version=3");
  assert.ok(helmet.some((r) => r.id === "I512" && r.relation === "similar_product"));
});
test("scheme browsing pages without gaps and leaves search unchanged", async () => {
  const ids = new Set<string>();
  for (let offset = 0; offset < 90; offset += 30)
    for (const r of await get<Standard[]>(`standards?scheme=II&limit=30&offset=${offset}`)) {
      assert.equal(r.scheme, "II");
      ids.add(r.id);
    }
  assert.equal(ids.size, 66);
  assert.equal((await get<Standard[]>("standards?q=IS%204151&scheme=II"))[0]?.id, "I327");
  assert.equal((await fetch(root + "standards?scheme=III")).status, 400);
});
test("reviewer insights count outcomes without question text", async () => {
  const send = async (text: string) => {
    const r = await fetch(root + "ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    return (await r.json()) as { id: string };
  };
  await send("wooden toy private-marker");
  const { id } = await send("USB power bank");
  await fetch(root + "feedback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ interactionId: id, reason: "unclear" }),
  });
  assert.equal((await fetch(root + "admin")).status, 401);
  const r = await fetch(root + "admin", { headers: { authorization: "Bearer " + reviewer } });
  const body = (await r.json()) as { insights: Insight[] };
  assert.deepEqual(body.insights, [
    { intent: "product", total: 2, limited: 1, clarify: 1, reported: 1 },
  ]);
  assert.doesNotMatch(JSON.stringify(body), /private-marker/);
});
test("restricted runtime role can read every new view", async () => {
  await provision(db, "a".repeat(40));
  await db.tx(async (s) => {
    await s.exec("SET LOCAL ROLE bis_runtime");
    assert.ok((await certificationPlan(s, "en", "I260", 3, "india"))?.steps.length);
    assert.ok((await insights(s)).length);
  });
});
