import type { Lab } from "@bis/contracts";

// Fictional rows are intentionally isolated from the evidence catalogue.
const sites = [
  { name: "Example North", city: "Jodhpur", edition: "2025", tests: ["A"] },
  { name: "Example West", city: "Jaipur", edition: "2025", tests: ["A", "B"] },
  { name: "Example East", city: "Jodhpur", edition: "2019", tests: ["A", "B"] },
];
export function matchLabs(edition: string, tests: string[], city: string): Lab[] {
  return sites
    .filter((s) => s.edition === edition && tests.some((t) => s.tests.includes(t)))
    .map((s): Lab => {
      const missing = tests.filter((t) => !s.tests.includes(t));
      return { ...s, coverage: missing.length ? "partial" : "full", missing };
    })
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length || Number(b.city === city) - Number(a.city === city),
    );
}
