import { spawnSync } from "node:child_process";
if (process.arch !== "x64" || !["win32", "linux"].includes(process.platform))
  throw Error(
    "Full inference requires Windows or Linux x64 and Python 3.12. Use npm run models for search alone.",
  );
const python = process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python";
for (const args of [
  [
    "-m",
    "pip",
    "install",
    "--only-binary=:all:",
    ...(process.platform === "linux" ? ["--no-binary=llama-cpp-python"] : []),
    "-r",
    "services/ai/requirements-llm.txt",
  ],
  ["services/ai/weights.py", "--generator"],
]) {
  const result = spawnSync(python, args, {
    stdio: "inherit",
    env: { CMAKE_BUILD_PARALLEL_LEVEL: "3", CMAKE_ARGS: "-DGGML_NATIVE=OFF", ...process.env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
