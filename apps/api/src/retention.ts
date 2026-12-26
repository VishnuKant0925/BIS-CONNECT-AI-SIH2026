import type { Database } from "./db.js";
export async function prune(db: Database) {
  await db.tx(async (s) => {
    await s.rows("DELETE FROM request_budgets WHERE expires_at < now()");
    await s.rows("DELETE FROM passkey_challenges WHERE expires < now()");
    await s.rows("DELETE FROM private_sessions WHERE expires < now()");
    await s.rows(`DELETE FROM interactions WHERE created_at < now()-interval '30 days'
    AND NOT EXISTS(SELECT FROM feedback WHERE interaction_id=interactions.id AND NOT resolved)`);
  });
}
