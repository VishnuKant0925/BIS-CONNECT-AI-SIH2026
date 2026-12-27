import { constraints, conflict } from "./language.js";
import { z } from "zod";
import {
  listingKey,
  type Lang,
  type RelatedItem,
  type Scheme,
  type Standard,
} from "@bis/contracts";
import type { Sql } from "./db.js";
import { lookup, measured, records } from "./catalogue.js";
import { encoderId, scrub, tokens } from "./vocabulary.js";

const result = z.object({
  model: z.literal(encoderId),
  vector: z.array(z.number().finite()).length(384),
});
export async function embed(ai: string, text: string) {
  const safe = scrub(text);
  if (!safe) return;
  try {
    const response = await fetch(ai + "/v1/embed", {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(1250),
      body: JSON.stringify({ text: safe }),
    });
    if (!response.ok) return;
    const { vector } = result.parse(await response.json());
    if (Math.abs(Math.hypot(...vector) - 1) < 0.002) return JSON.stringify(vector);
  } catch {
    /* Lexical retrieval is independent of the inference service. */
  }
}

// Words too general to identify a product by themselves.
const weak = new Set([
  "electric",
  "steel",
  "general",
  "safety",
  "power",
  "domestic",
  "household",
  "gas",
  "digital",
  "wireless",
  "smart",
  "water",
  "air",
  "fire",
  "light",
  "mobile",
  "plastic",
  "glass",
  "safety",
  "usb",
  "electrical",
  "bike",
  "industrial",
  "room",
  "work",
  "office",
  "stainless",
  "white",
  "replacement",
  "test",
  "tests",
  "sheet",
  "materials",
  "standard",
  "holder",
  "wire",
  "led",
  "plastic",
  "card",
  "head",
  "machine",
  "screen",
  "handle",
  "light",
  "size",
  "portable",
  "cover",
  "model",
  "etc",
  "baby",
  "street",
  "home",
  "building",
  "led",
  "protective",
  "motorcycle",
]);

const filler =
  "and or with of on by use used worn type types other general और या वाले वाली वाला पर में हेतु".split(
    " ",
  );
type Hit = {
  source_id: string;
  version: number;
  serial: number;
  designation: string;
  title_en: string;
  title_hi: string;
  terms: string[];
  url: string;
  checked: string;
  title: string;
  sim: number | null;
  hits: number;
};
export type Selection = { items: Standard[]; ambiguous: boolean };
const base = ` FROM product_index p
 JOIN sources s ON s.id=p.source_id AND s.version=p.version AND s.state='published'
 JOIN source_versions v ON v.source_id=p.source_id AND v.version=p.version
 WHERE CURRENT_DATE BETWEEN v.checked AND review_until(s.id,v.checked)`;
const fields =
  "p.source_id,p.version,p.serial,p.designation,p.title_en,p.title_hi,p.terms,s.title,v.url,v.checked::text";
const select = "SELECT " + fields + ", NULL::float AS sim,0 AS hits" + base;
function present(r: Hit, l: Lang, match?: Standard["match"]): Standard {
  const scheme = r.source_id.slice("products".length) as Scheme;
  return {
    id: scheme + String(r.serial),
    designation: r.designation,
    scheme,
    match,
    title: l === "hi" ? r.title_hi : r.title_en,
    source: {
      id: r.source_id,
      title: r.title,
      version: r.version,
      url: r.url,
      checked: r.checked,
      locator: (l === "hi" ? "क्रमांक " : "Item ") + r.serial,
    },
  };
}

/** Diagnostic baseline. It cannot answer users or bypass source lifecycle checks. */
export async function denseBaseline(
  db: Sql,
  lang: Lang,
  q: string,
  ai: string,
): Promise<Selection> {
  if (lookup(q).number) return search(db, lang, q, ai);
  const v = await embed(ai, q);
  if (!v) throw Error("Missing evaluation embedding");
  const rows = await db.rows<Hit>(
    `SELECT ${fields},1-(p.embedding <=> $1::vector) AS sim,0 AS hits
  ${base} ORDER BY p.embedding <=> $1::vector LIMIT 5`,
    [v],
  );
  return {
    items: rows.filter((r) => (r.sim ?? 0) >= 0.83).map((r) => present(r, lang, "semantic")),
    ambiguous: true,
  };
}

