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
export const facts = z.strictObject({
  listing: z
    .strictObject({
      id: z.string().regex(/^I{1,2}[1-9][0-9]{0,5}$/),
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
  scheme?: "I" | "II";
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
