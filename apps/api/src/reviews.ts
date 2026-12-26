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
