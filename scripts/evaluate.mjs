import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { database, migrate } from "../apps/api/src/db.ts";
import { seed } from "../apps/api/src/seed.ts";
import { search, denseBaseline } from "../apps/api/src/search.ts";
import { answer } from "../apps/api/src/assistant.ts";
import assert from "node:assert/strict";

const results = [];
const grounded = [];
const previous = JSON.parse(await readFile("tests/search-cases.json", "utf8"));
// The Phase 2 fixture stays frozen. The new release includes evaporative air coolers.
const sets = {
  paraphrases: JSON.parse(await readFile("tests/paraphrases.json", "utf8")),
  retained: previous.map(([l, q, id]) => [l, q, q === "air cooler" ? "I558" : id]),
  expanded: JSON.parse(await readFile("tests/expanded-search.json", "utf8")),
};
const db = await database();
const ai = "http://127.0.0.1:18009";
const child = spawn(
  process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python",
  [
    "-m",
    "uvicorn",
    "main:app",
    "--app-dir",
    "services/ai",
    "--host",
    "127.0.0.1",
    "--port",
    "18009",
    "--no-access-log",
  ],
  { stdio: "inherit" },
);
try {
  await migrate(db);
  await seed(db, true);
  let status;
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    try {
      status = await (await fetch(ai + "/health", { signal: AbortSignal.timeout(10000) })).json();
      break;
    } catch {
      await sleep(250);
    }
  }
  assert.ok(status?.dense && child.exitCode === null, "Run npm run models before evaluation");
  for (const [suite, cases] of Object.entries(sets))
    for (const mode of suite === "paraphrases" ? ["hybrid"] : ["lexical", "dense", "hybrid"]) {
      let first = 0,
        recall = 0,
        r5 = 0,
        reject = 0,
        negative = 0,
        hybrid = 0;
      const latency = [];
      for (const [language, q, id] of cases) {
        const start = performance.now();
        const { items } = await (mode === "dense" ? denseBaseline : search)(
          db,
          language === "hi" ? "hi" : "en",
          q,
          mode === "lexical" ? "http://127.0.0.1:1" : ai,
        );
        latency.push(performance.now() - start);
        const ids = items.map((r) => r.id);
        if (["hybrid", "semantic"].includes(items[0]?.match)) hybrid++;
        if (id === "-") {
          negative++;
          if (!ids.length) reject++;
        } else {
          if (ids[0] === id) first++;
          if (ids.slice(0, 3).includes(id)) recall++;
          if (ids.slice(0, 5).includes(id)) r5++;
        }
        if (id !== (ids[0] ?? "-") && (process.env.VERBOSE || suite === "paraphrases"))
          console.log(mode, "miss", language, q, id, "got", ids.slice(0, 3));
      }
      const positive = cases.length - negative;
      const result = {
        mode,
        suite,
        recallAt5: r5,
        positive,
        first,
        recallAt3: recall,
        negative,
        reject,
        modelMatches: hybrid,
        p95ms: Math.ceil(latency.sort((a, b) => a - b)[Math.floor(latency.length * 0.95)]),
      };
      results.push(result);
      console.log(result);
      if (mode === "hybrid")
        assert.ok(
          hybrid >= Math.min(20, Math.ceil(positive / 2)) &&
            r5 / positive >= 0.8 &&
            first / positive >= 0.9 &&
            reject === negative,
          "Retrieval regression",
        );
    }
  for (const [text, language, id] of [
    ["bike helmet", "en", "I327"],
    ["प्रेशर कुकर", "hi", "I260"],
  ]) {
    const a = await answer(db, { text, language, context: {} }, ai);
    console.log("RAG", id, a.retrieval, a.blocks[0]?.text);
    assert.equal(a.retrieval?.generation, status.generation ? "qwen" : "extractive");
    assert.equal(a.standards[0].id, id);
    assert.ok(a.blocks[0].text.includes(a.standards[0].designation));
    assert.equal(a.blocks[0].sources[0].locator, a.standards[0].source.locator);
    grounded.push({
      id,
      language,
      generation: a.retrieval.generation,
      version: a.standards[0].source.version,
    });
  }
  const inputs = {};
  for (const name of [
    "apps/api/data/release.json",
    "apps/api/data/guide-index.json",
    "apps/api/src/search.ts",
    "apps/api/src/language.ts",
    "apps/api/src/evidence.ts",
    "apps/api/src/guidance.ts",
    "apps/api/src/rag.ts",
    "services/ai/weights.py",
    "tests/expanded-search.json",
    "tests/search-cases.json",
    "tests/paraphrases.json",
  ]) {
    const contents = (await readFile(name, "utf8")).replaceAll("\r\n", "\n");
    inputs[name] = createHash("sha256").update(contents).digest("hex");
  }
  const data = async (f) => JSON.parse(await readFile("apps/api/data/" + f + ".json", "utf8"));
  const products = await data("release"),
    guides = await data("guide-index");
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/release-evaluation.json",
    JSON.stringify(
      {
        time: new Date().toISOString(),
        commit: process.env.GITHUB_SHA ?? null,
        suite: "development regression",
        independentReview: false,
        products: products.version,
        guides: guides.version,
        encoder: products.model,
        inputs,
        results,
        grounded,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  child.kill("SIGTERM");
  await db.close();
}
