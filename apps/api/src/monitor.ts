// Run inside the private API network. Output is deliberately limited to aggregate signals.
import { config } from "./config.js";
import { database } from "./db.js";
import { coverage, alertConditions } from "./operations.js";
import { reminders } from "./reviews.js";

const url = "http://127.0.0.1:" + config.API_PORT;
async function fetchHealth(endpoint: string) {
  try {
    const r = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(10000) });
    if (r.ok) return (await r.json()) as { ok: boolean; dense?: boolean; generation?: boolean };
  } catch {
    /* An unreachable dependency is recorded as unavailable. */
  }
  return { ok: false, dense: false, generation: false };
}
async function run() {
  if (!config.DATABASE_URL) throw Error("The monitor requires a hosted database");
  const db = await database(config.DATABASE_URL, undefined, undefined, 1);
  try {
    const [api, ai, live, due] = await Promise.all([
      fetchHealth(url + "/health/ready"),
      fetchHealth(config.AI_URL + "/health"),
      coverage(db),
      reminders(db),
    ]);
    const expired = due.filter((r) => Number(r.daysLeft) < 0).length;
    const allowEmpty = process.argv.includes("--allow-staged");
    const issues = alertConditions({
      api: !!api.ok,
      inference: !!(ai.ok && ai.dense && ai.generation),
      expired,
      products: live.products,
      guides: live.guides,
      operators: !!(config.EDITOR_ACCOUNT && config.REVIEWER_ACCOUNT),
      allowStaged: allowEmpty,
    });
    console.log(
      JSON.stringify({ ok: issues.length === 0, issues, due: due.length, expired, coverage: live }),
    );
    if (issues.length) process.exitCode = 2;
  } finally {
    await db.close();
  }
}
run().catch(() => {
  console.error("Monitoring unavailable");
  process.exitCode = 1;
});
