import { createHmac } from "node:crypto";
import type { RequestHandler } from "express";
import type { Sql } from "./db.js";
import { categories } from "./facts.js";
import { labData } from "./scope.js";
import type { Category, Lang } from "@bis/contracts";

export type SharedLimits = { key: string; general?: number; ask?: number };
const budgets = { general: 180, ask: 30, admin: 40, private: 30, feedback: 20 };
type Group = keyof typeof budgets;
function group(path: string): Group {
  const prefix = path.split("/")[1]?.toLowerCase();
  switch (prefix) {
    case "admin":
    case "private":
    case "ask":
    case "feedback":
      return prefix;
    default:
      return "general";
  }
}
export function sharedLimits(db: Sql, options: SharedLimits): RequestHandler {
  return async (req, res, next) => {
    // nginx replaces this header with the login from its authenticated invite list.
    const identity = req.get("x-bis-invite");
    if (!identity || !/^[a-zA-Z0-9_.-]{1,64}$/.test(identity)) {
      res.status(403).json({ error: "Invite required" });
      return;
    }
    const minute = Math.floor(Date.now() / 60000);
    const kind = group(req.path);
    const limit =
      (kind === "general" || kind === "ask" ? options[kind] : undefined) ?? budgets[kind];
    const bucket = createHmac("sha256", options.key)
      .update([minute, kind, identity].join("/"))
      .digest("hex");
    const [row] = await db.rows<{ hits: number }>(
      `INSERT INTO request_budgets(bucket,hits,expires_at)
   VALUES($1,1,now()+interval '2 minutes')
   ON CONFLICT(bucket) DO UPDATE SET hits=request_budgets.hits+1 WHERE request_budgets.hits<$2
   RETURNING hits`,
      [bucket, limit],
    );
    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(limit - (row?.hits ?? limit)));
    if (!row) {
      res.set("Retry-After", String(60 - (Math.floor(Date.now() / 1000) % 60)));
      res.status(429).json({ error: "Rate limit exceeded" });
      return;
    }
    next();
  };
}

export function concurrency(limit: number): RequestHandler {
  let active = 0;
  return (_, res, next) => {
    if (active >= limit) {
      res.set("Retry-After", "1").status(503).json({ error: "Service busy" });
      return;
    }
    active++;
    let done = false;
    const release = () => {
      if (!done) {
        active--;
        done = true;
      }
    };
    res.once("close", release);
    res.once("finish", release);
    next();
  };
}

// Only bounded categories become labels. Never use a URL, query, login or token.
export function telemetry() {
  const counts = new Map<string, number>();
  let inflight = 0;
  const start = performance.now();
  const observe: RequestHandler = (req, res, next) => {
    const route = group(req.path),
      t = performance.now();
    inflight++;
    let completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      inflight--;
      const status = res.writableFinished ? Math.floor(res.statusCode / 100) + "xx" : "aborted";
      const labels = '{route="' + route + '",status="' + status + '"}';
      for (const [name, n] of [
        ["bis_http_requests_total", 1],
        ["bis_http_duration_seconds_total", (performance.now() - t) / 1000],
      ] as const) {
        counts.set(name + labels, (counts.get(name + labels) ?? 0) + n);
      }
    };
    res.once("finish", finish);
    res.once("close", finish);
    next();
  };
  function render() {
    return (
      [
        "bis_uptime_seconds " + Math.floor((performance.now() - start) / 1000),
        "bis_http_inflight " + inflight,
        ...Array.from(counts, ([k, v]) => k + " " + v),
      ].join("\n") + "\n"
    );
  }
  return { observe, render };
}

export async function browse(db: Sql, lang: Lang): Promise<Category[]> {
  const rows = await db.rows<{ id: string; count: number }>(
    `SELECT p.category AS id,count(*)::int AS count FROM product_index p
   JOIN active_evidence s ON (p.source_id,p.version)=(s.id,s.version)
   WHERE p.category IS NOT NULL GROUP BY p.category`,
  );
  return rows
    .flatMap(({ id, count }) => {
      const name = categories[id]?.[lang];
      return name ? [{ id, name, count }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, lang));
}
export async function coverage(db: Sql) {
  const [result] = await db.rows<{
    products: number;
    guides: number;
    labs: boolean;
    nextReview: string | null;
  }>(`
  SELECT
   (SELECT count(*)::int FROM product_index p JOIN active_evidence s ON (p.source_id,p.version)=(s.id,s.version)) AS products,
   (SELECT count(*)::int FROM service_guides g JOIN active_evidence s ON (g.source_id,g.version)=(s.id,s.version)) AS guides,
   EXISTS(SELECT 1 FROM active_evidence WHERE id='limsScope' AND version=${labData.version}) AS labs,
   (SELECT min(review_until(id,checked))::text FROM active_evidence WHERE id LIKE 'products%' OR id LIKE 'guide%' OR id='limsScope') AS "nextReview"`);
  if (!result) throw Error("Coverage unavailable");
  return { ...result, labs: result.labs ? labData.labs.length : 0 };
}
export function alertConditions(input: {
  api: boolean;
  inference: boolean;
  expired: number;
  products: number;
  guides: number;
  operators: boolean;
  allowStaged: boolean;
}) {
  const issues: string[] = [];
  if (!input.api) issues.push("api");
  if (!input.inference) issues.push("inference");
  if (input.expired > 0) issues.push("expired-evidence");
  if (!input.allowStaged) {
    if (!input.products || !input.guides) issues.push("missing-coverage");
    if (!input.operators) issues.push("missing-operators");
  }
  return issues;
}