export async function savedProducts(
  db: Sql,
  lang: Lang,
  rows: { listing: string; version: number }[],
) {
  const items = new Map<string, Standard>();
  if (!rows.length) return items;
  const keys = rows.map((row) => ({
    src: listingKey(row.listing).source,
    ver: row.version,
    num: listingKey(row.listing).row,
  }));
  const hits = await db.rows<Hit>(
    select +
      ` AND (p.source_id,p.version,p.serial) IN
 (SELECT src,ver,num FROM jsonb_to_recordset($1::jsonb) AS k(src text,ver int,num int))`,
    [JSON.stringify(keys)],
  );
  for (const row of hits) {
    const item = present(row, lang, "exact");
    items.set(item.id + "@" + item.source.version, item);
  }
  return items;
}
export async function followup(
  db: Sql,
  lang: Lang,
  id: string,
  version: number,
): Promise<Selection> {
  const [row] = await db.rows<Hit>(
    select + " AND p.source_id=$1 AND p.serial=$2 AND p.version=$3",
    [listingKey(id).source, listingKey(id).row, version],
  );
  return { items: row ? [present(row, lang, "exact")] : [], ambiguous: false };
}
/**
 * Other published entries near a confirmed listing. Entries under the same IS number come first.
 * Neighbours must also share a specific
 * product word, because vectors alone relate laptops to pads. This is a browsing aid and never a statement that another standard applies.
 */
