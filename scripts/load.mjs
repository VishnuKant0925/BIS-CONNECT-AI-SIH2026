// Exercise only a disposable loopback API. No production URL, external data or user sessions.
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { cpus, totalmem, platform } from "node:os";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { database, migrate } from "../apps/api/src/db.ts";
import { seed } from "../apps/api/src/seed.ts";
import { createApp } from "../apps/api/src/app.ts";

const users = 20,
  length = process.argv.includes("--smoke") ? 16 : 900,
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
const server = createApp(db, { ai, fixtures: false }).listen(0, "127.0.0.1");
try {
  await once(server, "listening");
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
  const api = "http://127.0.0.1:" + server.address().port + "/v1/standards?q=";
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
      const r = await fetch(api + encodeURIComponent(queries[(round + i) % queries.length]), {
        signal: AbortSignal.timeout(6500),
      });
      const data = await r.json();
      if (!r.ok || !Array.isArray(data)) throw Error("http " + r.status);
      const mode = data[0]?.match ?? "empty";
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
  server.close();
  await db.close();
}
