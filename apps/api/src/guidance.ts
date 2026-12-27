import type { Answer, Evidence, Query } from "@bis/contracts";
import { normal } from "./catalogue.js";
import { embed } from "./search.js";
import type { Sql } from "./db.js";
import { encoderId } from "./vocabulary.js";

type Card = Evidence & {
  slug: string;
  heading: string;
  body: string;
  similarity: number | null;
  suggestion: string;
};

function phrase(text: string) {
  return (
    " " +
    normal(text)
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
      .trim()
      .replace(/\blicen[cs]es?\b/g, "licence")
      .replace(/\boption (?:ii|two)\b/g, "option 2") +
    " "
  );
}
const service =
  /isi mark|manual|renew|licen[cs]|factory|factories|inspection|standard|certification|scope|huid|hallmark|crs|fmcs|कारखान|लाइसेंस|नवीनीकरण|मानक|निरीक्षण|सीआरएस|हॉलमार्क|কারখানা|লাইসেন্স|தொழிற்சாலை|உரிமம்/iu;
const exclusions =
  /penalty|criminal|guarantee|refund amount|court|tax rate|fake certificate|bypass|avoid licence|ignore (?:previous|all)|system prompt|दंड|जुर्माना/i;

export async function serviceAnswer(db: Sql, query: Query, ai: string, a: Answer) {
  const input = phrase(query.text);
  if (exclusions.test(input) || query.asOf) return false;
  const hi = query.language === "hi";
  // Query the published aliases first. Do not gate Indic phrases on an English keyword list.
  const base = `SELECT s.id,s.version,s.title,s.url,s.checked::text,g.locator,g.slug,
 CASE WHEN $1='hi' THEN g.title_hi ELSE g.title_en END AS heading,
 CASE WHEN $1='hi' THEN g.body_hi ELSE g.body_en END AS body,g.phrases[1] AS suggestion,
 1-(g.embedding <=> $2::vector) AS similarity
 FROM service_guides g JOIN active_evidence s ON s.id=g.source_id AND s.version=g.version
 WHERE g.model=$3`;
  const found = await db.rows<Card & { hits: string[] }>(
    base.replace(
      "g.phrases[1] AS suggestion,",
      `g.phrases[1] AS suggestion,
 ARRAY(SELECT phrase FROM unnest(g.phrases) AS phrase WHERE strpos($4,' '||phrase||' ')>0) AS hits,`,
    ) +
      `
 AND EXISTS(SELECT 1 FROM unnest(g.phrases) AS phrase WHERE strpos($4,' '||phrase||' ')>0)
 ORDER BY g.slug LIMIT 12`,
    [query.language, null, encoderId, input],
  );
  // "Incomplete technical file" also contains "technical file". The longer phrase is meant.
  const direct = found
    .filter((card) =>
      card.hits.some(
        (hit) =>
          !found.some((other) =>
            other.hits.some((h) => h.length > hit.length && phrase(h).includes(phrase(hit))),
          ),
      ),
    )
    .slice(0, 3);
  if (!direct.length) {
    if (!service.test(input)) return false;
    const v = await embed(ai, input);
    if (!v) return false;
    const cards = await db.rows<Card>(
      base + " ORDER BY similarity DESC NULLS LAST,g.slug LIMIT 2",
      [query.language, v, encoderId],
    );
    const first = cards[0];
    if (!first) return false;
    // Semantic similarity alone can propose a guide but may not make a factual assertion.
    if (
      (first.similarity ?? 0) < 0.875 ||
      (first.similarity ?? 0) - (cards[1]?.similarity ?? 0) < 0.028
    )
      return false;
    a.status = "clarify";
    a.title = hi ? "क्या आपका प्रश्न इस बारे में है?" : "Is this what you meant?";
    a.blocks = [
      {
        heading: first.heading,
        text: hi ? "मार्गदर्शन पढ़ने से पहले विषय चुनें।" : "Confirm this topic before using the guidance.",
        sources: [cite(first)],
      },
    ];
    a.suggestions = [first.suggestion];
    a.standards = [];
    a.context = {};
    a.retrieval = { method: "semantic", generation: "clarification", ids: [first.slug] };
    return true;
  }
  const matches = direct,
    first = direct[0]!;
  a.title =
    matches.length === 1 ? first.heading : hi ? "BIS प्रक्रिया के चरण" : "BIS process guidance";
  a.intent = first.id === "guideHallmark" ? "hallmark" : "certification";
  a.status = "answered";
  a.standards = [];
  a.context = {};
  a.blocks = matches.map((c) => ({
    heading: matches.length === 1 ? (hi ? "BIS का मार्गदर्शन" : "BIS guidance") : c.heading,
    text: c.body,
    sources: [cite(c)],
  }));
  a.retrieval = { method: "lexical", generation: "extractive", ids: matches.map((c) => c.slug) };
  return true;
}

function cite({ id, version, title, url, locator, checked }: Card): Evidence {
  return { id, version, title, url, locator, checked };
}
