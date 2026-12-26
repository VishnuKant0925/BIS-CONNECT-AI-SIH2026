import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export type Sql = {
  rows<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    args?: unknown[],
  ): Promise<T[]>;
  exec(sql: string): Promise<void>;
};
export type Database = Sql & {
  tx<T>(job: (s: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  snapshot?(): Promise<Blob>;
};

export async function database(
  url?: string,
  folder = "memory://",
  restore?: Blob,
  poolSize = 10,
): Promise<Database> {
  if (restore && (url || folder !== "memory://"))
    throw Error("Recovery drill requires a disposable embedded database");
  if (url) {
    const pool = new pg.Pool({
      connectionString: url,
      max: poolSize,
      idleTimeoutMillis: 30000,
      idle_in_transaction_session_timeout: 15000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
    });
    pool.on("error", () => console.error("Database pool connection failed"));
    const sql = (runner: pg.Pool | pg.PoolClient): Sql => ({
      rows: async (q, a) => (await runner.query(q, a)).rows,
      exec: async (q) => {
        await runner.query(q);
      },
    });
    return {
      ...sql(pool),
      close: () => pool.end(),
      async tx(job) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await job(sql(client));
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }
  if (process.env.NODE_ENV === "production")
    throw new Error("DATABASE_URL required for production");
  const db = new PGlite(folder, { extensions: { vector }, loadDataDir: restore });
  await db.waitReady;
  const sql = (runner: Pick<PGlite, "query" | "exec">): Sql => ({
    rows: async <T extends Record<string, unknown>>(q: string, a?: unknown[]) =>
      (await runner.query<T>(q, a)).rows,
    exec: async (q) => {
      await runner.exec(q);
    },
  });
  return {
    ...sql(db),
    snapshot: () => db.dumpDataDir(),
    close: () => db.close(),
    tx: (job) => db.transaction((tx) => job(sql(tx))),
  };
}

export async function migrate(db: Database) {
  const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
  await db.tx(async (s) => {
    await s.exec(
      "SELECT pg_advisory_xact_lock(26107);CREATE TABLE IF NOT EXISTS migrations(name text PRIMARY KEY, applied timestamptz DEFAULT now())",
    );
    for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort()) {
      if ((await s.rows("SELECT name FROM migrations WHERE name=$1", [name])).length) continue;
      await s.exec(await readFile(dir + name, "utf8"));
      await s.rows("INSERT INTO migrations(name) VALUES($1)", [name]);
    }
  });
}
