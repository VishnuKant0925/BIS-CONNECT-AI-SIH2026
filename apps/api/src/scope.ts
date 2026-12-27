import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Evidence, Lang, LabSearch, LabSite } from "@bis/contracts";
import { lookup, normal } from "./catalogue.js";

// Collected from the public LIMS search by services/ai/labs.py. It holds no contact people,
// phone numbers or email addresses. Rows are [lab, listed as, tests, exclusions, charge, valid to].
const file = z.strictObject({
  version: z.number().int().positive(),
  checked: z.iso.date(),
  labs: z.array(
    z.strictObject({
      name: z.string().min(2).max(200),
      code: z.string().nullable(),
      town: z.string().max(80).nullable(),
      state: z.string().max(60).nullable(),
      kind: z.enum(["recognised", "bis", "government"]),
    }),
  ),
  scope: z.record(
    z.string().regex(/^\d{2,6}\/\d*\/\d*$/),
    z.strictObject({
      tests: z.array(z.string().max(60)).max(16),
      rows: z.array(
        z.tuple([
          z.number().int().min(0),
          z.string().max(120),
          z.number().int().min(0),
          z.number().int().min(0),
          z.number().int().min(0).nullable(),
          z.iso.date().nullable(),
        ]),
      ),
    }),
  ),
});
export const labData = file.parse(
  JSON.parse(readFileSync(new URL("../data/labs.json", import.meta.url), "utf8")),
);
const byNumber = new Map<string, string[]>();
for (const key of Object.keys(labData.scope)) {
  const number = key.split("/")[0]!;
  byNumber.set(number, [...(byNumber.get(number) ?? []), key]);
}
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);

