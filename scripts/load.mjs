// Exercise only a disposable loopback API. No production URL, external data or user sessions.
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { cpus, totalmem, platform } from "node:os";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { database, migrate } from "../apps/api/src/db.ts";
import { seed } from "../apps/api/src/seed.ts";
import { createApp } from "../apps/api/src/app.ts";

const pilot = process.argv.includes("--pilot");
const users = 20,
  length = pilot ? 40 : process.argv.includes("--smoke") ? 16 : 900,
  interval = 8000;
const ai = "http://127.0.0.1:18011";
const db = await database();
const child = spawn(
  process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python",
  [
    "-m",
    "uvicorn",
    "main:app",
    "--app-dir",
    "services/ai",
    "--port",
    "18011",
    "--host",
    "127.0.0.1",
    "--no-access-log",
  ],
  { stdio: "inherit", env: { ...process.env, OMP_NUM_THREADS: "1", OPENBLAS_NUM_THREADS: "1" } },
);
const shared = pilot ? { key: randomBytes(32).toString("hex") } : undefined;
const servers = Array.from({ length: pilot ? 2 : 1 }, () =>
  createApp(db, { ai, fixtures: false, shared }).listen(0, "127.0.0.1"),
);
try {
  await Promise.all(servers.map((s) => once(s, "listening")));
  await migrate(db);
  await seed(db, true);
  let ready = false;
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    try {
      ready = (await (await fetch(ai + "/health", { signal: AbortSignal.timeout(10000) })).json())
        .dense;
      if (ready) break;
    } catch {}
    await delay(250);
  }
  assert.ok(ready && child.exitCode === null, "Install the local encoder and free port 18011");
  const api = servers.map((s) => "http://127.0.0.1:" + s.address().port + "/v1/");
  const topics = [
    ["two factories", "en", "sites"],
    ["सीआरएस रिपोर्ट", "hi", "crs-report"],
    ["bike helmet", "en", "I327"],
    ["दो कारखाने", "hi", "sites"],
  ];
  const queries = [
    "bike helmet",
    "IS 4151:2015",
    "दुचाकी हेल्मेट",
    "IS १६२४०:२०२३",
    "પ્રેશર કૂકર",
    "air purifier",
    "ceiling fan",
    "laptop",
    "electric iron",
    "industrial helmet",
    "மடிக்கணினி",
    "air cooler",
    "लैपटॉप",
    "steel water bottle",
    "IS 2347:2017",
    "gasket",
    "IS 999999",
    "gas regulator",
    "helmet",
    "बाइक हेलमेट",
  ];
  const latencies = [],
    cold = [],
    channels = {};
  let failures = 0,
    timeouts = 0,
    round = 0;
  const stats = (list) => {
    const sorted = [...list].sort((a, b) => a - b);
    const at = (f) => Math.ceil(sorted[Math.ceil(f * sorted.length) - 1]);
    return { p50: at(0.5), p95: at(0.95), max: at(1) };
  };
  const start = performance.now();
  const run = async (i) => {
    const t = performance.now();
    try {
      const index = (round + i) % queries.length;
      const topic = pilot ? topics[index] : undefined;
      const path = topic ? "ask" : "standards?q=" + encodeURIComponent(queries[index]);
      const invite = pilot ? { "x-bis-invite": "trial-" + i } : {};
      const r = await fetch(api[(round + i) % servers.length] + path, {
        signal: AbortSignal.timeout(6500),
        method: topic ? "POST" : "GET",
        headers: { ...invite, ...(topic ? { "content-type": "application/json" } : {}) },
        body: topic ? JSON.stringify({ text: topic[0], language: topic[1] }) : undefined,
      });
      const data = await r.json();
      if (
        !r.ok ||
        (topic
          ? data.retrieval?.ids[0] !== topic[2] || !data.blocks[0]?.sources.length
          : !Array.isArray(data))
      )
        throw Error("Invalid response");
      const mode = topic ? data.retrieval.generation : (data[0]?.match ?? "empty");
      channels[mode] = (channels[mode] ?? 0) + 1;
    } catch (e) {
      if (e.name === "TimeoutError") timeouts++;
      failures++;
    } finally {
      const elapsed = performance.now() - t;
      latencies.push(elapsed);
      if (round === 0) cold.push(elapsed);
    }
  };

  const expected = Math.ceil((length * 1000) / interval);
  let longestGap = 0,
    previous = start;
  while (round < expected) {
    const burst = performance.now();
    longestGap = Math.max(longestGap, burst - previous);
    previous = burst;
    await Promise.all(Array.from({ length: users }, (_, i) => run(i)));
    round++;
    if (round % 10 === 0) console.log("bursts", round, "failures", failures, stats(latencies));
    await delay(
      Math.max(
        0,
        burst + Math.min(interval, length * 1000 - (round - 1) * interval) - performance.now(),
      ),
    );
  }
  const report = {
    apiInstances: servers.length,
    plannedBursts: expected,
    longestGapMs: Math.round(longestGap),
    created: new Date().toISOString(),
    platform: platform(),
    cpu: cpus()[0].model,
    ramGiB: Math.round(totalmem() / 2 ** 30),
    users,
    interval,
    seconds: Math.round((performance.now() - start) / 1000),
    requests: latencies.length,
    failures,
    timeouts,
    channels,
    firstBurstMs: stats(cold),
    warmMs: stats(latencies.slice(users)),
    allMs: stats(latencies),
  };
  console.log(JSON.stringify(report));
  await mkdir(".local", { recursive: true });
  await writeFile(".local/load-" + length + ".json", JSON.stringify(report, null, 2) + "\n");
  assert.equal(failures, 0);
  assert.ok(
    report.allMs.p95 <= 5000 &&
      channels.hybrid > 0 &&
      (channels.lexical ?? 0) < latencies.length * 0.05,
  );
} finally {
  child.kill("SIGTERM");
  for (const server of servers) server.close();
  await db.close();
}
