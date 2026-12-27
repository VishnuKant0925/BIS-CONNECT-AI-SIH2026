"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { Plan } from "@bis/contracts";
import { downloadText } from "./cases";
import { ProductPicker } from "./picker";
import { Related } from "./related";
import { request, Result, Source, type Tr } from "./shared";

export type Listing = { id: string; version: number };
export function Certification({
  tr,
  ask,
  initial,
}: {
  tr: Tr;
  ask: (text: string) => void;
  initial?: Listing;
}) {
  const [listing, setListing] = useState(initial);
  return (
    <>
      <h1>{tr("Certification planner", "प्रमाणन की तैयारी")}</h1>
      <p>
        {tr(
          "Choose a listed product to see its BIS scheme and the steps to prepare. Each step links to its official source.",
          "सूची से उत्पाद चुनें। उसकी BIS योजना और तैयारी के चरण देखें। हर चरण के साथ आधिकारिक स्रोत है।",
        )}
      </p>
      {listing ? (
        <Steps key={listing.id} listing={listing} tr={tr} change={() => setListing(undefined)} />
      ) : (
        <Picker tr={tr} ask={ask} choose={setListing} />
      )}
    </>
  );
}

function Picker({
  tr,
  ask,
  choose,
}: {
  tr: Tr;
  ask: (text: string) => void;
  choose: (l: Listing) => void;
}) {
  return (
    <ProductPicker
      tr={tr}
      label={tr("Product to certify", "प्रमाणन के लिए उत्पाद")}
      examples={[
        tr("Pressure cooker", "प्रेशर कुकर"),
        tr("Laptop", "लैपटॉप"),
        tr("Ceiling fan", "छत का पंखा"),
      ]}
      choose={(item) => choose({ id: item.id, version: item.source.version })}
      empty={(term) => (
        <>
          <p>
            {tr(
              "No planner entry for this product. The assistant may still have guidance, or check with BIS.",
              "इस उत्पाद के लिए योजना उपलब्ध नहीं है। सहायक से पूछें या BIS से जाँचें।",
            )}
          </p>
          <button className="link" onClick={() => ask(term + tr(" certification", " प्रमाणन"))}>
            {tr("Ask the assistant", "सहायक से पूछें")}
            <ArrowRight size={16} />
          </button>
        </>
      )}
    />
  );
}