function parts(listed: string) {
  // LIMS prints the edition in brackets at the end, for example "IS 432 (Part 1) (2026)".
  const { part, section } = lookup(listed.replace(/\(\s*(?:19|20)\d{2}(?:\.0)?\s*\)\s*$/, ""));
  return { part, section, edition: listed.match(/\(\s*((?:19|20)\d{2})(?:\.0)?\s*\)\s*$/)?.[1] };
}
/** Find entries for an IS number. The caller must hold a published, in-date LIMS source. */
function entries(text: string) {
  const { number, part, section, year, invalid } = lookup(text);
  const none = { collected: false, tests: [] as string[], sites: [] as LabSite[], year };
  if (!number || invalid) return none;
  const wanted = [number, part ?? "", section ?? ""].join("/");
  const all = byNumber.get(number) ?? [];
  // A wider search, such as every part of IS 302, already contains the narrower one.
  const exact = [wanted, [number, part ?? "", ""].join("/"), number + "//"].filter((k) =>
    all.includes(k),
  );
  const keys = exact.length
    ? exact.slice(0, 1)
    : all.filter((k) => k.startsWith(wanted.replace(/\/+$/, "/")));
  const sites = new Map<string, LabSite>();
  for (const key of keys)
    for (const [index, listed, tests, exclusions, charge, until] of labData.scope[key]!.rows) {
      const found = parts(listed);
      if ((part && found.part !== part) || (section && found.section !== section)) continue;
      if (until && until < today()) continue;
      const lab = labData.labs[index]!;
      const id = index + "|" + listed;
      if ((sites.get(id)?.tests ?? -1) < tests)
        sites.set(id, {
          ...lab,
          listed,
          edition: found.edition ?? null,
          tests,
          exclusions,
          charge,
          until,
        });
    }
  const tests = [...new Set(keys.flatMap((k) => labData.scope[k]!.tests))].slice(0, 12);
  return { collected: keys.length > 0, tests, sites: [...sites.values()], year };
}
export type LabFilter = { state?: string; edition?: string; offset?: number; limit?: number };
export function findLabs(
  source: Evidence | undefined,
  designation: string,
  { state, edition, offset = 0, limit = 10 }: LabFilter = {},
): LabSearch {
  const empty = { designation, total: 0, editions: [], states: [], tests: [], sites: [] };
  if (!source || source.version !== labData.version) return { ...empty, collected: false };
  const { collected, tests, sites, year } = entries(designation);
  const editions = [...new Set(sites.flatMap((s) => s.edition ?? []))].sort().reverse();
  const states = [...new Set(sites.flatMap((s) => s.state ?? []))].sort();
  const matches = sites
    .filter((s) => (!state || s.state === state) && (!edition || s.edition === edition))
    .sort(
      (a, b) =>
        // The requested edition first, then fewer exclusions and a wider set of tests.
        Number(b.edition === year) - Number(a.edition === year) ||
        Number(a.exclusions > 0) - Number(b.exclusions > 0) ||
        b.tests - a.tests ||
        a.name.localeCompare(b.name) ||
        a.listed.localeCompare(b.listed),
    );
  return {
    designation,
    source,
    collected,
    total: matches.length,
    editions,
    states,
    tests,
    sites: matches.slice(offset, offset + limit),
  };
}
const states: Record<string, string> = {
  Delhi: "दिल्ली",
  Maharashtra: "महाराष्ट्र",
  Gujarat: "गुजरात",
  Rajasthan: "राजस्थान",
  Karnataka: "कर्नाटक",
  "Tamil Nadu": "तमिलनाडु",
  Telangana: "तेलंगाना",
  Haryana: "हरियाणा",
  Punjab: "पंजाब",
  Kerala: "केरल",
  "Uttar Pradesh": "उत्तर प्रदेश",
  "Madhya Pradesh": "मध्य प्रदेश",
  "Andhra Pradesh": "आंध्र प्रदेश",
  "Himachal Pradesh": "हिमाचल प्रदेश",
  "West Bengal": "पश्चिम बंगाल",
  Bihar: "बिहार",
  Jharkhand: "झारखंड",
  Odisha: "ओडिशा",
  Assam: "असम",
  Chhattisgarh: "छत्तीसगढ़",
  Uttarakhand: "उत्तराखंड",
  Goa: "गोवा",
  Chandigarh: "चंडीगढ़",
  Puducherry: "पुडुचेरी",
  "Jammu & Kashmir": "जम्मू और कश्मीर",
};
// Large cities, so a question can name a place in everyday words.
const cities: Record<string, string> = {
  Maharashtra: "mumbai pune nagpur thane मुंबई पुणे नागपुर ठाणे",
  Karnataka: "bangalore bengaluru बेंगलुरु बैंगलोर",
  "Tamil Nadu": "chennai coimbatore चेन्नई",
  Telangana: "hyderabad हैदराबाद",
  "West Bengal": "kolkata कोलकाता",
  Rajasthan: "jaipur जयपुर",
  Gujarat: "ahmedabad vadodara surat rajkot अहमदाबाद वडोदरा सूरत",
  Haryana: "gurgaon gurugram faridabad sonipat गुरुग्राम फरीदाबाद",
  "Uttar Pradesh": "noida ghaziabad lucknow kanpur नोएडा गाजियाबाद लखनऊ कानपुर",
  Punjab: "ludhiana mohali लुधियाना",
  Kerala: "kochi कोच्चि",
  "Madhya Pradesh": "indore bhopal इंदौर भोपाल",
};
export const stateName = (state: string, lang: Lang) =>
  lang === "hi" ? (states[state] ?? state) : state;
const places = new Map<string, string>([
  ...Object.entries(states).map(([en, hi]) => [normal(hi), en] as const),
  ...Object.entries(cities).flatMap(([en, names]) =>
    names.split(" ").map((n) => [normal(n), en] as const),
  ),
]);
for (const { state } of labData.labs) if (state) places.set(normal(state), state);
/** Read a state or a large city from a question, and return the text without it. */
export function locate(text: string) {
  let rest = normal(text);
  let state: string | undefined;
  for (const [name, value] of [...places].sort((a, b) => b[0].length - a[0].length)) {
    const at = (" " + rest + " ").search(
      new RegExp("(?<![\\p{L}\\p{M}])" + name + "(?![\\p{L}\\p{M}])", "u"),
    );
    if (at < 0) continue;
    state = value;
    rest = rest.replace(name, " ");
    break;
  }
  return { state, rest };
}
