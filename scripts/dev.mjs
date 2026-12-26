import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const services = [
  [
    process.execPath,
    [
      resolve("node_modules/next/dist/bin/next"),
      process.env.BIS_E2E ? "start" : "dev",
      "-H",
      "127.0.0.1",
    ],
    "apps/web",
  ],
  [process.execPath, ["--import", "tsx", "src/main.ts"], "apps/api"],
  [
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
      "8000",
      "--no-access-log",
    ],
    ".",
  ],
];
let closing = false;
const children = [];
function stop(code) {
  if (closing) return;
  closing = true;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  process.exitCode = code;
}
async function ready(url) {
  const started = Date.now();
  while (!closing && Date.now() - started < 90000) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1500) })).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!closing) {
    console.error("Startup timed out", url);
    stop(1);
  }
}
for (const [bin, args, cwd] of services.reverse()) {
  if (cwd === "apps/web") {
    await ready("http://127.0.0.1:" + (process.env.API_PORT ?? 4000) + "/health/ready");
    if (process.env.BIS_E2E) await ready("http://127.0.0.1:8000/health");
    if (closing) break;
  }
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
  if (cwd !== "apps/api") {
    for (const key of Object.keys(env))
      if (
        /^(?:EDITOR_|REVIEWER_|RATE_KEY|BIS_DB_|POSTGRES_|RUNTIME_PASSWORD|DATABASE_URL)/.test(key)
      )
        delete env[key];
  }
  if (env.BIS_E2E) {
    delete env.DATABASE_URL;
    env.NODE_ENV = cwd === "apps/web" ? "production" : "test";
  }
  const child = spawn(bin, args, { cwd, stdio: "inherit", env });
  children.push(child);
  child.once("exit", (code) => stop(code ?? 1));
  child.once("error", (err) => {
    console.error(err.message);
    stop(1);
  });
}
process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