function Steps({ listing, tr, change }: { listing: Listing; tr: Tr; change: () => void }) {
  const [origin, setOrigin] = useState("india");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const language = tr("en", "hi");
  const { id, version } = listing;
  useEffect(() => {
    let live = true;
    request<Plan>(
      "plan?" + new URLSearchParams({ listing: id, version: String(version), origin, language }),
    )
      .then((value) => {
        if (live) {
          setPlan(value);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [id, version, origin, language]);
  const back = (
    <button className="link" onClick={change}>
      {tr("Choose another product", "दूसरा उत्पाद चुनें")}
    </button>
  );
  if (failed)
    return (
      <>
        <p role="alert">
          {tr(
            "This plan is unavailable. The source may have changed. Search again.",
            "यह योजना उपलब्ध नहीं है। स्रोत बदला हो सकता है। फिर खोजें।",
          )}
        </p>
        {back}
      </>
    );
  if (!plan) return <p role="status">{tr("Checking sources…", "स्रोत जाँचे जा रहे हैं…")}</p>;
  const route = {
    schemeI: tr("Scheme I · ISI mark licence", "योजना I · ISI चिह्न लाइसेंस"),
    schemeII: tr("Scheme II · registration (CRS)", "योजना II · पंजीकरण (CRS)"),
    schemeIV: tr("Scheme IV · certificate of conformity", "योजना IV · अनुरूपता प्रमाणपत्र"),
    schemeX: tr("Scheme X · machinery and switchgear", "योजना X · मशीनरी और स्विचगियर"),
    fmcs: tr("Foreign manufacturer route (FMCS)", "विदेशी निर्माता मार्ग (FMCS)"),
  }[plan.route];
  const phases = [
    ["prepare", tr("Prepare", "तैयारी")],
    ["apply", tr("Apply", "आवेदन")],
    ["after", tr("After approval", "स्वीकृति के बाद")],
  ] as const;
  const ticked = plan.steps.filter((s) => done.includes(s.id)).length;
  const caution = tr(
    "This list is not complete legal advice and does not decide whether certification is compulsory. Check the current order, fees and forms with BIS.",
    "यह सूची पूरी कानूनी सलाह नहीं है और प्रमाणन की अनिवार्यता तय नहीं करती। वर्तमान आदेश, शुल्क और फ़ॉर्म BIS से जाँचें।",
  );
  function save() {
    if (!plan) return;
    downloadText("BIS-certification-plan-" + plan.item.id + ".txt", [
      plan.item.title + " · " + plan.item.designation,
      route,
      caution,
      ...phases.flatMap(([key, name]) => {
        const steps = plan.steps.filter((s) => s.phase === key);
        return steps.length
          ? [
              "",
              name,
              ...steps.flatMap((s) => [
                (done.includes(s.id) ? "[x] " : "[ ] ") + s.heading,
                s.text,
                `${s.source.title} · ${s.source.locator} · ${s.source.checked} · ${s.source.url}`,
              ]),
            ]
          : [];
      }),
    ]);
  }
  return (
    <>
      <Result item={plan.item} tr={tr} />
      <div className="filters">
        <label>
          {tr("Where is it made?", "यह कहाँ बनता है?")}
          <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="india">{tr("In India", "भारत में")}</option>
            <option value="abroad">{tr("Outside India", "भारत के बाहर")}</option>
          </select>
        </label>
      </div>
      <h2>{route}</h2>
      <p className="caution">{caution}</p>
      {!plan.covered && (
        <p className="caution" role="status">
          {tr(
            "Our reviewed guides do not cover overseas applicants for Scheme II. Confirm the extra requirements with BIS.",
            "हमारी जाँची गई मार्गदर्शिकाओं में योजना II के विदेशी आवेदक शामिल नहीं हैं। अतिरिक्त शर्तें BIS से जाँचें।",
          )}
        </p>
      )}
      {plan.unavailable > 0 && (
        <p className="caution" role="status">
          {tr(
            "Some steps are hidden because their source is awaiting review.",
            "कुछ चरण नहीं दिखाए गए क्योंकि उनके स्रोत की समीक्षा बाकी है।",
          )}
        </p>
      )}
      {!!plan.steps.length && (
        <p role="status">
          {ticked}/{plan.steps.length} {tr("steps checked", "चरण पूरे")}
        </p>
      )}
      {phases.map(([key, name]) => {
        const steps = plan.steps.filter((s) => s.phase === key);
        return (
          !!steps.length && (
            <section key={key} className="phase">
              <h3>{name}</h3>
              {steps.map((s) => (
                <div className="saved" key={s.id}>
                  <label className="step">
                    <input
                      type="checkbox"
                      checked={done.includes(s.id)}
                      onChange={() =>
                        setDone(
                          done.includes(s.id) ? done.filter((x) => x !== s.id) : [...done, s.id],
                        )
                      }
                    />
                    <strong>{s.heading}</strong>
                  </label>
                  <p>{s.text}</p>
                  <Source value={s.source} tr={tr} />
                </div>
              ))}
            </section>
          )
        );
      })}
      <div className="prompts followups">
        <button disabled={!plan.steps.length} onClick={save}>
          {tr("Download plan", "योजना डाउनलोड करें")}
        </button>
        {back}
      </div>
      <section className="casePanel">
        <h2>{tr("Related standards", "संबंधित मानक")}</h2>
        <Related listing={id} version={version} tr={tr} />
      </section>
    </>
  );
}
