import { readFileSync } from "node:fs";
import pg from "pg";
import type { Database } from "./db.js";

// A file mount and a direct value are mutually exclusive to make rotation predictable.
export function secret(env: NodeJS.ProcessEnv, name: string) {
  const path = env[name + "_FILE"];
  if (!path) return env[name];
  if (env[name] !== undefined) throw Error("Conflicting settings for " + name);
  const value = readFileSync(path, "utf8").trimEnd();
  if (!value || value.length > 4096 || /[\r\n\0]/.test(value))
    throw Error("Invalid secret file for " + name);
  return value;
}
export function settings(env: NodeJS.ProcessEnv) {
  const values = { ...env };
  for (const name of ["DATABASE_URL", "EDITOR_KEY", "REVIEWER_KEY", "RATE_KEY"])
    values[name] = secret(env, name);
  const sensitive = [values.RATE_KEY, values.EDITOR_KEY, values.REVIEWER_KEY].filter(Boolean);
  if (new Set(sensitive).size !== sensitive.length)
    throw Error("Operator credentials and rate key must be distinct");
  if (env.BIS_DB_ROLE) {
    if (values.DATABASE_URL || !["bis", "bis_runtime"].includes(env.BIS_DB_ROLE))
      throw Error("Invalid Compose database configuration");
    const password = secret(env, "BIS_DB_PASSWORD");
    if (!password || !/^[A-Za-z0-9_-]{32,128}$/.test(password))
      throw Error("Use a 32 to 128 character URL-safe database password");
    if (sensitive.includes(password))
      throw Error("Database and application credentials must be distinct");
    values.DATABASE_URL = "postgresql://" + env.BIS_DB_ROLE + ":" + password + "@db:5432/bis";
  }
  if (env.NODE_ENV === "production" && values.DATABASE_URL && !env.BIS_DB_ROLE) {
    let db: URL;
    try {
      db = new URL(values.DATABASE_URL);
    } catch {
      throw Error("Invalid managed database address");
    }
    if (
      db.searchParams.getAll("sslmode").length !== 1 ||
      db.searchParams.get("sslmode") !== "verify-full" ||
      [...db.searchParams.keys()].some(
        (k) => !["sslmode", "sslrootcert", "application_name"].includes(k),
      )
    )
      throw Error("Managed database connections require sslmode=verify-full");
  }
  return values;
}

export async function provision(db: Database, password: string) {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(password)) throw Error("Invalid runtime secret");
  await db.tx(async (s) => {
    await s.exec("SELECT pg_advisory_xact_lock(26109)");
    if (!(await s.rows("SELECT 1 FROM pg_roles WHERE rolname='bis_runtime'")).length)
      await s.exec("CREATE ROLE bis_runtime NOLOGIN");
    // Only the deployment job has permission to provision this dedicated role.
    await s.exec(
      "ALTER ROLE bis_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD " +
        pg.escapeLiteral(password),
    );
    await s.exec(`REVOKE CREATE ON SCHEMA public FROM PUBLIC;
   REVOKE ALL ON ALL TABLES IN SCHEMA public FROM bis_runtime;
   REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM bis_runtime;
   GRANT USAGE ON SCHEMA public TO bis_runtime;
   GRANT SELECT ON sources,source_versions,active_evidence,standards,product_index,service_guides,interactions,feedback,audit_events,passkey_challenges,accounts,private_sessions,saved_cases,request_budgets TO bis_runtime;
   GRANT INSERT ON source_versions,interactions,feedback,audit_events,passkey_challenges,accounts,private_sessions,saved_cases,request_budgets TO bis_runtime;
   GRANT UPDATE (state,version) ON sources TO bis_runtime;
   GRANT UPDATE (signature_counter) ON accounts TO bis_runtime;
   GRANT UPDATE (reason,resolved) ON feedback TO bis_runtime;
   GRANT UPDATE (hits) ON request_budgets TO bis_runtime;
   GRANT DELETE ON passkey_challenges,accounts,private_sessions,saved_cases,request_budgets TO bis_runtime;
   GRANT USAGE ON SEQUENCE audit_events_id_seq TO bis_runtime;`);
  });
}

export async function verifyRuntime(db: Database) {
  const [check] = await db.rows<{
    ok: boolean;
  }>(`SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls
  OR has_schema_privilege(current_user,'public','CREATE')
  OR has_table_privilege(current_user,'audit_events','DELETE,UPDATE,TRUNCATE')
  OR has_table_privilege(current_user,'product_index','INSERT,DELETE,UPDATE,TRUNCATE')
  OR has_table_privilege(current_user,'source_versions','UPDATE,DELETE,TRUNCATE'))
  AND has_table_privilege(current_user,'request_budgets','INSERT')
  AND has_table_privilege(current_user,'active_evidence','SELECT') AS ok
  FROM pg_roles WHERE rolname=current_user`);
  if (!check?.ok) throw Error("API requires the restricted runtime role");
}
