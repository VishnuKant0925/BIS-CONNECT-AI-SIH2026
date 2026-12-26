import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, lstat, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { existsSync } from "node:fs";
const inventory = ".agent/phase3-inventory.json";
// Fresh GitHub clones deliberately omit the local notebook.
if (!existsSync(inventory) && process.argv[2] !== "--record") {
  if (process.argv.includes("--phase3"))
    throw Error("The historical comparison requires the original local Phase 3 inventory");
  const status = execFileSync("git", ["status", "--short", "--untracked-files=all"], {
    encoding: "utf8",
  });
  console.log(status.trimEnd() || "Working tree clean");
  process.exit(process.argv.includes("--check") && status ? 1 : 0);
}
const rootFiles = new Set([
  ".dockerignore",
  ".env.example",
  ".gitattributes",
  ".gitignore",
  ".nvmrc",
  ".prettierrc.json",
  "Dockerfile",
  "README.md",
  "compose.yaml",
  "eslint.config.mjs",
  "package-lock.json",
  "package.json",
  "playwright.config.ts",
  "tsconfig.base.json",
]);
// Only inventory project text files. Ignore untracked data directories, keys and local runtime files.
function included(path) {
  if (rootFiles.has(path)) return true;
  if (
    path === inventory ||
    path
      .split("/")
      .some(
        (part) =>
          [".local", "node_modules", ".next", "dist", ".venv", "__pycache__"].includes(part) ||
          /^\.env|secret|credentials|^private[-_]?key/i.test(part),
      )
  )
    return false;
  return (
    /^(?:\.agent|\.github\/workflows|apps|packages|services|scripts|tests|docs|deploy)\//.test(
      path,
    ) &&
    /(?:\.(?:mjs|js|sh|conf|tsx?|py|sql|in|txt|json|md|css|svg|yaml|yml)|(?:^|\/)(?:Dockerfile|\.dockerignore))$/.test(
      path,
    )
  );
}
async function hashes(root, files) {
  const result = new Map();
  for (const file of files.filter(included).sort()) {
    const path = join(root, file);
    if (!(await lstat(path)).isFile()) continue;
    const content = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
    result.set(file, createHash("sha256").update(content).digest("hex"));
  }
  return result;
}
function compare(initial, current) {
  return [...new Set([...initial.keys(), ...current.keys()])].sort().map((path) => {
    const before = initial.get(path) ?? null,
      after = current.get(path) ?? null;
    return {
      path,
      status:
        before === after
          ? "same"
          : before === null
            ? "added"
            : after === null
              ? "removed"
              : "edited",
      before,
      after,
    };
  });
}
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);
const current = await hashes(".", files);
if (process.argv[2] === "--record" && process.argv[3]) {
  const root = process.argv[3];
  const paths = (await readdir(root, { recursive: true })).map((p) => p.replaceAll("\\", "/"));
  const original = await hashes(root, paths);
  if (!original.has("package.json") || !original.has("apps/api/src/assistant.ts"))
    throw Error("Missing Phase 2 source snapshot");
  const records = compare(original, current);
  const report = {
    phase: 3,
    recorded: new Date().toISOString(),
    algorithm: "sha256-utf8-lf",
    records,
  };
  await writeFile(inventory, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log("Inventory created", original.size, current.size);
} else {
  const saved = JSON.parse(await readFile(inventory, "utf8"));
  const previous = new Map(
    saved.records
      .filter((r) => r.after && !r.path.startsWith(".agent/"))
      .map((r) => [r.path, r.after]),
  );
  const changes = (
    process.argv.includes("--phase3") ? saved.records : compare(previous, current)
  ).filter((r) => r.status !== "same");
  for (const r of changes) console.log(r.status.padEnd(8), r.path);
  console.log(changes.length, "changed paths");
  if (process.argv.includes("--check") && changes.length) process.exitCode = 1;
}