export async function related(
  db: Sql,
  lang: Lang,
  id: string,
  version: number,
): Promise<RelatedItem[]> {
  const rows = await db.rows<Hit & { same: boolean }>(
    `WITH origin AS (SELECT p.source_id,p.serial,p.is_number,p.terms,p.embedding ${base}
   AND p.source_id=$1 AND p.serial=$2 AND p.version=$3),
 near AS (SELECT ${fields},1-(p.embedding <=> (SELECT embedding FROM origin)) AS sim,0 AS hits,
   p.is_number=(SELECT is_number FROM origin) AS same ${base}
   AND EXISTS(SELECT 1 FROM origin)
   AND (p.source_id,p.serial) NOT IN (SELECT source_id,serial FROM origin)),
 ranked AS (SELECT *,row_number() OVER (PARTITION BY same ORDER BY sim DESC,source_id,serial) AS pos
   FROM near WHERE same OR (sim>=0.86 AND EXISTS(
     SELECT 1 FROM unnest(near.terms) AS t WHERE t=ANY((SELECT terms FROM origin)::text[])
     AND t NOT IN (SELECT jsonb_array_elements_text($4::jsonb)))))
 SELECT * FROM ranked WHERE pos<=3 ORDER BY same DESC,pos`,
    [listingKey(id).source, listingKey(id).row, version, JSON.stringify([...weak, ...filler])],
  );
  return rows.map((r) => ({
    ...present(r, lang),
    relation: r.same ? "same_standard" : "similar_product",
  }));
}
export async function search(
  db: Sql,
  lang: Lang,
  q: string,
  ai: string,
  offset = 0,
  limit = 12,
  legacy?: Awaited<ReturnType<typeof records>>,
  scheme?: Scheme,
  category?: string,
): Promise<Selection> {
  const { input, number, section, part, year, invalid } = lookup(q);
  const none = { items: [], ambiguous: false };
  if (
    invalid ||
    (!number &&
      !measured(input) &&
      /^(?:is(?:\s*\/\s*(?:iso|iec))?\s*[-: ]*\d|\d{3,})/i.test(input))
  )
    return none;
  // The scheme filter applies to browsing only. The ranker must see every candidate.
  if (!input && (scheme || category)) {
    const rows = await db.rows<Hit>(
      select +
        ` AND ($3::text IS NULL OR p.source_id=$3) AND ($4::text IS NULL OR p.category=$4)
   ORDER BY p.title_en,p.source_id,p.serial LIMIT $1 OFFSET $2`,
      [limit, offset, scheme ? "products" + scheme : null, category ?? null],
    );
    return { items: rows.map((r) => present(r, lang)), ambiguous: false };
  }
  const old = legacy ?? (await records(db, lang));
  const classic = old.find(input);
  if (!input || number) {
    const slots = Math.min(limit, Math.max(0, classic.length - offset));
    const condition = number
      ? ` AND p.is_number=$3 AND ($4::text IS NULL OR p.part=$4)
   AND ($5::text IS NULL OR p.section=$5) AND ($6::text IS NULL OR p.edition=$6)
   AND ($7::text IS NULL OR p.designation LIKE $7||'%')`
      : "";
    const body = input.match(/\bis\s*\/\s*(iec|iso)/)?.[1];
    const adopted = body ? "IS/" + body.toUpperCase() + " " : null;
    const values = [limit - slots, Math.max(0, offset - classic.length)];
    const rows = await db.rows<Hit>(
      select + condition + " ORDER BY p.title_en,p.source_id,p.serial LIMIT $1 OFFSET $2",
      number ? [...values, number, part ?? null, section ?? null, year ?? null, adopted] : values,
    );
    const items = [
      ...classic.slice(offset, offset + limit),
      ...rows.map((r) => present(r, lang, number ? "exact" : undefined)),
    ];
    return { items, ambiguous: !!number && items.length > 1 };
  }
  if (
    (input.length > 2 && classic.length && !/battery|बैटरी|electric|usb/.test(input)) ||
    /\btoys?\b|खिलौन|power\s*bank|पावर\s*बैंक/.test(input)
  ) {
    return {
      items: classic.length ? classic : old.find(/power|पावर/.test(input) ? "powerbank" : "toy"),
      ambiguous: false,
    };
  }
  const terms = tokens(input).slice(0, 32);
  if (!terms.length || conflict(terms, input)) return none;
  const vector = await embed(ai, input);
  const overlap = `(SELECT count(*)::int FROM unnest(p.terms) AS t WHERE t=ANY(string_to_array($1,' ')))`;
  const dense = vector
    ? `UNION SELECT * FROM (SELECT ${fields},1-(p.embedding <=> $2::vector) AS sim,${overlap} AS hits
 ${base} ORDER BY p.embedding <=> $2::vector LIMIT 24) sem`
    : "";
  const rows = await db.rows<Hit>(
    `(SELECT ${fields},${vector ? "1-(p.embedding <=> $2::vector)" : "NULL::float"} AS sim,
  ${overlap} AS hits ${base} AND p.terms && string_to_array($1,' ')
  ORDER BY hits DESC,p.serial LIMIT 48) ${dense}`,
    vector ? [terms.join(" "), vector] : [terms.join(" ")],
  );
  if (!rows.length) return none;
  const bySimilarity = [...rows].sort((a, b) => (b.sim ?? 0) - (a.sim ?? 0));
  const byWords = rows
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.serial - b.serial);
  // Explicit qualifiers must survive retrieval even if the matching release was withdrawn.
  const required = constraints(terms);
  if (required.length && !byWords.some((r) => required.every((t) => r.terms.includes(t))))
    return none;
  const eligible = byWords.filter((r) => required.every((t) => r.terms.includes(t)));
  const max = eligible[0]?.hits ?? 0;
  if (!max) {
    // Dense-only suggestions are never turned into assertions.
    const first = bySimilarity[0]!;
    if ((first.sim ?? 0) < 0.85 || (first.sim ?? 0) - (bySimilarity[1]?.sim ?? 0) < 0.023)
      return none;
    return { items: [present(first, lang, "semantic")], ambiguous: true };
  }
  const scored = eligible
    .filter(
      (r) =>
        required.every((t) => r.terms.includes(t)) &&
        r.hits === max &&
        (max >= 2 ||
          terms.some((t) => !weak.has(t) && r.terms.includes(t)) ||
          (r.sim ?? 0) > 0.862),
    )
    .map((r) => {
      const fusion =
        1 / (20 + byWords.indexOf(r)) + (vector ? 1 / (20 + bySimilarity.indexOf(r)) : 0);
      const title = tokens(lang === "hi" ? r.title_hi : r.title_en);
      const exact = terms.filter((t) => title.includes(t)).length;
      // Titles name the product first in alternatives such as "dispenser for bottles".
      const accessory =
        /\b(?:adapter|dispenser|protector|head|tank|gasket|seals|soles|covers|valve)\b/.exec(
          r.title_en.toLowerCase(),
        )?.[0];
      const accessoryPenalty =
        accessory &&
        !terms.includes(accessory) &&
        !(accessory === "seals" && terms.includes("gasket"))
          ? 0.085
          : 0;
      // Extra components and special variants should not displace the base product.
      const specificity = [
        "gasket",
        "tank",
        "seamless",
        "welded",
        "valve",
        "microfine",
        "washable",
        "professional",
        "png",
        "dry",
        "epoxy",
        "performance",
        "cover",
        "industrial",
      ].filter((t) => r.terms.includes(t) && !terms.includes(t)).length;
      const score =
        fusion -
        accessoryPenalty -
        Math.min(0.1, specificity * 0.045) +
        0.5 * (r.sim ?? 0) +
        exact * 0.021 -
        0.001 * title.length;
      return { r, score };
    })
    .sort((a, b) => b.score - a.score || a.r.serial - b.r.serial);
  if (!scored.length) return none;
  const chosen = scored.find(({ r }) =>
    [r.title_en, r.title_hi].some((t) => lookup(t).input === input),
  );
  if (chosen)
    return { items: [present(chosen.r, lang, vector ? "hybrid" : "lexical")], ambiguous: false };
  const principal = scored.filter(
    ({ r }) =>
      !(terms.includes("pipe") && !terms.includes("stove") && r.terms.includes("stove")) &&
      !(
        r.terms.includes("gasket") &&
        !terms.some((t) => ["gasket", "seal", "ring", "rubber"].includes(t))
      ),
  );
  if (!principal.length && terms.includes("pipe")) return none;
  const ranked = principal.length ? principal : scored;
  const items = ranked
    .slice(offset, offset + limit)
    .map(({ r }) => present(r, lang, vector ? "hybrid" : "lexical"));
  const partial = max === 1 && terms.length > 1 && (scored[0]?.r.sim ?? 0) < 0.85;
  return { items, ambiguous: ranked.length > 1 || partial };
}
