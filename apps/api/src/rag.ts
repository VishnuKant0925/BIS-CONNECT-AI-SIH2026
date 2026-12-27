import type { Answer, Evidence, Query, Standard } from "@bis/contracts";
import type { Selection } from "./search.js";
import type { Sql } from "./db.js";
import { changeText, upcomingFor } from "./changes.js";
import { aboutText, noticeText, productFacts } from "./facts.js";
import { orderEvidence } from "./orders.js";
import { scrub } from "./vocabulary.js";
import { z } from "zod";

export function productClaims(top: Standard, language: Answer["language"]) {
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);
  const d = top.designation,
    t = top.title,
    scheme = top.scheme;
  return [
    tr(
      `The Scheme ${scheme} entry for “${t}” points to ${d}.`,
      `योजना ${scheme} में “${t}” के लिए ${d} दिया गया है।`,
    ),
    tr(
      `For “${t}”, start with ${d} in the BIS Scheme ${scheme} list and compare the notified scope.`,
      `“${t}” के लिए BIS योजना ${scheme} की सूची में ${d} देखें और अधिसूचित दायरा जाँचें।`,
    ),
    tr(
      `BIS lists ${d} for “${t}” under Scheme ${scheme}. Check for a later edition before relying on it.`,
      `BIS योजना ${scheme} में “${t}” के लिए ${d} सूचीबद्ध है। उपयोग से पहले नया संस्करण जाँचें।`,
    ),
  ];
}

export async function synthesize(ai: string, text: string, claims: string[]) {
  const fallback = { text: claims[0]!, generation: "extractive" as const };
  try {
    const question = scrub(text);
    if (!question) return fallback;
    const response = await fetch(ai + "/v1/generate", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(4800),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, claims }),
    });
    if (!response.ok) return fallback;
    const value = z.strictObject({ text: z.string().max(360) }).parse(await response.json());
    if (claims.includes(value.text)) return { text: value.text, generation: "qwen" as const };
  } catch {
    /* Invalid, slow or busy generators cannot alter a claim or citation. */
  }
  return fallback;
}

export async function grounded(
  a: Answer,
  q: Query,
  selection: Selection,
  sources: Map<string, Evidence>,
  ai: string,
  db: Sql,
) {
  const tr = (en: string, hi: string) => (q.language === "hi" ? hi : en);
  const matches = selection.items.slice(0, 4);
  const top = matches[0]!;
  a.context = {};
  a.standards = matches;
  a.intent = a.intent === "certification" ? "certification" : "standard";
  a.retrieval = {
    method: top.match ?? "exact",
    generation: "clarification",
    ids: matches.map((x) => x.id),
  };
  const lower = q.text.toLowerCase();
  if (selection.ambiguous) {
    a.status = "clarify";
    a.title = tr("Which product do you mean?", "आपका उत्पाद कौन सा है?");
    a.blocks.push({
      heading: tr("Confirm the intended use", "उपयोग की पुष्टि करें"),
      text:
        matches.length === 1
          ? tr(
              "This is a possible match. Confirm the product before using the reference.",
              "यह संभावित मिलान है। संदर्भ का उपयोग करने से पहले उत्पाद की पुष्टि करें।",
            )
          : tr(
              "These entries may cover different uses or product variants. Select a description or specify the material, use or part number.",
              "ये प्रविष्टियाँ अलग उपयोगों या प्रकारों के लिए हो सकती हैं। विवरण चुनें या सामग्री, उपयोग या भाग बताएँ।",
            ),
      sources: matches.map((s) => s.source),
    });
    a.suggestions = matches.map((s) => s.title);
    return;
  }
  a.context = { listing: { id: top.id, version: top.source.version } };
  const t = top.title,
    scheme = top.scheme;
  const claims = productClaims(top, q.language);
  const generated = await synthesize(ai, q.text, claims);
  a.retrieval.generation = generated.generation;
  a.title = t;
  a.blocks.push({
    heading: tr("Listed reference", "सूचीबद्ध मानक"),
    text: generated.text,
    sources: [top.source],
  });
  const add = (id: string, heading: string, text: string) => {
    const source = sources.get(id);
    if (source) a.blocks.push({ heading, text, sources: [source] });
    else a.status = "limited";
  };
  const legal =
    a.intent === "certification" ||
    !!q.asOf ||
    /required|legal|ban|scope|exempt|order|effective|date|export|आदेश|निर्यात|ज़रूरी|जरूरी|लागू|अनिवार्य/.test(
      lower,
    );
  a.status = legal ? "limited" : "answered";
  const facts = await productFacts(db, top);
  if (!legal) {
    const lims = sources.get("limsScope");
    const about = aboutText(top, facts, lims, q.language);
    a.blocks.push({
      heading: tr("About this standard", "इस मानक के बारे में"),
      text: about.text,
      sources: about.lab && lims ? [top.source, lims] : [top.source],
    });
  } else if (facts?.notice)
    a.blocks.push({
      heading: tr("Order on record", "दर्ज आदेश"),
      text: noticeText(facts.notice, q.language),
      sources: [top.source],
    });
  const change = upcomingFor(sources, q.language, top.id);
  if (change)
    a.blocks.push({
      heading: tr("Enforcement date", "लागू होने की तिथि"),
      text: changeText(change, "upcoming", q.language),
      sources: [change.source],
    });
  if (legal) {
    const history = orderEvidence(top, sources, q);
    if (history) a.blocks.push(history);
    add(
      "orders",
      tr("Check the order and its dates", "आदेश और उसकी तिथियाँ जाँचें"),
      tr(
        "A product listing alone cannot confirm a legal obligation. Compare your exact variant, intended use, effective date, exemptions and later amendments with the official order.",
        "केवल उत्पाद की सूची से कानूनी अनिवार्यता तय नहीं होती। आधिकारिक आदेश में प्रकार, उपयोग, प्रभावी तिथि, छूट और संशोधन जाँचें।",
      ),
    );
    if (scheme === "II")
      add(
        "crs",
        tr("Registration route", "पंजीकरण की प्रक्रिया"),
        tr(
          "For the registration process, use the CRS portal to check the test request and laboratory selection steps.",
          "परीक्षण अनुरोध और प्रयोगशाला चयन के चरणों के लिए सीआरएस पोर्टल देखें।",
        ),
      );
    else if (scheme === "I")
      add(
        "apply",
        tr("Licence application", "लाइसेंस आवेदन"),
        tr(
          "If your exact product is covered, check the current application instructions with BIS.",
          "यदि आपका उत्पाद दायरे में है तो BIS के वर्तमान आवेदन निर्देश देखें।",
        ),
      );
  } else {
    add(
      "catalogue",
      tr("Confirm the edition", "संस्करण जाँचें"),
      tr(
        "Search the exact number and part in Know Your Standard. Confirm the current edition and amendments before using it. This listing does not establish a legal obligation.",
        "Know Your Standard में संख्या और भाग खोजें। उपयोग से पहले वर्तमान संस्करण और संशोधन जाँचें। इस सूची से अनिवार्यता तय नहीं होती।",
      ),
    );
    a.suggestions = [
      tr("Is certification compulsory?", "क्या प्रमाणन अनिवार्य है?"),
      tr("Find a testing lab", "परीक्षण लैब खोजें"),
    ];
  }
}
export function isProduct(item: Standard) {
  return !!item.scheme;
}
