import { insights, reviewQueue } from "./reviews.js";
import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { decision, type AdminSource } from "@bis/contracts";
import { current } from "./catalogue.js";
import type { Database } from "./db.js";

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function matches(value: string, key?: string) {
  return (
    !!key &&
    Buffer.byteLength(key) === Buffer.byteLength(value) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(key))
  );
}
export function admin(
  db: Database,
  editor?: string,
  reviewer?: string,
  accounts?: { editor?: string; reviewer?: string },
  shared = false,
) {
  const router = Router();
  if (!shared) router.use(rateLimit({ limit: 40, windowMs: 60000, legacyHeaders: false }));
  router.use(async (req, res, next) => {
    const token = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
    const actor = matches(token, editor) ? "editor" : matches(token, reviewer) ? "reviewer" : null;
    if (!actor) throw new Failure(401, "Access denied");
    if (accounts && (!accounts[actor] || accounts[actor] !== res.locals.account)) {
      await db.rows(
        "INSERT INTO audit_events(actor,action,subject,reason,principal) VALUES($1,'deny','review','Role mismatch',$2)",
        [actor, res.locals.account],
      );
      throw new Failure(403, "Account has no access to this role");
    }
    res.locals.actor = actor;
    next();
  });
  router.get("/", async (_, res) => {
    const sources = await reviewQueue(db);
    const drafts = await db.rows(
      `SELECT source_id, v.version, url, locator,checked::text FROM source_versions v JOIN sources s ON s.id=v.source_id WHERE v.version>s.version`,
    );
    const issues =
      await db.rows(`SELECT f.id,reason,intent,resolved,ARRAY(SELECT jsonb_object_keys(i.evidence)) AS "sourceIds"
     FROM feedback f JOIN interactions i ON f.interaction_id=i.id ORDER BY f.created_at DESC LIMIT 100`);
    const audit = await db.rows("SELECT * FROM audit_events ORDER BY id DESC LIMIT 100");
    res.json({
      actor: res.locals.actor,
      sources,
      drafts,
      issues,
      audit,
      insights: await insights(db),
    });
  });
  router.post("/sources/:id", async (req, res) => {
    const id = z
      .string()
      .regex(/^[A-Za-z0-9]+$/)
      .parse(req.params.id);
    const { action, reason, draft, expectedVersion } = decision.parse(req.body);
    const actor = res.locals.actor;
    if (action === "stage" ? actor !== "editor" : actor !== "reviewer")
      throw new Failure(403, "Wrong role");
    const rejected = await db.tx(async (s) => {
      const [src] = await s.rows<AdminSource>(current + " WHERE s.id=$1 FOR UPDATE OF s", [id]);
      if (!src) throw new Failure(404, "Unknown source");
      if (src.version !== expectedVersion) throw new Failure(409, "Refresh source before acting");
      if (action === "stage") {
        if (
          /^(?:products(?:IV|X|I{1,2})|limsScope|endedOrders|endedMachinery|upcomingOrders|guide[A-Z][a-z]+)$/.test(
            id,
          )
        )
          throw new Failure(409, "Stage a validated evidence release instead");
        if (!draft || src.staged)
          throw new Failure(409, "A new draft is required and only one may be pending");
        const url = new URL(draft.url);
        if (
          url.protocol !== "https:" ||
          !["www.bis.gov.in", "www.crsbis.in"].includes(url.host) ||
          url.username ||
          url.password ||
          draft.checked > new Date().toISOString().slice(0, 10)
        )
          throw new Failure(400, "Invalid source or check date");
        await s.rows(
          "INSERT INTO source_versions(source_id,version,url,locator,checked,rights,staged_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            id,
            src.version + 1,
            url.href,
            draft.locator,
            draft.checked,
            draft.rights,
            res.locals.account ?? null,
          ],
        );
      } else if (action === "publish") {
        if (!src.staged && src.state !== "staged")
          throw new Failure(409, "No reviewed draft to publish");
        // Versions can have gaps when an older database skipped a release.
        const [target] = await s.rows<{
          version: number;
          staged_by: string | null;
          future: boolean;
        }>(
          `SELECT version,staged_by,NOT (CURRENT_DATE BETWEEN checked AND review_until(source_id,checked)) AS future
   FROM source_versions WHERE source_id=$1 AND version>=$2 ORDER BY version LIMIT 1`,
          [id, src.version + Number(src.staged)],
        );
        if (!target || target.future) throw new Failure(409, "Invalid publication date");
        if (target.staged_by && target.staged_by === res.locals.account) {
          await s.rows(
            "INSERT INTO audit_events(actor,action,subject,reason,principal) VALUES($1,'deny',$2,'Self-approval blocked',$3)",
            [actor, id, res.locals.account],
          );
          return true;
        }
        await s.rows("UPDATE sources SET state='published',version=$2 WHERE id=$1", [
          id,
          target.version,
        ]);
      } else {
        await s.rows("UPDATE sources SET state='withdrawn' WHERE id=$1", [id]);
      }
      await s.rows(
        "INSERT INTO audit_events(actor,action,subject,reason,principal) VALUES($1,$2,$3,$4,$5)",
        [actor, action, id + "@" + expectedVersion, reason, res.locals.account ?? null],
      );
      return false;
    });
    if (rejected) throw new Failure(403, "Independent review required");
    res.sendStatus(204);
  });
  router.post("/feedback/:id/resolve", async (req, res) => {
    if (res.locals.actor !== "reviewer") throw new Failure(403, "Reviewer required");
    const id = z.uuid().parse(req.params.id);
    const { reason } = z
      .strictObject({ reason: z.string().trim().min(5).max(240) })
      .parse(req.body);
    await db.tx(async (s) => {
      if (
        !(
          await s.rows(
            "UPDATE feedback SET resolved=true WHERE id=$1 AND NOT resolved RETURNING id",
            [id],
          )
        ).length
      )
        throw new Failure(404, "No open issue");
      await s.rows(
        "INSERT INTO audit_events(actor,action,subject,reason,principal) VALUES('reviewer','resolve',$1,$2,$3)",
        [id, reason, res.locals.account ?? null],
      );
    });
    res.sendStatus(204);
  });
  return router;
}
