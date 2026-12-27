import type { Evidence, Lang, Plan, PlanStep } from "@bis/contracts";
import type { Sql } from "./db.js";
import { followup } from "./search.js";

type Phase = PlanStep["phase"];
// Order only. Every sentence shown to a user comes from a published, in-date service guide.
const routes: Record<Plan["route"], [string, Phase][]> = {
  schemeI: [
    ["manual", "prepare"],
    ["prepare", "prepare"],
    ["products", "prepare"],
    ["sites", "prepare"],
    ["accepted-lab", "prepare"],
    ["report-age", "prepare"],
    ["portal", "apply"],
    ["inspection", "apply"],
    ["duration", "after"],
    ["surveillance", "after"],
    ["varieties", "after"],
    ["renew", "after"],
  ],
  fmcs: [
    ["manual", "prepare"],
    ["prepare", "prepare"],
    ["air", "prepare"],
    ["foreign", "apply"],
  ],
  schemeIV: [
    ["coc-labs", "prepare"],
    ["coc-reports", "prepare"],
    ["coc-fees", "prepare"],
    ["coc-apply", "apply"],
    ["coc", "apply"],
  ],
  schemeX: [
    ["x-separate", "prepare"],
    ["x-sites", "prepare"],
    ["x-labs", "prepare"],
    ["x-file", "prepare"],
    ["x-complete", "apply"],
    ["x-apply", "apply"],
    ["x-mark", "after"],
    ["x-validity", "after"],
  ],
  schemeII: [
    ["crs-test", "prepare"],
    ["crs-sample", "prepare"],
    ["crs-report", "apply"],
    ["crs-search", "after"],
  ],
};

export async function certificationPlan(
  db: Sql,
  language: Lang,
  listing: string,
  version: number,
  origin: "india" | "abroad",
): Promise<Plan | undefined> {
  const item = (await followup(db, language, listing, version)).items[0];
  if (!item?.scheme) return;
  const abroad = origin === "abroad";
  const route =
    item.scheme === "I" ? (abroad ? "fmcs" : "schemeI") : (`scheme${item.scheme}` as const);
  const extra: [string, Phase][] = !abroad
    ? []
    : route === "schemeX"
      ? [["x-foreign", "prepare"]]
      : route === "schemeIV"
        ? [["coc-foreign", "prepare"]]
        : [];
  const order = [...extra, ...routes[route]];
  const guides = await db.rows<Evidence & { slug: string; heading: string; body: string }>(
    `SELECT s.id,s.version,s.title,s.url,s.checked::text,g.locator,g.slug,
 CASE WHEN $1='hi' THEN g.title_hi ELSE g.title_en END AS heading,
 CASE WHEN $1='hi' THEN g.body_hi ELSE g.body_en END AS body
 FROM service_guides g JOIN active_evidence s ON (s.id,s.version)=(g.source_id,g.version)
 WHERE g.slug IN (SELECT jsonb_array_elements_text($2::jsonb))`,
    [language, JSON.stringify(order.map(([slug]) => slug))],
  );
  const steps = order.flatMap(([slug, phase]): PlanStep[] => {
    const g = guides.find((row) => row.slug === slug);
    if (!g) return [];
    const { id, version, title, url, locator, checked } = g;
    return [
      {
        id: slug,
        phase,
        heading: g.heading,
        text: g.body,
        source: { id, version, title, url, locator, checked },
      },
    ];
  });
  return {
    item,
    route,
    // The reviewed CRS guides do not address an overseas applicant.
    covered: !(route === "schemeII" && abroad),
    unavailable: order.length - steps.length,
    steps,
  };
}
