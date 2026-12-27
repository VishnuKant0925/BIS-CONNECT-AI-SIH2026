import type { Insight } from "@bis/contracts";
import type { Sql } from "./db.js";
import { current } from "./catalogue.js";

// Only aggregate counts leave the database. Variant names and account IDs are private.
export async function reviewQueue(db: Sql) {
  return db.rows(`WITH listed AS (${current}), impacts AS (
 SELECT p.source_id, count(*)::int AS affected FROM product_index p JOIN saved_cases c
 ON c.release=p.version AND c.listing_id=substring(p.source_id from 9)||p.serial::text
 GROUP BY p.source_id)
 SELECT l.*,review_until(l.id,l.checked::date)::text AS "reviewBy",
 (review_until(l.id,l.checked::date)-CURRENT_DATE)::int AS "daysLeft",
 COALESCE(i.affected,0)::int AS "affectedCases"
 FROM listed l LEFT JOIN impacts i ON i.source_id=l.id
 ORDER BY "daysLeft",l.id`);
}

export async function reminders(db: Sql) {
  const rows = await reviewQueue(db);
  return rows
    .filter((row) => row.state === "published" && Number(row.daysLeft) <= 14)
    .map(({ id, version, reviewBy, daysLeft, affectedCases }) => ({
      id,
      version,
      reviewBy,
      daysLeft,
      affectedCases,
    }));
}

/** Thirty-day outcome counts by topic. No question text exists to include. */
export async function insights(db: Sql) {
  return db.rows<Insight>(`SELECT i.intent,count(*)::int AS total,
 count(*) FILTER (WHERE i.outcome='limited')::int AS limited,
 count(*) FILTER (WHERE i.outcome='clarify')::int AS clarify,
 count(*) FILTER (WHERE EXISTS(SELECT 1 FROM feedback f WHERE f.interaction_id=i.id))::int AS reported
 FROM interactions i WHERE i.created_at > now()-interval '30 days'
 GROUP BY i.intent ORDER BY total DESC,i.intent`);
}
