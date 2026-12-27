import { readFileSync } from "node:fs";
import {
  listingKey,
  type Evidence,
  type Lang,
  type OrderNotice,
  type Standard,
} from "@bis/contracts";
import type { Sql } from "./db.js";
import { findLabs } from "./scope.js";

export const categories = JSON.parse(
  readFileSync(new URL("../data/categories.json", import.meta.url), "utf8"),
) as Record<string, { en: string; hi: string }>;
export type ProductFacts = { category: string | null; notice: OrderNotice | null };

export async function productFacts(s: Sql, item: Standard): Promise<ProductFacts | undefined> {
  const { source, row } = listingKey(item.id);
  const [found] = await s.rows<ProductFacts>(
    "SELECT category,notice FROM product_index WHERE source_id=$1 AND serial=$2 AND version=$3",
    [source, row, item.source.version],
  );
  return found;
}
export function longDate(date: string, lang: Lang) {
  return new Date(date + "T00:00:00Z").toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
    numberingSystem: "latn",
  });
}
/** What the listing and LIMS show about a standard. It never describes the wording of a clause. */
export function aboutText(
  item: Standard,
  facts: ProductFacts | undefined,
  lims: Evidence | undefined,
  lang: Lang,
) {
  const hi = lang === "hi";
  const group = facts?.category ? categories[facts.category]?.[lang] : undefined;
  const labs = findLabs(lims, item.designation, { limit: 0 });
  const tests = labs.tests.slice(0, 5);
  const year = item.designation.match(/:(\d{4})$/)?.[1];
  const newer = year ? labs.editions.find((e) => e > year) : undefined;
  const text = [
    hi
      ? `${item.designation} “${item.title}” के लिए सूचीबद्ध संदर्भ है।` +
        (group ? ` इसका समूह “${group}” है।` : "")
      : `${item.designation} is the listed reference for “${item.title}”` +
        (group ? `, in the group “${group}”.` : "."),
    tests.length &&
      (hi
        ? `BIS LIMS में प्रयोगशालाएँ इसके लिए ये परीक्षण दिखाती हैं: ${tests.join(", ")}।`
        : `Laboratories in BIS LIMS show tests for it such as: ${tests.join(", ")}.`),
    newer &&
      (hi
        ? `LIMS में ${newer} का संस्करण भी है, इसलिए लागू संस्करण जाँचें।`
        : `LIMS also shows a ${newer} edition, so check which edition applies.`),
    hi
      ? "पूरा दायरा और अपेक्षाएँ मानक में ही पढ़ें।"
      : "Read the full scope and requirements in the standard itself.",
  ]
    .filter(Boolean)
    .join(" ");
  return { text, lab: !!(tests.length || newer) };
}
export function noticeText(notice: OrderNotice, lang: Lang) {
  const hi = lang === "hi";
  const cite = ({ ref, date }: OrderNotice["first"]) =>
    ref + (date ? (hi ? ", " : " of ") + longDate(date, lang) : "");
  const { title, first, latest, more, flags } = notice;
  const has = (f: OrderNotice["flags"][number]) => flags.includes(f);
  return [
    hi
      ? `BIS की सूची इस प्रविष्टि को ${title ? `“${title}” (${cite(first)})` : cite(first)} से जोड़ती है।`
      : `The BIS list links this entry to ${title ? `“${title}” (${cite(first)})` : cite(first)}.`,
    more > 0 &&
      (hi
        ? `वहाँ ${more} और सूचनाएँ हैं` + (latest ? `। सबसे नई ${cite(latest)} है।` : "।")
        : `It shows ${more} more ${more === 1 ? "notice" : "notices"}` +
          (latest ? `, the latest being ${cite(latest)}.` : ".")),
    has("rescinded") &&
      (hi ? "एक पुराना आदेश रद्द बताया गया है।" : "An earlier order there is marked as rescinded."),
    has("superseded") &&
      (hi
        ? "एक पुराना आदेश नए आदेश से बदला गया है।"
        : "An earlier order there is marked as superseded."),
    has("extended") &&
      (hi ? "तिथि बढ़ाने की सूचना भी है।" : "An extension or deferment of dates is also listed."),
    has("exempted") && (hi ? "छूट के आदेश भी सूचीबद्ध हैं।" : "Exemption orders are also listed."),
    hi ? "निर्णय से पहले वर्तमान आदेश पढ़ें।" : "Read the current orders before deciding.",
  ]
    .filter(Boolean)
    .join(" ");
}
