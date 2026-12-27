import { z } from "zod";

export const lang = z.enum(["en", "hi"]);
export type Lang = z.infer<typeof lang>;
export const intents = z.enum([
  "standard",
  "product",
  "certification",
  "lab",
  "hallmark",
  "consumer",
  "learning",
  "unknown",
]);
export type Intent = z.infer<typeof intents>;
export const schemes = z.enum(["I", "II", "IV", "X"]);
export type Scheme = z.infer<typeof schemes>;
export const listingId = z.string().regex(/^(?:IV|X|I{1,2})[1-9][0-9]{0,5}$/);
/** Split an identifier such as "IV2" into its source and row. */
export function listingKey(id: string) {
  const [, scheme = "I", row = "0"] = id.match(/^(IV|X|I{1,2})(\d+)$/) ?? [];
  return { scheme: scheme as Scheme, source: "products" + scheme, row: Number(row) };
}
export const facts = z.strictObject({
  listing: z
    .strictObject({
      id: listingId,
      version: z.number().int().positive().max(2147483647),
    })
    .optional(),
  product: z.enum(["toy", "power", "gold"]).optional(),
  electric: z.boolean().optional(),
  edition: z.enum(["2019", "2025"]).optional(),
  mark: z.enum(["huid", "licence", "registration", "complaint"]).optional(),
});
export type Facts = z.infer<typeof facts>;
export const query = z.strictObject({
  text: z.string().trim().min(1).max(650),
  language: lang.default("en"),
  context: facts.default({}),
  asOf: z.iso.date().optional(),
});
export type Query = z.infer<typeof query>;
export type Evidence = {
  id: string;
  title: string;
  url: string;
  locator: string;
  checked: string;
  version: number;
};
export type Standard = {
  id: string;
  designation: string;
  title: string;
  source: Evidence;
  match?: "exact" | "hybrid" | "lexical" | "semantic";
  scheme?: Scheme;
};
export type SavedCase = {
  id: string;
  listing: string;
  version: number;
  variant: string;
  item?: Standard;
};
export type PrivateDesk = { account: string; cases: SavedCase[] };
export type Block = { heading: string; text: string; sources: Evidence[] };
export type Answer = {
  id: string;
  status: "answered" | "clarify" | "limited";
  language: Lang;
  intent: Intent;
  title: string;
  blocks: Block[];
  suggestions: string[];
  standards: Standard[];
  context: Facts;
  retrieval?: {
    method: NonNullable<Standard["match"]>;
    generation: "qwen" | "extractive" | "clarification";
    ids: string[];
  };
  route: "rules" | "classifier" | "lexical";
};
export const report = z.strictObject({
  interactionId: z.uuid(),
  reason: z.enum(["incorrect", "outdated", "unclear", "broken_link"]),
});
export const decision = z.strictObject({
  action: z.enum(["stage", "publish", "withdraw"]),
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().min(5).max(240),
  draft: z
    .strictObject({
      url: z.url().max(500),
      locator: z.string().trim().min(2).max(150),
      checked: z.iso.date(),
      rights: z.literal("link_only"),
    })
    .optional(),
});
export type Decision = z.infer<typeof decision>;
export type AdminSource = Evidence & {
  reviewBy: string;
  daysLeft: number;
  affectedCases: number;
  state: "published" | "staged" | "withdrawn";
  staged: boolean;
};
export type Issue = {
  id: string;
  reason: string;
  resolved: boolean;
  intent: Intent;
  sourceIds: string[];
};
export type Review = { sources: AdminSource[]; issues: Issue[] };
export type LabLead = {
  name: string;
  location: string;
  code: string;
  edition: string;
  until: string;
  tests: string[];
  source: Evidence;
};
export type Lab = {
  name: string;
  city: string;
  edition: string;
  tests: string[];
  coverage: "full" | "partial";
  missing: string[];
};
export type OrderNotice = {
  title: string | null;
  first: { ref: string; date: string | null };
  latest: { ref: string; date: string | null } | null;
  more: number;
  flags: ("superseded" | "rescinded" | "extended" | "exempted")[];
};
export type Category = { id: string; name: string; count: number };
export type LabSite = {
  name: string;
  code: string | null;
  town: string | null;
  state: string | null;
  kind: "recognised" | "bis" | "government";
  /** The designation and edition exactly as LIMS lists it. */
  listed: string;
  edition: string | null;
  tests: number;
  exclusions: number;
  charge: number | null;
  until: string | null;
};
export type LabSearch = {
  designation: string;
  source?: Evidence;
  /** False when this standard is outside the collected data. */
  collected: boolean;
  total: number;
  editions: string[];
  states: string[];
  tests: string[];
  sites: LabSite[];
};
export type OrderChange = {
  designation: string;
  title: string;
  date: string;
  ref?: string;
  listing?: string;
  source: Evidence;
};
export type OrderChanges = { upcoming: OrderChange[]; ended: OrderChange[] };
export type RelatedItem = Standard & { relation: "same_standard" | "similar_product" };
export type PlanStep = {
  id: string;
  phase: "prepare" | "apply" | "after";
  heading: string;
  text: string;
  source: Evidence;
};
export type Plan = {
  item: Standard;
  route: "schemeI" | "schemeII" | "schemeIV" | "schemeX" | "fmcs";
  /** False when the collection has no reviewed guide for this combination. */
  covered: boolean;
  /** Guides that belong to the route but are withdrawn, staged or expired. */
  unavailable: number;
  steps: PlanStep[];
};
export type Insight = {
  intent: Intent;
  total: number;
  limited: number;
  clarify: number;
  reported: number;
};
