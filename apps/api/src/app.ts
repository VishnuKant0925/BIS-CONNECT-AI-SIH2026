import express, { type ErrorRequestHandler } from "express";
import { orderChanges } from "./changes.js";
import { findLabs } from "./scope.js";
import {
  browse,
  concurrency,
  coverage,
  sharedLimits,
  telemetry,
  type SharedLimits,
} from "./operations.js";
import { randomUUID } from "node:crypto";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { lang, listingId, query, report, schemes } from "@bis/contracts";
import { admin, Failure } from "./admin.js";
import { answer } from "./assistant.js";
import { related, search } from "./search.js";
import { certificationPlan } from "./plan.js";
import { records } from "./catalogue.js";
import { privateApi, principal } from "./private.js";
import { labLeads } from "./directory.js";
import { matchLabs } from "./labs.js";
import type { Database } from "./db.js";

type Options = {
  maxInflight?: number;
  shared?: SharedLimits;
  draining?: () => boolean;
  ai: string;
  fixtures: boolean;
  editor?: string;
  reviewer?: string;
  origin?: string;
  requireAccounts?: boolean;
  editorAccount?: string;
  reviewerAccount?: string;
};
export function createApp(db: Database, options: Options) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  const metrics = telemetry();
  app.use((_, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Request-ID", randomUUID());
    next();
  });
  app.get("/health/live", (_, res) => res.json({ ok: true }));
  app.get("/health/ready", async (_, res) => {
    if (options.draining?.()) {
      res.status(503).json({ ok: false });
      return;
    }
    try {
      await db.rows("SELECT 1 FROM active_evidence,request_budgets LIMIT 0");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  app.get("/metrics", (_, res) => res.type("text/plain").send(metrics.render()));
  app.use("/v1", metrics.observe, concurrency(options.maxInflight ?? 64));
  app.use(
    "/v1",
    options.shared
      ? sharedLimits(db, options.shared)
      : rateLimit({
          windowMs: 60000,
          limit: 180,
          legacyHeaders: false,
          standardHeaders: "draft-8",
          message: { error: "Rate limit exceeded" },
        }),
  );
  app.use(express.json({ limit: "8kb", strict: true, inflate: false }));
  app.get("/v1/coverage", async (_, res) => res.json(await coverage(db)));
  app.get("/v1/categories", async (req, res) => {
    const { language } = z.strictObject({ language: lang.default("en") }).parse(req.query);
    res.json(await browse(db, language));
  });
  app.get("/v1/changes", async (req, res) => {
    const { language } = z.strictObject({ language: lang.default("en") }).parse(req.query);
    res.json(orderChanges((await records(db, language)).byId, language));
  });
  app.get("/v1/labs/search", async (req, res) => {
    const { q, ...filter } = z
      .strictObject({
        q: z.string().trim().min(3).max(120),
        state: z.string().max(60).optional(),
        edition: z
          .string()
          .regex(/^\d{4}$/)
          .optional(),
        offset: z.coerce.number().int().min(0).max(5000).default(0),
        limit: z.coerce.number().int().min(1).max(30).default(10),
      })
      .parse(req.query);
    const { byId } = await records(db, "en");
    res.json(findLabs(byId.get("limsScope"), q, filter));
  });
  app.get("/v1/standards", async (req, res) => {
    const { q, language, offset, limit, scheme, category } = z
      .strictObject({
        limit: z.coerce.number().int().min(1).max(30).default(12),
        offset: z.coerce.number().int().min(0).max(10000).default(0),
        q: z.string().max(120).default(""),
        scheme: schemes.optional(),
        category: z
          .string()
          .regex(/^[a-z]{3,20}$/)
          .optional(),
        language: lang.default("en"),
      })
      .parse(req.query);
    res.json(
      (await search(db, language, q, options.ai, offset, limit, undefined, scheme, category)).items,
    );
  });
  const listed = {
    listing: listingId,
    version: z.coerce.number().int().positive().max(2147483647),
    language: lang.default("en"),
  };
  app.get("/v1/related", async (req, res) => {
    const { listing, version, language } = z.strictObject(listed).parse(req.query);
    res.json(await related(db, language, listing, version));
  });
  app.get("/v1/plan", async (req, res) => {
    const { listing, version, language, origin } = z
      .strictObject({ ...listed, origin: z.enum(["india", "abroad"]).default("india") })
      .parse(req.query);
    const plan = await certificationPlan(db, language, listing, version, origin);
    if (!plan) throw new Failure(404, "Listing unavailable. Search again.");
    res.json(plan);
  });
  app.post("/v1/ask", async (req, res) =>
    res.json(await answer(db, query.parse(req.body), options.ai)),
  );
  app.get("/v1/labs", async (req, res) => {
    const { edition, tests, city } = z
      .strictObject({
        edition: z.enum(["2019", "2025"]),
        tests: z.enum(["A", "B", "A,B"]),
        city: z.enum(["Jodhpur", "Jaipur"]),
      })
      .parse(req.query);
    const { byId } = await records(db, "en");
    const source = byId.get("labs");
    res.json({
      source,
      leads: labLeads(byId.get("limsToys"), edition),
      example: options.fixtures,
      sites: options.fixtures ? matchLabs(edition, tests.split(","), city) : [],
    });
  });
  app.post("/v1/feedback", async (req, res) => {
    const { interactionId, reason } = report.parse(req.body);
    const [row] = await db.rows(
      `INSERT INTO feedback(id,interaction_id,reason)
    SELECT $1,id,$3 FROM interactions WHERE id=$2 ON CONFLICT(interaction_id,reason)
    DO UPDATE SET reason=EXCLUDED.reason RETURNING id`,
      [randomUUID(), interactionId, reason],
    );
    if (!row) throw new Failure(404, "Interaction not found");
    res.status(201).json(row);
  });
  if (options.origin) app.use("/v1/private", privateApi(db, options.origin, !!options.shared));
  app.use(
    "/v1/admin",
    async (req, res, next) => {
      if (options.requireAccounts) {
        res.locals.account = await principal(db, req.get("x-case-token"));
        if (!res.locals.account) throw new Failure(401, "Passkey session required");
      }
      next();
    },
    admin(
      db,
      options.editor,
      options.reviewer,
      options.requireAccounts
        ? { editor: options.editorAccount, reviewer: options.reviewerAccount }
        : undefined,
      !!options.shared,
    ),
  );
  app.use((_, res) => res.status(404).json({ error: "Not found" }));
  const handler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof Failure) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err.status === 415) {
      res.status(415).json({ error: "Unsupported content" });
      return;
    }
    if (err instanceof z.ZodError || err.status === 400 || err.status === 413) {
      res.status(err.status === 413 ? 413 : 400).json({ error: "Invalid request" });
      return;
    }
    console.error("Request failed", res.getHeader("X-Request-ID"), err?.code ?? "internal");
    res.status(500).json({ error: "Unable to complete request" });
  };
  app.use(handler);
  return app;
}
