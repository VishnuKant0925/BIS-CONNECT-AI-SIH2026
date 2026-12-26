import { provision, secret } from "./runtime.js";
import { prune } from "./retention.js";
import { reminders } from "./reviews.js";
import { mkdir } from "node:fs/promises";
import { config, embedded } from "./config.js";
import { database, migrate } from "./db.js";
import { seed } from "./seed.js";
if (!config.DATABASE_URL) await mkdir(embedded, { recursive: true });
const db = await database(config.DATABASE_URL, embedded);
try {
  switch (process.argv[2]) {
    case "migrate":
      await migrate(db);
      break;
    case "seed":
      await seed(db, !config.DATABASE_URL && config.NODE_ENV !== "production");
      break;
    case "provision": {
      const runtime = secret(process.env, "RUNTIME_PASSWORD");
      if (
        !config.DATABASE_URL ||
        !runtime ||
        runtime === secret(process.env, "BIS_DB_PASSWORD") ||
        runtime === decodeURIComponent(new URL(config.DATABASE_URL).password)
      )
        throw Error("Supply a separate runtime password");
      await provision(db, runtime);
      break;
    }
    case "reviews": {
      const due = await reminders(db);
      console.log(JSON.stringify(due, null, 2));
      if (due.some((item) => Number(item.daysLeft) < 0)) process.exitCode = 2;
      break;
    }
    case "prune":
      await prune(db);
      break;
    default:
      throw Error("Expected migrate, seed, provision, reviews or prune");
  }
} finally {
  await db.close();
}
