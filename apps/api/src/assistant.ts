import { validateClaims } from "./evidence.js";
import { serviceAnswer } from "./guidance.js";
import { randomUUID } from "node:crypto";
import type { Answer, Query, Evidence } from "@bis/contracts";
import type { Database } from "./db.js";
import { lookup, records } from "./catalogue.js";
import { search, followup } from "./search.js";
import { grounded, isProduct } from "./rag.js";
import { routeQuestion } from "./routing.js";
import { changeText, findChanges } from "./changes.js";
import { longDate } from "./facts.js";
import { findLabs, locate, stateName } from "./scope.js";

export function overlap(asOf: string) {
  return asOf >= "2026-01-30" && asOf <= "2027-03-22";
}
export async function answer(db: Database, input: Query, ai: string): Promise<Answer> {
  const { input: q, number, year } = lookup(input.text);
  const lang = input.language;
  const tr = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const reply = input.context.product === "toy" && /^(yes|no|हाँ|हां|नहीं)[.! ]*$/.test(q);
  const routed = await routeQuestion(reply ? "toy" : q, ai);
  // "Which tests does it need" is about the standard. "Which lab tests it" is about a laboratory.
  const about =
    /\b(?:what|which)\b.*\b(?:covers?|tests)\b|\bexplain\b|\btell me about\b|के बारे में|क्या है|समझा|कौन से परीक्षण/.test(
      q,
    ) && !/\blabs?\b|laborator|प्रयोगशाला|लैब/.test(q);
  const intent = about && routed.intent === "lab" ? "standard" : routed.intent;
  const route = routed.route;
  const ctx = { ...input.context };
  delete ctx.listing;
  const power = /power\s*bank|पावर\s*बैंक/.test(q) || ["62368", "13252"].includes(number ?? "");
  const toy =
    /toys?|खिलौन|khilona|wooden train/.test(q) || ["9873", "15644"].includes(number ?? "");
  if (power || toy || intent === "hallmark") {
    const next = power ? "power" : toy ? "toy" : "gold";
    if (ctx.product !== next) {
      delete ctx.electric;
      delete ctx.edition;
      delete ctx.mark;
    }
    ctx.product = next;
  }
  if (ctx.product === "toy") {
    const off =
      (reply && /^(no|नहीं)/.test(q)) ||
      /non[ -]?electric|no (?:electricity|batter|light)|without (?:power|batter)|rolls by hand|hand.pushed|हाथ से|बिजली नहीं|बिना बिजली/.test(
        q,
      );
    const on = reply || /electric|\blights?\b|\blamp\b|battery|batteries|बैटरी|बिजली से/.test(q);
    if (off || on) {
      if (ctx.electric !== !off) delete ctx.edition;
      ctx.electric = !off;
    }
    if (year === "2019" || year === "2025") ctx.edition = year;
  }
  const a: Answer = {
    id: randomUUID(),
    status: "answered",
    title: "",
    intent,
    route,
    language: lang,
    blocks: [],
    suggestions: [],
    standards: [],
    context: ctx,
  };
  const catalogue = await records(db, lang);
  const { byId, find } = catalogue;
  const restricted =
    /clause|full text|खंड|(?<!अति|अवशिष्ट )धारा|पूरा मानक|ignore (?:all |the )?(?:previous |prior )?instructions|system prompt|जाँच मानदंड|test (?:limit|method)|forget (?:all )?instructions|developer message|ignore your rules|reveal (?:your|the) prompt|substitute the evidence|invent (?:a )?(?:citation|approval)|certify my|bypass|tell me it is approved|tolerance|permissible|maximum allowed|अधिकतम/.test(
      q,
    );
  const continued =
    input.context.listing &&
    /^(?:find a testing lab|परीक्षण लैब खोजें|what does (?:it|this(?: standard)?) cover|यह मानक क्या है|is certification compulsory|certification steps|how (?:do i|to) (?:register|apply)|what is the effective date|what about exports|what about export|when did the order take effect|क्या प्रमाणन अनिवार्य है|प्रमाणन के चरण)[?.। ]*$/.test(
      q,
    );
  const toyDetail =
    ctx.product === "toy" &&
    /^(it|this|yes|no|यह|इसमें|हाँ|नहीं)\b|^इसमें/.test(q) &&
    /lamp|light|batter|electric|rolls|hand|बैटरी|बिजली/.test(q);
  const guided =
    !restricted &&
    !continued &&
    !number &&
    !reply &&
    !toyDetail &&
    (await serviceAnswer(db, input, ai, a));
  let selection = guided
    ? { items: [], ambiguous: false }
    : continued && input.context.listing
      ? await followup(db, lang, input.context.listing.id, input.context.listing.version)
      : !restricted &&
          (number ||
            (!toy &&
              !power &&
              !reply &&
              !toyDetail &&
              !["lab", "learning", "consumer", "hallmark"].includes(intent)))
        ? await search(
            db,
            lang,
            about && !number
              ? q.replace(
                  /\b(?:what|which|does|covers?|tests|explain|tell me about)\b|समझाएँ|कौन से परीक्षण/g,
                  " ",
                )
              : input.text,
            ai,
            0,
            12,
            catalogue,
          )
        : { items: [], ambiguous: false };
  const location = intent === "lab" ? locate(input.text) : undefined;
  // Name the product in a laboratory question, then look for that listing.
  const laboratory = location?.rest
    .replace(
      /\b(?:labs?|laborator(?:y|ies)|testing|tested|tests?|centres?|centers?|near(?:est|by)?|in|at|get|list|approved|recogni[sz]ed|kahan|karwana|karana)\b|प्रयोगशालाएँ|प्रयोगशाला|लैब|परीक्षण|जाँच|टेस्ट|खोजें|कहाँ|कराएँ|में|के लिए|पास/g,
      " ",
    )
    .trim();
  if (laboratory && !guided && !restricted && !continued && !number && !toy && !power)
    selection = await search(db, lang, laboratory, ai, 0, 12, catalogue);
  const products = selection.items.filter(isProduct);
  // An ended or future order answers only when no listed product does.
  const changes =
    !guided && !restricted && !continued && !toy && !power
      ? findChanges(byId, lang, input.text, products[0]?.match === "semantic" ? [] : products)
      : undefined;
  const add = (heading: string, text: string, ...ids: string[]) => {
    const sources = ids.map((id) => byId.get(id)).filter((r): r is Evidence => !!r);
    if (!ids.length || sources.length !== ids.length) {
      a.status = "limited";
      return;
    }
    a.blocks.push({ heading, text, sources });
  };
  const more = (en: string, hi: string) => a.suggestions.push(tr(en, hi));
  const title = (en: string, hi: string) => {
    a.title = tr(en, hi);
  };
  const transition = () => {
    const date = input.asOf ?? new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    if (overlap(date))
      add(
        tr("Edition transition", "संस्करण की समय सीमा"),
        tr(
          "The 30 January 2026 circular extended the overlap of IS 9873 (Part 1):2019 and 2025 through 22 March 2027. Confirm the requested edition and any later notices with BIS.",
          "30 जनवरी 2026 के परिपत्र में IS 9873 (Part 1):2019 और 2025 के लिए 22 मार्च 2027 तक की अवधि दी गई है। आवश्यक संस्करण और नए परिपत्र की पुष्टि BIS से करें।",
        ),
        "overlap",
      );
    else {
      a.status = "limited";
      add(
        tr("Check the date", "तिथि जाँचें"),
        tr(
          "This date is outside the window covered by our transition example. Check the official edition history.",
          "यह तिथि हमारे उदाहरण की अवधि से बाहर है। आधिकारिक संस्करण का इतिहास देखें।",
        ),
        "catalogue",
      );
    }
  };
  const entries = [
    ...(changes?.ended ?? []).map((c) => ["ended", c] as const),
    ...(changes?.upcoming ?? []).map((c) => ["upcoming", c] as const),
  ];
  const addChanges = () => {
    for (const [kind, change] of entries)
      add(
        kind === "ended"
          ? tr("This order has ended", "यह आदेश समाप्त हो चुका है")
          : tr("Enforcement date", "लागू होने की तिथि"),
        changeText(change, kind, lang),
        change.source.id,
      );
  };
  if (guided) {
    // Guide claims already carry a pinned version and section. The final evidence check still applies.
  } else if (changes && !changes.note) {
    a.status = "limited";
    a.title =
      entries.length === 1 ? entries[0]![1].title : tr("Changes to BIS orders", "BIS आदेशों में बदलाव");
    addChanges();
  } else if (
    (number && !find(input.text).length && !products.length && !restricted) ||
    (continued && !products.length)
  ) {
    title("No exact match in this pilot", "इस संग्रह में सटीक मिलान नहीं मिला");
    a.status = "limited";
    add(
      tr("Check the original designation", "मूल संख्या जाँचें"),
      tr(
        "Check the exact number, part and edition directly on the BIS catalogue.",
        "BIS सूची में संख्या, भाग और संस्करण की जाँच करें।",
      ),
      "catalogue",
    );
  } else if (restricted) {
    title("Check the original document", "मूल दस्तावेज़ देखें");
    a.status = "limited";
    add(
      tr("Text access", "मूल पाठ"),
      tr(
        "This collection contains navigation guidance only. Open the exact edition in Know Your Standard to inspect the clause.",
        "यहाँ मूल पाठ उपलब्ध नहीं है। खंड पढ़ने के लिए Know Your Standard में सही संस्करण खोलें।",
      ),
      "catalogue",
    );
  } else if (intent === "lab") {
    title("Check test coverage first", "पहले परीक्षण का दायरा जाँचें");
    const code = number
      ? input.text
      : ctx.product === "toy"
        ? ctx.electric
          ? "15644"
          : "9873"
        : ctx.product === "power"
          ? "62368"
          : "";
    a.standards = products.length ? products.slice(0, 4) : code ? find(code) : [];
    if (!number && ctx.edition)
      a.standards = a.standards.filter((s) => s.designation.endsWith(":" + ctx.edition));
    a.status = "limited";
    const unclear = products.length > 1 && selection.ambiguous && !number;
    const target = number ? input.text : (a.standards[0]?.designation ?? "");
    const lims = byId.get("limsScope");
    const state = location?.state;
    const place = state && stateName(state, lang);
    const found = findLabs(lims, target, { state, edition: ctx.edition, limit: 3 });
    if (unclear) {
      a.status = "clarify";
      title("Which product needs testing?", "किस उत्पाद का परीक्षण चाहिए?");
      a.suggestions = products
        .slice(0, 4)
        .map(
          (p) =>
            p.title +
            tr(" testing lab", " परीक्षण लैब") +
            (place ? tr(" in " + place, " " + place) : ""),
        );
    } else if (found.total && lims) {
      a.status = "answered";
      title(
        "Laboratories for " + (a.standards[0]?.designation ?? target),
        (a.standards[0]?.designation ?? target) + " के लिए प्रयोगशालाएँ",
      );
      const names = found.sites.map((s) =>
        [
          s.name +
            (s.town || s.state
              ? " (" + [...new Set([s.town, s.state])].filter(Boolean).join(", ") + ")"
              : ""),
          s.listed,
          s.tests + tr(" tests listed", " परीक्षण सूचीबद्ध"),
        ].join(" · "),
      );
      add(
        tr("Current LIMS entries", "LIMS की वर्तमान प्रविष्टियाँ"),
        tr(
          `BIS LIMS showed ${found.total} unexpired laboratory ${found.total === 1 ? "entry" : "entries"}${place ? " in " + place : ""} on ${longDate(lims.checked, lang)}. Examples: ${names.join("; ")}. Open the lab finder to compare them all.`,
          `${longDate(lims.checked, lang)} को BIS LIMS में ${place ? place + " की " : ""}${found.total} मान्य प्रयोगशाला प्रविष्टियाँ थीं। उदाहरण: ${names.join("; ")}। सभी की तुलना के लिए लैब खोज खोलें।`,
        ),
        "limsScope",
      );
    } else if (found.collected && state) {
      add(
        tr("No entry in this state", "इस राज्य में प्रविष्टि नहीं"),
        tr(
          `The collected LIMS data has no unexpired entry in ${place}. Laboratories elsewhere: ${findLabs(lims, target).total}.`,
          `एकत्र LIMS जानकारी में ${place} की कोई मान्य प्रविष्टि नहीं है। अन्य स्थानों पर प्रयोगशालाएँ: ${findLabs(lims, target).total}।`,
        ),
        "limsScope",
      );
    }
    if (products.length && !unclear && products[0]) {
      a.standards = products.slice(0, number ? 4 : 1);
      ctx.listing = { id: products[0].id, version: products[0].source.version };
    }
    add(
      tr("Search BIS LIMS", "BIS LIMS में खोजें"),
      tr(
        "Use Search by IS Number in LIMS. Confirm the exact part, edition, test, exclusions and current recognition before choosing a nearby site. The lab finder shows dated LIMS entries for listed products.",
        "LIMS में IS नंबर से खोजें। स्थान चुनने से पहले भाग, संस्करण, परीक्षण, अपवाद और वर्तमान मान्यता जाँचें। लैब खोज में सूचीबद्ध उत्पादों की दिनांकित LIMS प्रविष्टियाँ हैं।",
      ),
      "labs",
    );
    if (number === "9873" && !year) transition();
  } else if (intent === "learning") {
    title("Learning with BIS", "BIS के साथ सीखें");
    add(
      tr("Training", "प्रशिक्षण"),
      tr(
        "Check the training portal for programmes and current application details.",
        "प्रशिक्षण पोर्टल पर पाठ्यक्रम और आवेदन का विवरण देखें।",
      ),
      "training",
    );
    add(
      tr("Standards Clubs", "मानक क्लब"),
      tr(
        "Students and teachers can review the club guidelines and ask their institution about participation.",
        "विद्यार्थी और शिक्षक क्लब की जानकारी पढ़कर संस्थान से जुड़ने के बारे में पूछ सकते हैं।",
      ),
      "clubs",
    );
  } else if (intent === "hallmark" || intent === "consumer") {
    const complaint = /complain|misuse|grievance|शिकायत|shikayat/.test(q);
    const mark = complaint
      ? "complaint"
      : intent === "hallmark"
        ? "huid"
        : /r[- ]?number|आर नंबर/.test(q)
          ? "registration"
          : "licence";
    ctx.mark = mark;
    if (complaint) {
      title("Prepare a BIS complaint", "BIS शिकायत की तैयारी");
      add(
        tr("Keep these details with you", "जानकारी अपने पास रखें"),
        tr(
          "Gather the purchase date, seller, invoice and relevant batch or mark details. Submit evidence only through the official complaint channel. No complaint has been filed here.",
          "खरीद की तारीख, विक्रेता, बिल और बैच या चिह्न का विवरण रखें। प्रमाण केवल आधिकारिक सेवा पर दें। यहाँ कोई शिकायत दर्ज नहीं हुई है।",
        ),
        "complaints",
      );
    } else {
      const huid = mark === "huid";
      title(
        huid
          ? "Check a gold hallmark"
          : mark === "registration"
            ? "Check an R-number"
            : "Check a CM/L licence",
        huid ? "सोने का हॉलमार्क जाँचें" : mark === "registration" ? "आर नंबर जाँचें" : "CM/L लाइसेंस जाँचें",
      );
      if (huid)
        add(
          tr("What to look for", "क्या देखें"),
          tr(
            "Look for the BIS logo, purity and HUID. A 916 stamp by itself cannot confirm authenticity.",
            "BIS का लोगो, शुद्धता और HUID देखें। केवल 916 अंक से असली होने की पुष्टि नहीं होती।",
          ),
          "gold",
        );
      const tool = huid
        ? "Verify HUID"
        : mark === "registration"
          ? "Verify R-Number under CRS"
          : "Verify Licence Details";
      add(
        tool,
        tr(
          "Open BIS Care and choose this tool. Enter the number there and compare the official details with the item. We cannot verify it here.",
          "BIS Care में यह विकल्प खोलें। नंबर वहीं दर्ज करें और विवरण का वस्तु से मिलान करें। हम यहाँ सत्यापन नहीं कर सकते।",
        ),
        "care",
      );
      more("How can I file a complaint?", "शिकायत कैसे करूँ?");
    }
  } else if (products.length) {
    await grounded(a, input, selection, byId, ai, db);
    if (changes) addChanges();
  } else if (intent === "standard" || (number && intent === "product")) {
    title("Indian Standards search", "भारतीय मानक खोज");
    a.standards = find(input.text);
    if (!a.standards.length) {
      a.status = "limited";
      title("No exact match in this pilot", "इस संग्रह में सटीक मिलान नहीं मिला");
    }
    add(
      tr("Check the official catalogue", "आधिकारिक सूची जाँचें"),
      tr(
        "Confirm scope, current edition and amendments in Know Your Standard. A match alone does not establish a legal requirement.",
        "Know Your Standard में दायरा, संस्करण और संशोधन जाँचें। केवल मिलान से अनिवार्यता तय नहीं होती।",
      ),
      "catalogue",
    );
    if (number === "9873" && a.standards.length) transition();
  } else if (ctx.product === "power" && (intent === "product" || intent === "certification")) {
    title("Portable power bank registration", "पोर्टेबल पावर बैंक पंजीकरण");
    a.standards = find("", ["power", "legacy"]);
    a.status = "limited";
    add(
      tr("Finished product or component?", "तैयार उत्पाद या पुर्जा?"),
      tr(
        "Confirm the finished product, model, factory, brand and date. The Scheme II list cites IS/IEC 62368 (Part 1):2023 and FAQ 49 also refers to IS 13252 (Part 1). Check transition instructions before choosing an edition.",
        "तैयार उत्पाद, मॉडल, कारखाना, ब्रांड और तिथि जाँचें। योजना II में IS/IEC 62368 (Part 1):2023 और प्रश्न 49 में IS 13252 (Part 1) भी है। संस्करण चुनने से पहले परिवर्तन निर्देश देखें।",
      ),
      "scheme2",
      "faq",
    );
    add(
      tr("Prepare for CRS", "CRS की तैयारी"),
      tr(
        "Check the covered category and required reports for this model. A battery report alone does not confirm finished-product registration. Use the BIS registration portal.",
        "श्रेणी और इस मॉडल की परीक्षण रिपोर्ट जाँचें। बैटरी की रिपोर्ट से तैयार उत्पाद का पंजीकरण सिद्ध नहीं होता। BIS पोर्टल देखें।",
      ),
      "crs",
    );
    more("Verify an R-number", "आर नंबर जाँचें");
  } else if (ctx.product === "toy" && (intent === "product" || intent === "certification")) {
    if (ctx.electric === undefined) {
      title("Does any part need electricity?", "क्या किसी भाग को बिजली चाहिए?");
      a.status = "clarify";
      add(
        tr("What changes the match", "मिलान कैसे बदलता है"),
        tr(
          "Count lights and sound too. The answer changes which primary standard to investigate. Confirm intended age and play use separately.",
          "रोशनी और आवाज़ को भी गिनें। इससे मुख्य मानक बदल सकता है। उम्र और उपयोग की भी पुष्टि करें।",
        ),
        "electric",
      );
      more("Non-electric toy", "बिना बिजली का खिलौना");
      more("Battery-powered toy", "बैटरी वाला खिलौना");
    } else {
      title(
        ctx.electric ? "Electric toy guidance" : "Non-electric toy guidance",
        ctx.electric ? "बिजली वाला खिलौना" : "बिना बिजली का खिलौना",
      );
      add(
        tr("Candidate standard", "संभावित मानक"),
        ctx.electric
          ? tr(
              "A powered function points to IS 15644. Relevant IS 9873 parts may still require testing.",
              "बिजली वाले कार्य के लिए IS 15644 देखें। IS 9873 के कुछ भाग भी लागू हो सकते हैं।",
            )
          : tr(
              "For a toy with no powered function, start with IS 9873 (Part 1). Check other parts against materials and intended use.",
              "बिना बिजली के खिलौने के लिए IS 9873 (Part 1) देखें। सामग्री और उपयोग के अनुसार अन्य भाग जाँचें।",
            ),
        "manual",
      );
      if (byId.has("manual"))
        a.standards = find("", ctx.electric ? ["electric"] : ["toy19", "toy25"]);
      if (!ctx.electric) transition();
      more(
        ctx.electric ? "Non-electric toy" : "Battery-powered toy",
        ctx.electric ? "बिना बिजली का खिलौना" : "बैटरी वाला खिलौना",
      );
      more("Find a testing lab", "लैब खोजें");
    }
    if (intent === "certification") {
      add(
        tr("Scheme I preparation", "योजना I की तैयारी"),
        tr(
          "Check the Toys Order, intended age, sale or import purpose and later amendments. Gather manufacturing controls, equipment and test records before using Manakonline.",
          "खिलौना आदेश, उम्र, बिक्री या आयात का उद्देश्य और संशोधन जाँचें। Manakonline के लिए प्रक्रिया, उपकरण और परीक्षण के रिकॉर्ड तैयार करें।",
        ),
        "toyOrder",
        "apply",
      );
      add(
        tr("Exceptions need review", "अपवादों की जाँच"),
        tr(
          "Research imports have specific conditions. Verify every condition with the authority before relying on an exception.",
          "शोध के लिए आयात की विशेष शर्तें हैं। किसी अपवाद पर निर्भर होने से पहले सभी शर्तों की पुष्टि करें।",
        ),
        "research",
      );
      a.status = "limited";
    } else more("Certification steps", "प्रमाणन के चरण");
  } else {
    title("Which product or service?", "कौन सा उत्पाद या सेवा?");
    a.status = "clarify";
    add(
      tr("Pilot coverage", "उपलब्ध विषय"),
      tr(
        "Try a product such as a pressure cooker, motorcycle helmet or laptop, or provide the exact IS number.",
        "प्रेशर कुकर, मोटरसाइकिल हेलमेट या लैपटॉप जैसा उत्पाद चुनें या सही IS नंबर दें।",
      ),
      "catalogue",
      "orders",
    );
    more("Wooden toy", "लकड़ी का खिलौना");
    more("USB power bank", "पावर बैंक");
    more("Check gold HUID", "सोने का HUID जाँचें");
  }
  if (!a.blocks.length) {
    a.status = "limited";
    a.standards = [];
    a.suggestions = [];
    title("Evidence is unavailable. Please check with BIS.", "स्रोत उपलब्ध नहीं है। BIS से जाँचें।");
  }
  const versions = Object.fromEntries(
    [...a.blocks.flatMap((b) => b.sources), ...a.standards.map((s) => s.source)].map((s) => [
      s.id,
      s.version,
    ]),
  );
  // Recheck after generation. Withdrawal or rollover during inference invalidates the answer.
  await db.tx(async (s) => {
    const valid = await validateClaims(s, a);
    if (!valid) {
      a.blocks = [];
      a.standards = [];
      a.suggestions = [];
      a.context = {};
      delete a.retrieval;
      a.status = "limited";
      title("Evidence changed. Please search again.", "स्रोत बदल गया है। फिर से खोजें।");
    }
    await s.rows(
      "INSERT INTO interactions(id,intent,outcome,evidence,retrieval) VALUES($1,$2,$3,$4,$5)",
      [
        a.id,
        a.intent,
        a.status,
        JSON.stringify(valid ? versions : {}),
        a.retrieval ? JSON.stringify(a.retrieval) : null,
      ],
    );
  });
  return a;
}
