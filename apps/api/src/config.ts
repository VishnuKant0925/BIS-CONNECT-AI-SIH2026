import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { settings } from "./runtime.js";
import { z } from "zod";
const local = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(local) && process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test")
  process.loadEnvFile(local);
const cfg = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  BIS_PREVIEW: z.enum(["0", "1"]).default("0"),
  RATE_KEY: z.string().min(32).optional(),
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  MAX_INFLIGHT: z.coerce.number().int().min(1).max(512).default(64),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:[/][/]/)
    .optional(),
  AI_URL: z.url().default("http://127.0.0.1:8000"),
  BIS_ORIGIN: z.url().optional(),
  EDITOR_ACCOUNT: z.preprocess((x) => x || undefined, z.uuid().optional()),
  REVIEWER_ACCOUNT: z.preprocess((x) => x || undefined, z.uuid().optional()),
  EDITOR_KEY: z.string().min(32).optional(),
  REVIEWER_KEY: z.string().min(32).optional(),
  ENABLE_FIXTURES: z.enum(["true", "false"]).default("false"),
});
const parsed = cfg.safeParse(settings(process.env));
if (!parsed.success)
  throw Error(
    "Invalid configuration fields " + parsed.error.issues.map((i) => i.path.join(".")).join(", "),
  );
export const config = parsed.data;
export function requireServerConfig() {
  if (config.NODE_ENV !== "production") return;
  if (
    !config.BIS_ORIGIN ||
    !config.EDITOR_KEY ||
    !config.REVIEWER_KEY ||
    !config.RATE_KEY ||
    Boolean(config.EDITOR_ACCOUNT) !== Boolean(config.REVIEWER_ACCOUNT)
  )
    throw Error(
      "Configure the HTTPS origin, independent operator secrets, rate key and paired account IDs",
    );
  const ai = new URL(config.AI_URL);
  if (
    ai.origin !== config.AI_URL ||
    !(
      ai.protocol === "https:" ||
      ai.origin === "http://ai:8000" ||
      ai.origin === "http://127.0.0.1:8000"
    )
  )
    throw Error("Invalid inference origin");
}
if (config.EDITOR_ACCOUNT && config.EDITOR_ACCOUNT === config.REVIEWER_ACCOUNT)
  throw Error("Reviewer and editor accounts must be different");
if (
  config.BIS_ORIGIN &&
  (new URL(config.BIS_ORIGIN).origin !== config.BIS_ORIGIN ||
    (config.NODE_ENV === "production" && !config.BIS_ORIGIN.startsWith("https://")))
)
  throw Error("Use a canonical HTTPS origin in production");
const preview = config.BIS_PREVIEW === "1";
if (preview && (config.DATABASE_URL || config.NODE_ENV !== "development"))
  throw Error("The preview requires local development with no DATABASE_URL");
export const embedded = fileURLToPath(
  new URL(
    preview ? "../../../.local/preview-phase5" : "../../../.local/development",
    import.meta.url,
  ),
);

if (config.NODE_ENV === "production" && (!config.DATABASE_URL || config.ENABLE_FIXTURES === "true"))
  throw Error("Production requires external PostgreSQL and disabled fixtures");
