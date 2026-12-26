import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
if (!existsSync(".env")) {
  const base = readFileSync(".env.example", "utf8");
  writeFileSync(
    ".env",
    base +
      "\nEDITOR_KEY=" +
      randomBytes(32).toString("hex") +
      "\nREVIEWER_KEY=" +
      randomBytes(32).toString("hex") +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
}
const win = process.platform === "win32";
const python = win ? ".venv/Scripts/python.exe" : ".venv/bin/python";
function run(bin, args) {
  const r = spawnSync(bin, args, { stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (!existsSync(python)) run(win ? "python" : "python3", ["-m", "venv", ".venv"]);
run(python, [
  "-m",
  "pip",
  "install",
  "--disable-pip-version-check",
  "-r",
  "services/ai/requirements.txt",
]);
run(process.execPath, [process.env.npm_execpath, "run", "build", "-w", "@bis/contracts"]);
