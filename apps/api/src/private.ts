import { Router } from "express";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { lang } from "@bis/contracts";
import { Failure } from "./admin.js";
import { followup, savedProducts } from "./search.js";
import type { Database } from "./db.js";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export async function principal(db: Database, token?: string) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  const [session] = await db.rows<{ owner_id: string }>(
    "SELECT owner_id FROM private_sessions WHERE digest=$1 AND expires>now()",
    [digest(token)],
  );
  return session?.owner_id;
}
export function privateApi(db: Database, origin: string, shared = false) {
  const router = Router(),
    rpID = new URL(origin).hostname;
  const fail = () => new Failure(401, "Passkey verification failed");
  if (!shared) router.use(rateLimit({ limit: 60, windowMs: 60000, legacyHeaders: false }));
  router.post("/start", async (req, res) => {
    const { kind } = z.strictObject({ kind: z.enum(["create", "login"]) }).parse(req.body);
    const account = randomUUID(),
      id = randomUUID();
    const options =
      kind === "create"
        ? await generateRegistrationOptions({
            rpID,
            rpName: "BIS Connect AI",
            userName: "BIS " + account.slice(0, 8),
            userID: new TextEncoder().encode(account),
            attestationType: "none",
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
          })
        : await generateAuthenticationOptions({ rpID, userVerification: "required" });
    await db.rows("INSERT INTO passkey_challenges(id,kind,account,challenge) VALUES($1,$2,$3,$4)", [
      id,
      kind,
      account,
      options.challenge,
    ]);
    res.json({ id, options });
  });
  router.post("/finish", async (req, res) => {
    const { id, response } = z
      .strictObject({
        id: z.uuid(),
        response: z.object({ id: z.string().max(1500) }).passthrough(),
      })
      .parse(req.body);
    // Consume outside the verification transaction so failed attempts cannot be replayed.
    const [attempt] = await db.rows<{ kind: string; account: string; challenge: string }>(
      "DELETE FROM passkey_challenges WHERE id=$1 AND expires>now() RETURNING kind,account,challenge",
      [id],
    );
    if (!attempt) throw fail();
    const checks = {
      expectedOrigin: origin,
      expectedRPID: rpID,
      expectedChallenge: attempt.challenge,
      requireUserVerification: true,
    };
    const token = randomBytes(32).toString("base64url");
    const account = await db.tx(async (s) => {
      let owner = attempt.account;
      if (attempt.kind === "create") {
        const r = await verifyRegistrationResponse({
          ...checks,
          response: response as unknown as RegistrationResponseJSON,
        }).catch(() => {
          throw fail();
        });
        if (!r.verified) throw fail();
        const key = r.registrationInfo.credential;
        const [inserted] = await s.rows(
          "INSERT INTO accounts(id,credential_id,public_key,signature_counter) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
          [owner, key.id, Buffer.from(key.publicKey).toString("base64url"), key.counter],
        );
        if (!inserted) throw fail();
      } else {
        const [row] = await s.rows<{ id: string; public_key: string; signature_counter: string }>(
          "SELECT id,public_key,signature_counter FROM accounts WHERE credential_id=$1 FOR UPDATE",
          [response.id],
        );
        if (!row) throw fail();
        const login = response as unknown as AuthenticationResponseJSON;
        if (
          login.response?.userHandle &&
          Buffer.from(login.response.userHandle, "base64url").toString() !== row.id
        )
          throw fail();
        const r = await verifyAuthenticationResponse({
          ...checks,
          response: login,
          credential: {
            id: response.id,
            counter: Number(row.signature_counter),
            publicKey: Uint8Array.from(Buffer.from(row.public_key, "base64url")),
          },
        }).catch(() => {
          throw fail();
        });
        if (!r.verified) throw fail();
        owner = row.id;
        await s.rows("UPDATE accounts SET signature_counter=$1 WHERE id=$2", [
          r.authenticationInfo.newCounter,
          owner,
        ]);
      }
      await s.rows("INSERT INTO private_sessions(digest,owner_id) VALUES($1,$2)", [
        digest(token),
        owner,
      ]);
      return owner;
    });
    // The private proxy transforms this header into an HttpOnly cookie.
    res.set("X-Session-Token", token).json({ account });
  });
  router.use(async (req, res, next) => {
    const account = await principal(db, req.get("x-case-token"));
    if (!account) throw new Failure(401, "Sign in with your passkey");
    res.locals.owner = account;
    next();
  });
  router.post("/logout", async (req, res) => {
    await db.rows("DELETE FROM private_sessions WHERE digest=$1", [
      digest(req.get("x-case-token")!),
    ]);
    res.sendStatus(204);
  });
  router.post("/close", async (req, res) => {
    z.strictObject({ confirm: z.literal("delete") }).parse(req.body);
    await db.rows("DELETE FROM accounts WHERE id=$1", [res.locals.owner]);
    res.sendStatus(204);
  });
  router.get("/cases", async (req, res) => {
    const language = lang.default("en").parse(req.query.language);
    const rows = await db.rows<{ id: string; listing: string; version: number; variant: string }>(
      "SELECT id,listing_id AS listing,release AS version,variant FROM saved_cases WHERE owner_id=$1 ORDER BY created DESC LIMIT 50",
      [res.locals.owner],
    );
    const items = await savedProducts(db, language, rows);
    const entries = rows.map((row) => ({
      ...row,
      item: items.get(row.listing + "@" + row.version),
    }));
    res.json({ account: res.locals.owner, cases: entries });
  });
  router.post("/cases", async (req, res) => {
    const c = z
      .strictObject({
        listing: z.string().regex(/^I{1,2}[1-9][0-9]{0,5}$/),
        version: z.number().int().positive().max(2147483647),
        variant: z.string().trim().min(1).max(100),
      })
      .parse(req.body);
    const id = randomUUID();
    await db.tx(async (s) => {
      await s.rows("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [res.locals.owner]);
      const [count] = await s.rows<{ n: number }>(
        "SELECT count(*)::int AS n FROM saved_cases WHERE owner_id=$1",
        [res.locals.owner],
      );
      if (count!.n >= 50) throw new Failure(409, "Case limit reached");
      if (!(await followup(s, "en", c.listing, c.version)).items.length)
        throw new Failure(409, "Review the new product release");
      await s.rows(
        "INSERT INTO saved_cases(id,owner_id,listing_id,release,variant) VALUES($1,$2,$3,$4,$5)",
        [id, res.locals.owner, c.listing, c.version, c.variant],
      );
    });
    res.status(201).json({ id });
  });
  router.post("/cases/remove", async (req, res) => {
    const { id } = z.strictObject({ id: z.uuid() }).parse(req.body);
    const [removed] = await db.rows(
      "DELETE FROM saved_cases WHERE id=$1 AND owner_id=$2 RETURNING id",
      [id, res.locals.owner],
    );
    if (!removed) throw new Failure(404, "Case not found");
    res.sendStatus(204);
  });
  return router;
}
