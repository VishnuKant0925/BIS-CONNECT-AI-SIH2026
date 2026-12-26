import { reminders } from "./reviews.js";
import { mkdir } from "node:fs/promises";
import pino from "pino";
import { verifyRuntime } from "./runtime.js";
import { config, embedded, requireServerConfig } from "./config.js";
import { database, migrate } from "./db.js";
import { seed } from "./seed.js";
import { createApp } from "./app.js";
requireServerConfig();
const log = pino();
const path = config.NODE_ENV === "test" ? "memory://" : embedded;
if (!config.DATABASE_URL && path !== "memory://") await mkdir(path, { recursive: true });
const db = await database(config.DATABASE_URL, path, undefined, config.DB_POOL_SIZE);
if (config.NODE_ENV === "production") await verifyRuntime(db);
if (!config.DATABASE_URL) {
  await migrate(db);
  await seed(db, true);
}
async function reviewNotice() {
  try {
    const due = await reminders(db);
    if (due.length) log.warn({ due }, "Source review required");
  } catch {
    log.error("Unable to check source review deadlines");
  }
}
await reviewNotice();
const reviewTimer = setInterval(() => void reviewNotice(), 6 * 60 * 60 * 1000);
reviewTimer.unref();
let stopping = false;
const cleanup = setInterval(() => {
  void db
    .rows("DELETE FROM request_budgets WHERE expires_at < now()")
    .catch(() => log.error("Rate budget cleanup failed"));
}, 5 * 60000);
cleanup.unref();
const app = createApp(db, {
  draining: () => stopping,
  maxInflight: config.MAX_INFLIGHT,
  shared: config.NODE_ENV === "production" ? { key: config.RATE_KEY! } : undefined,
  ai: config.AI_URL,
  origin:
    config.BIS_ORIGIN ?? (config.NODE_ENV === "production" ? undefined : "http://localhost:3000"),
  requireAccounts:
    config.NODE_ENV === "production" || !!(config.EDITOR_ACCOUNT || config.REVIEWER_ACCOUNT),
  editorAccount: config.EDITOR_ACCOUNT,
  reviewerAccount: config.REVIEWER_ACCOUNT,
  editor: config.EDITOR_KEY,
  reviewer: config.REVIEWER_KEY,
  fixtures: config.ENABLE_FIXTURES === "true",
});
const server = app.listen(
  config.API_PORT,
  config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
  () => log.info({ port: config.API_PORT }, "BIS API ready"),
);
server.requestTimeout = 15000;
server.headersTimeout = 10000;
function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(cleanup);
  clearInterval(reviewTimer);
  server.close(async () => {
    await db.close();
    log.info("Stopped");
  });
  setTimeout(() => process.exit(1), 15000).unref();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
