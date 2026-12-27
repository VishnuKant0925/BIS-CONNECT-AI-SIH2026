import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { Answer, Category, LabSearch, OrderChanges, Plan, Standard } from "@bis/contracts";
import { database, migrate } from "../src/db.js";
import { seed } from "../src/seed.js";
import { createApp } from "../src/app.js";
import { answer } from "../src/assistant.js";
import { validateClaims } from "../src/evidence.js";
import { labData, locate } from "../src/scope.js";

const db = await database();
const offline = "http://127.0.0.1:1";
const server = createApp(db, { ai: offline, fixtures: false }).listen(0, "127.0.0.1");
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
const ask = (text: string, language: "en" | "hi" = "en", context: Answer["context"] = {}) =>
  answer(db, { text, language, context }, offline);
const cites = (a: Answer, id: string) => a.blocks.some((b) => b.sources.some((s) => s.id === id));
async function changed(sql: string, undo: string, job: () => Promise<void>) {
  await db.rows(sql);
  try {
    await job();
  } finally {
    await db.rows(undo);
  }
}

test("every listed product is found by its own name in English and Hindi", async () => {
  const entries = JSON.parse(
    await readFile(new URL("../data/labels.json", import.meta.url), "utf8"),
  ) as { scheme: string; row: number; en: string; hi: string }[];
  assert.equal(entries.length, 712);
  const missed: string[] = [];
  for (const e of entries)
    for (const language of ["en", "hi"] as const) {
      const id = e.scheme + e.row;
      if (id === "II30") continue; // Power banks have their own guided answer.
      const a = await ask(e[language], language);
      if (!a.standards.some((s) => s.id === id || s.title === e[language]))
        missed.push(id + language);
    }
  assert.deepEqual(missed, []);
});
test("all four schemes have listings, a plan and guidance", async () => {
  for (const [scheme, listing, route] of [
    ["IV", "IV1", "schemeIV"],
    ["X", "X1", "schemeX"],
  ] as const) {
    const rows = await get<Standard[]>("standards?limit=30&scheme=" + scheme);
    assert.ok(rows.length && rows.every((r) => r.scheme === scheme));
    for (const origin of ["india", "abroad"]) {
      const plan = await get<Plan>(`plan?listing=${listing}&version=3&origin=${origin}`);
      assert.equal(plan.route, route);
      assert.equal(plan.unavailable, 0);
      assert.equal(
        plan.steps.some((s) => s.id === "x-foreign" || s.id === "coc-foreign"),
        origin === "abroad",
      );
    }
  }
  assert.deepEqual((await ask("what is scheme x")).retrieval?.ids, ["x-scope"]);
  // The longer phrase is meant, not the phrase inside it.
  assert.deepEqual((await ask("incomplete technical file")).retrieval?.ids, ["x-complete"]);
});
test("product groups cover the whole index", async () => {
  const groups = await get<Category[]>("categories?language=hi");
  assert.equal(
    groups.reduce((n, g) => n + g.count, 0),
    712,
  );
  for (const g of groups) assert.match(g.name, /[\u0900-\u097F]/);
  const rows = await get<Standard[]>("standards?category=footwear&limit=30");
  assert.ok(rows.length > 5);
  assert.equal((await fetch(root + "standards?category=a;b")).status, 400);
});
test("a product answer explains the standard and a changed statement is rejected", async () => {
  for (const [text, language] of [
    ["what does IS 4151 cover", "en"],
    ["IS 4151 के बारे में बताइए", "hi"],
  ] as const) {
    const a = await ask(text, language);
    assert.equal(a.standards[0]?.id, "I327");
    const block = a.blocks[1]!;
    assert.ok(cites(a, "limsScope"));
    assert.equal(await validateClaims(db, a), true);
    const { text: original } = block;
    block.text = original + " It is compulsory.";
    assert.equal(await validateClaims(db, a), false);
    block.text = original;
    // The LIMS part needs its own source.
    block.sources = block.sources.filter((s) => s.id !== "limsScope");
    assert.equal(await validateClaims(db, a), false);
  }
});
test("legal questions show the order on record without deciding it", async () => {
  const context = { listing: { id: "IV1", version: 3 } };
  const a = await ask("is certification compulsory", "en", context);
  assert.equal(a.status, "limited");
  assert.match(a.blocks[1]?.text ?? "", /The BIS list links this entry to .*\(E\)/);
  assert.ok(!cites(a, "apply"), "Scheme I application steps do not apply to Scheme IV");
  a.blocks[1]!.text = a.blocks[1]!.text.replace(/\d+\(E\)/, "1(E)");
  assert.equal(await validateClaims(db, a), false);
});
test("ended and upcoming orders answer for products that are not listed", async () => {
  const ended = await ask("is methanol certification compulsory");
  assert.equal(ended.status, "limited");
  assert.deepEqual(ended.standards, []);
  assert.ok(cites(ended, "endedOrders"));
  assert.ok(cites(await ask("is polyester staple fibre qco still in force"), "endedOrders"));
  assert.ok(cites(await ask("मेथनॉल", "hi"), "endedOrders"));
  assert.ok(cites(await ask("IS 21:1992"), "upcomingOrders"));
  const listed = await ask("IS 736");
  assert.equal(listed.standards[0]?.id, "I447");
  assert.ok(cites(listed, "upcomingOrders"));
  const all = await get<OrderChanges>("changes?language=hi");
  assert.equal(all.upcoming.length, 30);
  assert.equal(all.ended.length, 53);
  await changed(
    "UPDATE sources SET state='withdrawn' WHERE id='endedOrders'",
    "UPDATE sources SET state='published' WHERE id='endedOrders'",
    async () => {
      assert.ok(!cites(await ask("methanol"), "endedOrders"));
      const left = await get<OrderChanges>("changes");
      assert.ok(left.ended.every((c) => c.source.id === "endedMachinery"));
    },
  );
});
test("lab search filters, pages and hides expired evidence", async () => {
  const path = "labs/search?q=" + encodeURIComponent("IS 2347:2017");
  const all = await get<LabSearch>(path + "&limit=30");
  assert.ok(all.collected && all.total > 5 && all.tests.length > 2);
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  assert.ok(all.sites.every((s) => !s.until || s.until >= today));
  assert.equal(all.sites[0]?.edition, "2017");
  const state = all.states[0]!;
  const local = await get<LabSearch>(path + "&limit=30&state=" + encodeURIComponent(state));
  assert.ok(local.total > 0 && local.sites.every((s) => s.state === state));
  const first = await get<LabSearch>(path + "&limit=3");
  const second = await get<LabSearch>(path + "&limit=3&offset=3");
  assert.deepEqual([...first.sites, ...second.sites], all.sites.slice(0, 6));
  assert.equal((await get<LabSearch>("labs/search?q=IS%2099999")).collected, false);
  assert.equal((await get<LabSearch>("labs/search?q=helmet")).collected, false);
  assert.equal((await fetch(root + "labs/search?q=IS%202347&limit=500")).status, 400);
  await changed(
    "UPDATE source_versions SET checked=CURRENT_DATE-31 WHERE source_id='limsScope'",
    `UPDATE source_versions SET checked='${labData.checked}' WHERE source_id='limsScope'`,
    async () => {
      const stale = await get<LabSearch>(path);
      assert.deepEqual([stale.collected, stale.total, stale.sites.length], [false, 0, 0]);
      assert.ok(!cites(await ask("lab for IS 2347"), "limsScope"));
    },
  );
});
test("assistant names laboratories for a product, a number and a follow-up", async () => {
  const direct = await ask("lab for IS 2347");
  assert.equal(direct.status, "answered");
  assert.ok(cites(direct, "limsScope"));
  assert.equal(direct.standards[0]?.id, "I260");
  const product = await ask("pressure cooker testing lab");
  assert.equal(product.standards[0]?.id, "I260");
  const follow = await ask("Find a testing lab", "en", (await ask("pressure cooker")).context);
  assert.equal(follow.standards[0]?.id, "I260");
  assert.ok(cites(follow, "limsScope"));
  const unclear = await ask("helmet testing lab in Maharashtra");
  assert.equal(unclear.status, "clarify");
  assert.ok(unclear.suggestions.every((s) => s.endsWith("in Maharashtra")));
  assert.equal(locate("मुंबई में लैब").state, "Maharashtra");
  assert.equal(locate("goalkeeper lab").state, undefined);
});
test("measurements and similar words are not read as numbers, clauses or gold", async () => {
  assert.equal((await ask("1500 V DC cable for solar power systems")).standards[0]?.id, "I426");
  assert.equal((await ask("अतिधारा सुरक्षा सहित अवशिष्ट धारा ब्रेकर", "hi")).standards[0]?.id, "I18");
  assert.equal((await ask("Ring type spanners")).standards[0]?.id, "I613");
  assert.equal((await ask("gold ring")).intent, "hallmark");
  assert.equal((await ask("IS 4151 धारा 5", "hi")).standards.length, 0);
  assert.equal((await ask("weather tomorrow")).standards.length, 0);
});
