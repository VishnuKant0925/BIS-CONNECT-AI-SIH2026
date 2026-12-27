import { productClaims } from "./rag.js";
import { listingKey, type Answer, type Evidence } from "@bis/contracts";
import { aboutText, noticeText, productFacts } from "./facts.js";
import type { Sql } from "./db.js";

function permitted(ref: Evidence) {
  try {
    const url = new URL(ref.url);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      ["www.bis.gov.in", "www.crsbis.in", "lims.bis.gov.in"].includes(url.host) &&
      ref.locator.trim().length >= 2
    );
  } catch {
    return false;
  }
}

/** Verify evidence *after* generation. Keep the shared locks until the trace is written. */
export async function validateClaims(s: Sql, a: Answer) {
  const citations = [...a.blocks.flatMap((b) => b.sources), ...a.standards.map((x) => x.source)];
  if (!citations.length) return a.status === "limited" && !a.blocks.length && !a.standards.length;
  if (citations.some((c) => !permitted(c)) || a.blocks.some((b) => !b.sources.length)) return false;
  const keys = [...new Set(citations.map((c) => c.id))];
  const active = await s.rows<{
    id: string;
    version: number;
    url: string;
    locator: string;
    checked: string;
  }>(
    `SELECT s.id,s.version,v.url,v.locator,v.checked::text FROM sources s
   JOIN source_versions v ON (s.id,s.version)=(v.source_id,v.version)
   WHERE s.state='published' AND CURRENT_DATE BETWEEN v.checked AND review_until(s.id,v.checked)
   AND s.id IN (SELECT jsonb_array_elements_text($1::jsonb))
   ORDER BY s.id FOR SHARE OF s`,
    [JSON.stringify(keys)],
  );
  if (keys.length !== active.length) return false;
  const products = a.standards.filter((p) => p.scheme);
  for (const ref of citations) {
    const source = active.find((r) => r.id === ref.id);
    if (
      !source ||
      source.version !== ref.version ||
      source.url !== ref.url ||
      source.checked !== ref.checked
    )
      return false;
    if (ref.id.startsWith("products")) {
      if (!products.some((p) => p.source.id === ref.id && p.source.locator === ref.locator))
        return false;
    } else if (!ref.id.startsWith("guide") && source.locator !== ref.locator) return false;
  }
  if (products.length) {
    const top = products[0]!;
    if (a.retrieval && a.retrieval.generation !== "clarification") {
      const claim = a.blocks[0];
      if (
        !claim ||
        claim.sources.length !== 1 ||
        claim.sources[0]?.id !== top.source.id ||
        claim.sources[0].locator !== top.source.locator ||
        a.retrieval.ids[0] !== top.id ||
        !productClaims(top, a.language).includes(claim.text)
      )
        return false;
      // Every other statement drawn from the listing is rebuilt from stored facts and compared.
      const drawn = a.blocks
        .slice(1)
        .filter((b) => b.sources.some((c) => c.id.startsWith("products")));
      if (drawn.length) {
        const facts = await productFacts(s, top);
        const allowed = [
          facts?.notice ? noticeText(facts.notice, a.language) : undefined,
          aboutText(top, facts, undefined, a.language).text,
        ];
        for (const block of drawn) {
          const lims = block.sources.find((c) => c.id === "limsScope");
          if (
            block.sources.some((c) => c !== lims && c.locator !== top.source.locator) ||
            !(lims
              ? aboutText(top, facts, lims, a.language).text === block.text
              : allowed.includes(block.text))
          )
            return false;
        }
      }
    }
    const evidence = await s.rows<{
      source_id: string;
      serial: number;
      designation: string;
      label: string;
    }>(
      `SELECT p.source_id,p.serial,p.designation,CASE WHEN $1='hi' THEN title_hi ELSE title_en END AS label
     FROM product_index p JOIN sources s ON s.id=p.source_id AND s.version=p.version
     WHERE (p.source_id,p.serial) IN (SELECT src,num FROM jsonb_to_recordset($2::jsonb) AS k(src text,num int))`,
      [
        a.language,
        JSON.stringify(products.map((p) => ({ src: p.source.id, num: listingKey(p.id).row }))),
      ],
    );
    if (
      !products.every((p) =>
        evidence.some(
          (e) =>
            p.source.id === e.source_id &&
            p.id === p.scheme + String(e.serial) &&
            p.designation === e.designation &&
            p.title === e.label &&
            p.source.locator === (a.language === "hi" ? "क्रमांक " : "Item ") + e.serial,
        ),
      )
    )
      return false;
  }
  const guides = citations.filter((c) => c.id.startsWith("guide"));
  if (guides.length) {
    const ids = a.retrieval?.ids ?? [];
    const facts = await s.rows<{ source_id: string; locator: string; slug: string; body: string }>(
      `SELECT g.source_id,g.locator,g.slug,CASE WHEN $1='hi' THEN g.body_hi ELSE g.body_en END AS body
    FROM service_guides g JOIN sources s ON s.id=g.source_id AND s.version=g.version
    WHERE g.slug IN (SELECT jsonb_array_elements_text($2::jsonb))`,
      [a.language, JSON.stringify(ids)],
    );
    if (facts.length !== ids.length || guides.length !== facts.length) return false;
    for (const [index, block] of a.blocks.entries()) {
      if (
        block.sources.length !== 1 ||
        !facts.some(
          (f) =>
            f.slug === ids[index] &&
            f.source_id === block.sources[0]?.id &&
            f.locator === block.sources[0].locator &&
            (a.status === "clarify" || f.body === block.text),
        )
      )
        return false;
    }
  }
  return true;
}
