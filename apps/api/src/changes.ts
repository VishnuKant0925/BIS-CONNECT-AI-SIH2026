import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Evidence, Lang, OrderChange, OrderChanges } from "@bis/contracts";
import { lookup, normal } from "./catalogue.js";
import { longDate } from "./facts.js";
import { tokens } from "./vocabulary.js";

const common = {
  designation: z.string().regex(/^IS(?:\/(?:IEC|ISO))? \d{2,6}/),
  en: z.string().min(3).max(100),
  hi: z.string().min(2).max(100),
  date: z.iso.date(),
};
const data = z
  .strictObject({
    version: z.number().int().positive(),
    checked: z.iso.date(),
    upcoming: z.array(
      z.strictObject({ ...common, row: z.number().int(), listing: z.string().optional() }),
    ),
    ended: z.array(
      z.strictObject({
        ...common,
        ref: z.string(),
        source: z.enum(["endedOrders", "endedMachinery"]),
      }),
    ),
  })
  .parse(JSON.parse(readFileSync(new URL("../data/changes.json", import.meta.url), "utf8")));
export const changesRelease = { version: data.version, checked: data.checked };
type Sources = Map<string, Evidence>;
// A withdrawn, expired or replaced source hides its entries.
const live = (sources: Sources, id: string) => {
  const source = sources.get(id);
  return source?.version === data.version ? source : undefined;
};
const stems = (text: string) => tokens(text).map((t) => t.replace(/(?<=[a-z]{3})s$/, ""));
type Row = { change: OrderChange; words: Set<string>; names: string[] };
function rows(sources: Sources, lang: Lang): { upcoming: Row[]; ended: Row[] } {
  const present = (
    row: Record<Lang, string> & Omit<OrderChange, "title" | "source">,
    id: string,
  ): Row[] => {
    const source = live(sources, id);
    if (!source) return [];
    const { designation, date, ref, listing } = row;
    return [
      {
        change: { designation, title: row[lang], date, ref, listing, source },
        words: new Set(stems(row.en + " " + row.hi)),
        names: [row.en, row.hi].flatMap((n) => [normal(n), normal(n.replace(/\s*\(.*?\)/g, ""))]),
      },
    ];
  };
  return {
    upcoming: data.upcoming.flatMap((r) => present(r, "upcomingOrders")),
    ended: data.ended.flatMap((r) => present(r, r.source)),
  };
}
export function orderChanges(sources: Sources, lang: Lang): OrderChanges {
  const all = rows(sources, lang);
  return { upcoming: all.upcoming.map((r) => r.change), ended: all.ended.map((r) => r.change) };
}
const general = new Set(
  "force status active valid required order orders qco qcos quality control still now ended rescinded withdrawn cancelled revoked import imports importing upcoming enforcement date when new isi mark आदेश तिथि कब रद्द".split(
    " ",
  ),
);
/** Orders that ended or have not started, for products outside the main index. */
export function findChanges(
  sources: Sources,
  lang: Lang,
  text: string,
  listed: { title: string }[] = [],
) {
  const { ended, upcoming } = rows(sources, lang);
  const { number, part, year, invalid } = lookup(text);
  const words = stems(text).filter((t) => !general.has(t));
  // A listed product that fits every word wins over an order that ended. When the question is
  // the full name of the ended entry, the caller still adds a note about it.
  const fits = listed.some((p) => number || words.every((w) => stems(p.title).includes(w)));
  const named = normal(text);
  const pick = (list: Row[]) =>
    list
      .filter(({ change, words: known, names }) => {
        if (change.listing || invalid) return false;
        if (names.includes(named)) return true;
        if (fits) return false;
        if (!number) return !!words.length && words.every((w) => known.has(w));
        const own = lookup(change.designation);
        return (
          own.number === number && (!part || own.part === part) && (!year || own.year === year)
        );
      })
      .map((r) => r.change);
  const found = { ended: pick(ended), upcoming: pick(upcoming) };
  const total = found.ended.length + found.upcoming.length;
  // A single general word such as "acid" would match many products.
  return total > 0 && total <= 4 ? { ...found, note: fits } : undefined;
}
export function upcomingFor(sources: Sources, lang: Lang, listing: string) {
  return orderChanges(sources, lang).upcoming.find((c) => c.listing === listing);
}
export function changeText(change: OrderChange, kind: "ended" | "upcoming", lang: Lang) {
  const { title, designation, ref } = change;
  const date = longDate(change.date, lang);
  if (kind === "upcoming")
    return lang === "hi"
      ? `BIS ने “${title}” (${designation}) के गुणवत्ता नियंत्रण आदेश की लागू होने की तिथि ${date} दी है। बाद के संशोधन जाँचें।`
      : `BIS lists ${date} as the enforcement date of the quality control order for “${title}” (${designation}). Check for later amendments.`;
  return lang === "hi"
    ? `BIS की सूची में “${title}” (${designation}) का आदेश ${ref}, ${date} से समाप्त दिखाया गया है। निर्णय से पहले देखें कि कोई नया आदेश है या नहीं।`
    : `The BIS list shows that the order for “${title}” (${designation}) was ended by ${ref} of ${date}. Check whether a newer order exists before deciding.`;
}
