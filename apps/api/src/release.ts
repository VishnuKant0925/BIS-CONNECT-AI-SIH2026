import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Sql } from "./db.js";
import { lookup } from "./catalogue.js";
import { encoderId, tokens } from "./vocabulary.js";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const labels = z
  .array(
    z.strictObject({
      scheme: z.enum(["I", "II"]),
      row: z.number().int().positive(),
      designation: z
        .string()
        .regex(/^IS(?:\/IEC)? \d{3,6}(?: \(Part \d+(?:\/Sec \d+)?\))?(?::\d{4})?$/),
      en: z.string().min(3).max(140),
      hi: z.string().min(3).max(140),
      aliases: z.string().max(240),
    }),
  )
  .min(1);
const release = z.strictObject({
  checked: z.iso.date(),
  version: z.number().int().positive(),
  model: z.literal(encoderId),
  labelsHash: digest,
  pages: z.object({ I: digest, II: digest }),
  proofs: z.record(z.string(), digest),
  vectors: z.array(z.string()),
});
const base =
  "https://www.bis.gov.in/product-certification/products-under-compulsory-certification/";
const urls = {
  I: base + "scheme-i-mark-scheme/?lang=en",
  II: base + "scheme-ii-registration-scheme/?lang=en",
};

export function vector(raw: string) {
  const b = Buffer.from(raw, "base64");
  if (b.length !== 1536) throw Error("Invalid vector dimensions");
  const v = Array.from({ length: 384 }, (_, i) => b.readFloatLE(i * 4));
  if (!(Math.abs(Math.hypot(...v) - 1) < 0.001)) throw Error("Invalid vector norm");
  return JSON.stringify(v);
}
export async function seedProducts(s: Sql, publish: boolean) {
  const read = async (name: string) =>
    JSON.parse(await readFile(new URL("../data/" + name + ".json", import.meta.url), "utf8"));
  const entries = labels.parse(await read("labels"));
  const m = release.parse(await read("release"));
  if (
    createHash("sha256").update(JSON.stringify(entries)).digest("hex") !== m.labelsHash ||
    entries.length !== m.vectors.length ||
    Object.keys(m.proofs).length !== entries.length
  )
    throw Error("Mismatched product release");
  await s.exec("SELECT pg_advisory_xact_lock(26108)");
  for (const scheme of ["I", "II"] as const) {
    const id = "products" + scheme;
    const title = "BIS Scheme " + scheme;
    const [prior] = await s.rows(
      "SELECT snapshot_sha256,labels_sha256 FROM product_releases WHERE source_id=$1 AND version=$2",
      [id, m.version],
    );
    if (prior) {
      if (prior.snapshot_sha256 !== m.pages[scheme] || prior.labels_sha256 !== m.labelsHash)
        throw Error("Release versions are immutable");
      continue;
    }
    const [existing] = await s.rows("SELECT version FROM sources WHERE id=$1", [id]);
    if (existing && m.version !== Number(existing.version) + 1)
      throw Error("Expected next product release");
    // Only development may auto-publish the initial release. Later versions require a reviewer.
    if (!existing)
      await s.rows("INSERT INTO sources VALUES($1,$2,$3,$4)", [
        id,
        title,
        m.version,
        publish ? "published" : "staged",
      ]);
    await s.rows(
      "INSERT INTO source_versions(source_id,version,url,locator,checked,rights) VALUES($1,$2,$3,$4,$5,'link_only')",
      [id, m.version, urls[scheme], "Product list", m.checked],
    );
    await s.rows("INSERT INTO product_releases VALUES($1,$2,$3,$4,$5)", [
      id,
      m.version,
      m.pages[scheme],
      m.labelsHash,
      m.model,
    ]);
    for (const [i, r] of entries.entries()) {
      if (r.scheme !== scheme) continue;
      const { number, part, year, section, invalid } = lookup(r.designation);
      const proof = m.proofs[scheme + r.row];
      if (!proof || !number || invalid) throw Error("Invalid listing evidence " + r.designation);
      await s.rows(
        `INSERT INTO product_index VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
     string_to_array($12,' '),$13::vector)`,
        [
          id,
          m.version,
          r.row,
          proof,
          r.designation,
          number,
          part ?? null,
          section ?? null,
          year ?? null,
          r.en,
          r.hi,
          tokens(r.en + " " + r.hi + " " + r.aliases).join(" "),
          vector(m.vectors[i]!),
        ],
      );
    }
  }
}
