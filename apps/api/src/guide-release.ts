import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Sql } from "./db.js";
import { vector } from "./release.js";
import { encoderId } from "./vocabulary.js";
import { normal } from "./catalogue.js";

export const guideSources = {
  products: [
    "guideProducts",
    "BIS product certification FAQ",
    "https://www.bis.gov.in/product-certification/product-certification-faq/?lang=en",
  ],
  registration: [
    "guideRegistration",
    "BIS CRS registration guide",
    "https://www.crsbis.in/BIS/registration-page.do",
  ],
  fmcs: [
    "guideFmcs",
    "BIS foreign manufacturer applications",
    "https://www.bis.gov.in/fmcs/certification-process/how-to-apply/?lang=en",
  ],
  hallmark: [
    "guideHallmark",
    "BIS hallmarking questions",
    "https://www.bis.gov.in/hallmarking-overview/hallmarking-faqs/hallmarking-faq/?lang=en",
  ],
  overview: [
    "guideSchemes",
    "BIS compulsory certification overview",
    "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/?lang=en",
  ],
  schemex: [
    "guideSchemex",
    "BIS Scheme X FAQ",
    "https://www.bis.gov.in/scheme-x-certification/faq-scheme-x-certification/?lang=en",
  ],
  coc: [
    "guideCoc",
    "BIS Scheme IV guidelines",
    "https://www.bis.gov.in/wp-content/uploads/2021/03/Grant-of-CoC-Guidelines.pdf",
  ],
} as const;
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const page = z.enum(["products", "registration", "fmcs", "hallmark", "overview", "schemex", "coc"]);
const label = z.string().min(2).max(140);
const body = z.string().min(10).max(600);
const entries = z
  .array(
    z.strictObject({
      id: z.string().regex(/^[a-z-]+$/),
      source: page,
      locator: label,
      check: label,
      en: label,
      hi: label,
      phrases: z.array(label).min(2).max(32),
      body_en: body,
      body_hi: body,
    }),
  )
  .min(1);
const manifest = z.strictObject({
  version: z.number().int().positive(),
  model: z.literal(encoderId),
  digest: sha,
  urls: z.record(page, z.url()),
  checked: z.iso.date(),
  proofs: z.record(z.string(), sha),
  vectors: z.record(z.string(), z.string()),
});
export async function seedGuides(s: Sql, local: boolean) {
  const read = async (file: string) =>
    JSON.parse(await readFile(new URL("../data/" + file + ".json", import.meta.url), "utf8"));
  const rows = entries.parse(await read("guides"));
  const m = manifest.parse(await read("guide-index"));
  if (
    createHash("sha256").update(JSON.stringify(rows)).digest("hex") !== m.digest ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    rows.length !== Object.keys(m.proofs).length ||
    rows.length !== Object.keys(m.vectors).length
  )
    throw Error("Guide release mismatch");
  for (const source of page.options) {
    const [id, title, url] = guideSources[source];
    const cards = rows.filter((row) => row.source === source);
    if (url !== m.urls[source] || !cards.length) throw Error("Unrecognised guide source");
    const existing = await s.rows<{ latest: number }>(
      "SELECT max(version)::int AS latest FROM source_versions WHERE source_id=$1 HAVING count(*)>0",
      [id],
    );
    const prior = await s.rows<{ release_digest: string }>(
      "SELECT release_digest FROM service_guides WHERE source_id=$1 AND version=$2",
      [id, m.version],
    );
    if (prior.length) {
      if (prior.length !== cards.length || prior.some((row) => row.release_digest !== m.digest))
        throw Error("Immutable guide release changed");
      continue;
    }
    if (existing[0] && m.version <= existing[0].latest)
      throw Error("Expected a newer guide release");
    if (!existing.length)
      await s.rows("INSERT INTO sources VALUES ($1,$2,$3,$4)", [
        id,
        title,
        m.version,
        local ? "published" : "staged",
      ]);
    await s.rows(
      "INSERT INTO source_versions(source_id,version,url,locator,checked,rights) VALUES($1,$2,$3,$4,$5,'link_only')",
      [id, m.version, url, cards.map((c) => c.locator).join(", "), m.checked],
    );
    for (const c of cards) {
      const proof = m.proofs[c.id],
        v = m.vectors[c.id];
      if (!proof || !v) throw Error("Guide reference missing");
      await s.rows(
        `INSERT INTO service_guides VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
 ARRAY(SELECT jsonb_array_elements_text($12::jsonb)),$13::vector)`,
        [
          id,
          m.version,
          c.id,
          c.locator,
          proof,
          m.digest,
          m.model,
          c.en,
          c.hi,
          c.body_en,
          c.body_hi,
          JSON.stringify(
            c.phrases.map((t) =>
              normal(t)
                .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
                .trim()
                .replace(/\blicen[cs]es?\b/g, "licence"),
            ),
          ),
          vector(v),
        ],
      );
    }
  }
}
