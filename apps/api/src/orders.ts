import type { Block, Evidence, Query, Standard } from "@bis/contracts";

// These are dated findings about specific instruments, never live legal verdicts.
// Bind facts to the designation, release and reviewed versions of every document.
const history = [
  {
    item: "I260",
    designation: "IS 2347:2017",
    effective: "2021-02-01",
    dependencies: ["cookerOrder", "cookerChange"],
    en: "The 2020 domestic pressure cooker order specifies Scheme I. The June amendment moved its commencement from 1 August 2020 to 1 February 2021.",
    hi: "घरेलू प्रेशर कुकर के 2020 के आदेश में योजना I दी गई है। जून के संशोधन ने आरंभ की तिथि 1 अगस्त 2020 से बदलकर 1 फ़रवरी 2021 की।",
  },
  {
    item: "I327",
    designation: "IS 4151:2015",
    effective: "2021-06-01",
    dependencies: ["riderOrder"],
    en: "The 2020 order for two-wheeler rider helmets specifies Scheme I and gives 1 June 2021 as its commencement date.",
    hi: "दोपहिया वाहन सवारों के हेलमेट के लिए 2020 के आदेश में योजना I और आरंभ की तिथि 1 जून 2021 दी गई है।",
  },
];
export function orderEvidence(
  item: Standard,
  sources: Map<string, Evidence>,
  query: Query,
): Block | undefined {
  const row = history.find((r) => r.item === item.id && r.designation === item.designation);
  if (!row || ![1, 2, 3].includes(item.source.version)) return;
  const citations = row.dependencies
    .map((id) => sources.get(id))
    .filter((s): s is Evidence => s?.version === 1);
  if (citations.length !== row.dependencies.length) return;
  const hi = query.language === "hi";
  let text = hi ? row.hi : row.en;
  if (query.asOf && query.asOf < row.effective)
    text += hi
      ? " चुनी गई तारीख इस आरंभ तिथि से पहले की है।"
      : " The selected date precedes that commencement.";
  if (/export|निर्यात/i.test(query.text))
    text += hi
      ? " मूल आदेश में निर्यात के लिए बने सामान का अपवाद है। आज की पात्रता और सभी शर्तें BIS से जाँचें।"
      : " The original order excludes goods intended for export. Verify current conditions and eligibility with BIS.";
  return { heading: hi ? "आदेश का इतिहास" : "Order history", text, sources: citations };
}
