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
      throw Error("Expected migrate, seed, reviews or prune");
  }
} finally {
  await db.close();
}
