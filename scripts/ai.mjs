import { spawn } from "node:child_process";
const python = process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python";
const args =
  process.argv[2] === "guides"
    ? ["services/ai/guides.py", ...process.argv.slice(3)]
    : process.argv[2] === "labs"
      ? ["services/ai/labs.py", ...process.argv.slice(3)]
      : process.argv[2] === "models"
        ? ["services/ai/weights.py", ...process.argv.slice(3)]
        : process.argv[2] === "sources"
          ? ["services/ai/listings.py", ...process.argv.slice(3)]
          : process.argv[2] === "test"
            ? ["-m", "unittest", "discover", "-s", "services/ai", "-p", "test*.py"]
            : [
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
              ];
const child = spawn(python, args, { stdio: "inherit" });
child.on("exit", (code) => (process.exitCode = code ?? 1));
for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => child.kill(sig));
