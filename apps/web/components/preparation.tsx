"use client";
import { useState } from "react";
import type { LabLead } from "@bis/contracts";
import { Source, type Tr } from "./shared";
import { downloadText } from "./cases";
export function LocalComplaint({ tr }: { tr: Tr }) {
  const [product, setProduct] = useState(""),
    [details, setDetails] = useState(""),
    [resolution, setResolution] = useState("");
  return (
    <details className="casePanel">
      <summary>{tr("Write a complaint on this device", "इस डिवाइस पर शिकायत लिखें")}</summary>
      <p>
        {tr(
          "This draft stays in this page until you leave or clear it. Keep identification numbers and receipts for the official service. Downloading saves a local copy.",
          "पन्ना छोड़ने या साफ़ करने तक मसौदा यहीं रहता है। नंबर और रसीद आधिकारिक सेवा के लिए रखें। डाउनलोड की गई प्रति आपके डिवाइस पर रहेगी।",
        )}
      </p>
      <label className="field">
        <input
          autoComplete="off"
          maxLength={100}
          value={product}
          onChange={(e) => setProduct(e.target.value)}
          placeholder={tr("Product and model", "उत्पाद और मॉडल")}
        />
      </label>
      <textarea
        spellCheck={false}
        autoComplete="off"
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        maxLength={1600}
        placeholder={tr("What happened and when?", "क्या और कब हुआ?")}
      />
      <label className="field">
        <input
          autoComplete="off"
          maxLength={250}
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
          placeholder={tr("Requested resolution", "अपेक्षित समाधान")}
        />
      </label>
      <div className="prompts followups">
        <button
          disabled={!product.trim() || !details.trim()}
          onClick={() =>
            downloadText("consumer-draft.txt", [
              tr("Complaint draft", "शिकायत का मसौदा"),
              product,
              "",
              details,
              "",
              resolution,
            ])
          }
        >
          {tr("Download draft", "मसौदा डाउनलोड करें")}
        </button>
        <button
          onClick={() => {
            setProduct("");
            setDetails("");
            setResolution("");
          }}
        >
          {tr("Clear draft", "मसौदा साफ़ करें")}
        </button>
      </div>
    </details>
  );
}
export function VerifiedLabs({
  leads,
  tr,
  edition,
  change,
}: {
  leads: LabLead[];
  tr: Tr;
  edition: string;
  change: (s: string) => void;
}) {
  const [location, setLocation] = useState("");
  const [test, setTest] = useState("5.2,5.21");
  const [copied, setCopied] = useState("");
  const required = test.split(",");
  const missing = (l: LabLead) => required.filter((t) => !l.tests.includes(t));
  const sorted = leads
    .filter((l) => l.edition === edition)
    .sort(
      (a, b) =>
        missing(a).length - missing(b).length ||
        Number(b.location === location) - Number(a.location === location),
    );
  return (
    <section className="casePanel">
      <h2>IS 9873 · {tr("Part 1 · Toy safety", "भाग 1 · खिलौना सुरक्षा")}</h2>
      <p>
        {tr(
          "Dated LIMS entries, selected locations only. The test codes appear in the published fee table. Ask each lab about current recognition, exclusions and availability.",
          "चुने हुए स्थानों की दिनांकित LIMS प्रविष्टियाँ। शुल्क तालिका में परीक्षण संख्याएँ दी गई हैं। वर्तमान मान्यता, अपवाद और उपलब्धता लैब से जाँचें।",
        )}
      </p>
      <div className="filters">
        <label>
          {tr("Edition", "संस्करण")}
          <select
            value={edition}
            onChange={(e) => {
              change(e.target.value);
              setLocation("");
            }}
          >
            <option>2025</option>
            <option>2019</option>
          </select>
        </label>
        <label>
          {tr("Test references", "परीक्षण संदर्भ")}
          <select value={test} onChange={(e) => setTest(e.target.value)}>
            <option value="5.2,5.21">5.2 + 5.21</option>
            <option>5.2</option>
            <option>5.21</option>
          </select>
        </label>
        <label>
          {tr("Location first", "पसंदीदा स्थान")}
          <select value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">{tr("All", "सभी")}</option>
            {leads.map((l) => (
              <option key={l.code}>{l.location}</option>
            ))}
          </select>
        </label>
      </div>
      {!sorted.length && (
        <p>
          {tr(
            "No recent listing available here. Check LIMS directly.",
            "हाल की सूची उपलब्ध नहीं है। LIMS देखें।",
          )}
        </p>
      )}
      {sorted.map((l) => {
        const line =
          tr(
            "Please confirm current recognition, availability, sample quantity, charges, turnaround and exclusions for",
            "कृपया वर्तमान मान्यता, उपलब्धता, नमूनों की संख्या, शुल्क, समय और अपवाद की पुष्टि करें",
          ) +
          " IS 9873 (Part 1):" +
          edition +
          " · " +
          required.join(", ") +
          " · OSL " +
          l.code;
        return (
          <article key={l.code} className="saved">
            <strong>
              {l.name} · {l.location}
            </strong>
            <p>
              {tr("Validity shown", "दिखाई गई वैधता")} {l.until} ·{" "}
              {tr("Listed tests", "सूचीबद्ध परीक्षण")} {l.tests.join(", ")}
            </p>
            <Source value={l.source} tr={tr} />
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(line);
                  setCopied(l.code);
                } catch {
                  downloadText("inquiry.txt", [line]);
                }
              }}
            >
              {copied === l.code
                ? tr("Inquiry copied", "पूछताछ की प्रति बनाई")
                : tr("Copy inquiry", "पूछताछ की प्रति बनाएँ")}
            </button>
          </article>
        );
      })}
    </section>
  );
}
