import type { AdminSource, Lang, Standard } from "@bis/contracts";
import type { Sql } from "./db.js";
export const current = `SELECT s.id,s.title,s.version,s.state,v.url,v.locator,v.checked::text,
 EXISTS(SELECT 1 FROM source_versions n WHERE n.source_id=s.id AND n.version>s.version) AS staged
 FROM sources s JOIN source_versions v ON s.id=v.source_id AND s.version=v.version`;
export function normal(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g, (n) => String((n.charCodeAt(0) - 2406) % 128))
    .replace(/[‐–—]/g, "-")
    .replace(/[\u200b-\u200d]/g, "")
    .trim()
    .toLowerCase();
}
const units =
  /^\d+\s*(?:[kmg]?[vw]\b|volts?\b|watts?\b|amps?\b|[kmgt]b\b|mm\b|ml\b|kg\b|lit(?:re|er)s?\b|वोल्ट|वाट|वॉट|एम्पियर|जीबी|मिमी|लीटर|किलो)/;
/** A leading measurement such as "1100 volts" is part of a product description. */
export const measured = (input: string) => units.test(input);
export function lookup(text: string) {
  const input = normal(text).replace(
    /(?:आई\s*एस|আই\s*এস|ஐ\s*எஸ்|આઈ\s*એસ|ఐ\s*ఎస్|ಐ\s*ಎಸ್|ഐ\s*എസ്|ଆଇ\s*ଏସ)(?=\s*[-:]?\s*\d)/g,
    "is ",
  );
  // A few standards have two digits, so those need an edition, a part or nothing after them.
  const exact =
    input.match(/\bis(?:\s*\/\s*(?:iec|iso))?\s*[-:]?\s*(\d{3,6}|\d{2}(?=\s*(?::\s*\d|\(|$)))\b/) ??
    (measured(input) ? null : input.match(/^(\d{3,6})\b/));
  const suffix = exact ? input.slice((exact.index ?? 0) + exact[0].length) : input;
  const part =
    suffix.match(/(?:part|(?<!अनु)भाग)\s*[-:]?\s*(\d+)/) ?? suffix.match(/^\s*[-/]\s*(\d{1,3})\b/);
  const section =
    suffix.match(/(?:section|sec\.?|अनुभाग)\s*[-:]?\s*(\d+)/) ??
    suffix.match(/^\s*[-/]\s*\d{1,3}[-/](\d{1,3})\b/);
  const year = suffix.match(/\b(?:19|20)\d{2}\b/);
  const invalid =
    !!exact &&
    (/(?:section|sec\.?|अनुभाग|part|(?<!अनु)भाग)\s*[-:]?\s*$/i.test(suffix) ||
      /:\s*(?!\s*part)(?:[a-z]|(?:[0-9]{4}\b)(?<!19\d{2}|20\d{2}))/i.test(suffix) ||
      (suffix.match(/\b(?:19|20)\d{2}\b/g)?.length ?? 0) > 1 ||
      (suffix.match(/\bpart\b|(?<!अनु)भाग/g)?.length ?? 0) > 1 ||
      /\bis(?:\s*\/\s*(?:iec|iso))?\s*\d{3,}|(?:\band\b|और|&)\s*\d{3,}/.test(suffix) ||
      /(?:part|(?<!अनु)भाग)\s*[-:]?\s*(?![\s:0-9-])/.test(suffix) ||
      /:\s*(?:\d{1,3}|\d{5,})\b/.test(
        suffix.replace(/(?:part|sec(?:tion)?|(?<!अनु)भाग|अनुभाग)\s*:\s*\d+/g, ""),
      ) ||
      /(?:part|(?<!अनु)भाग)\s*\d+\s*[-/]\s*\d{1,3}\b/.test(suffix));
  return {
    number: exact?.[1],
    part: part?.[1],
    section: section?.[1],
    year: year?.[0],
    input,
    invalid,
  };
}
export async function records(s: Sql, l: Lang) {
  const refs = await s.rows<AdminSource>(
    "SELECT id,title,version,url,locator,checked::text FROM active_evidence ORDER BY id",
  );
  const byId = new Map(
    refs.map(({ id, title, version, url, locator, checked }) => [
      id,
      { id, title, version, url, locator, checked },
    ]),
  );
  const raw = await s.rows<{
    id: string;
    designation: string;
    title_en: string;
    title_hi: string;
    aliases: string;
    source_id: string;
  }>(
    "SELECT * FROM standards WHERE id IN ('toy19','toy25','power','electric','legacy') ORDER BY designation DESC",
  );
  const all = raw.flatMap((r) => {
    const source = byId.get(r.source_id);
    return source
      ? [
          {
            id: r.id,
            designation: r.designation,
            title: l === "hi" ? r.title_hi : r.title_en,
            source,
            aliases: r.aliases + " " + r.title_en + " " + r.title_hi,
          },
        ]
      : [];
  });
  function find(text: string, ids?: string[]): Standard[] {
    const { number, part, section, year, input, invalid } = lookup(text);
    if (invalid || section) return [];
    return all
      .filter((a) => {
        if (ids) return ids.includes(a.id);
        const d = normal(a.designation);
        if (number)
          return (
            !/(?:section|sec\.|अनुभाग)\s*\d+/.test(input) &&
            d.match(/\d+/)?.[0] === number &&
            (!part || d.includes("part " + part + ")")) &&
            (!year || d.endsWith(":" + year)) &&
            (!/\/\s*iec/.test(input) || d.includes("/iec")) &&
            !/\/\s*iso/.test(input)
          );
        return !input || normal(a.aliases + " " + d).includes(input);
      })
      .map((a) => ({ id: a.id, title: a.title, designation: a.designation, source: a.source }));
  }
  return { byId, find };
}
