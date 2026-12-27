import { intents, type Intent } from "@bis/contracts";
import { lookup, normal } from "./catalogue.js";
import { z } from "zod";

export type Route = { intent: Intent; route: "rules" | "classifier" | "lexical" };
const model = z.object({ intent: intents, confidence: z.number().min(0).max(1) });
export async function routeQuestion(text: string, ai: string): Promise<Route> {
  const q = normal(text);
  const rules: [Intent, RegExp][] = [
    [
      "lab",
      /\blabs?\b|laborator|testing facilit|testing cent|where.*tested|test kahan|प्रयोगशाला|लैब|जाँच केंद्र|जांच केंद्र/,
    ],
    [
      "consumer",
      /complain|grievance|misuse|शिकायत|शिक़ायत|shikayat|cm\s*\/\s*l|r[- ]?number|आर नंबर|verify licence|लाइसेंस जाँच/,
    ],
    [
      "hallmark",
      /hallmark|huid|jewell|\bring\b(?! (?:type|slugging|spanner|frame))|gold|सोना|सोने(?! के लिए (?:पलंग|गद्द))|हॉलमार्क|अंगूठी|anguthi/,
    ],
    ["learning", /training|standards? clubs?|प्रशिक्षण|क्लब/],
    [
      "certification",
      /certif|register|registration|licen[cs]|mandatory|compulsory|qco|effective date|what about export|order take effect|अनिवार्य|प्रमाण|पंजीकरण|लाइसेंस|apply|exempt|research|आवेदन/,
    ],
    [
      "product",
      /power\s*bank|पावर\s*बैंक|\btoys?\b|खिलौन|khilona|wooden train|electric|batter(?:y|ies)|hand.pushed|rolls by hand|\blamp\b|\blights?\b|बिजली|बैटरी|हाथ से/,
    ],
  ];
  for (const [intent, pattern] of rules) if (pattern.test(q)) return { intent, route: "rules" };
  if (lookup(q).number || /standard|मानक/.test(q)) return { intent: "standard", route: "rules" };
  // Only a bounded, scrubbed string travels to the private classifier.
  const safe = q.replace(/\S+@\S+|\S*(?:\d|https?:)\S*/gi, " ").slice(0, 400);
  try {
    const res = await fetch(ai + "/v1/intent", {
      method: "POST",
      signal: AbortSignal.timeout(1200),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: safe }),
    });
    if (res.ok) {
      const prediction = model.parse(await res.json());
      return { ...prediction, route: "classifier" };
    }
  } catch {
    /* Deliberately degrade to local navigation. */
  }
  return { intent: "unknown", route: "lexical" };
}
