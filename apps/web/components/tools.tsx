"use client";
import { useState, useEffect } from "react";
import { LocalComplaint, VerifiedLabs } from "./preparation";
import type { Evidence, Lab, LabLead, Standard } from "@bis/contracts";
import { Search, FlaskConical, ArrowRight } from "lucide-react";
import { request, Result, Source, type Tr } from "./shared";
export function Catalogue({ tr }: { tr: Tr }) {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const [rows, setRows] = useState<Standard[] | null>(null);
  const [error, setError] = useState(false);
  const language = tr("en", "hi");
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      request<Standard[]>(
        "standards?language=" +
          language +
          "&q=" +
          encodeURIComponent(term) +
          "&limit=" +
          (pageSize + 1) +
          "&offset=" +
          page * pageSize,
      )
        .then((v) => {
          if (!stale) {
            setRows(v);
            setError(false);
          }
        })
        .catch(() => {
          if (!stale) setError(true);
        });
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [term, language, page]);
  return (
    <>
      <h1>{tr("Standards catalogue", "मानक सूची")}</h1>
      <p>
        {tr(
          "Search by product in Indian languages, English or Hinglish. Include the IS number, part and year for an exact match.",
          "उत्पाद भारतीय भाषाओं, अंग्रेज़ी या हिंग्लिश में खोजें। सटीक मिलान के लिए IS संख्या, भाग और वर्ष दें।",
        )}
      </p>
      <label className="field">
        <Search size={20} />
        <input
          aria-label={tr("Catalogue search", "सूची में खोजें")}
          maxLength={120}
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setRows(null);
            setPage(0);
          }}
          placeholder={tr("Try IS 9873 or power bank", "IS 9873 या पावर बैंक")}
        />
      </label>
      <div className="prompts followups">
        {[
          "Bike helmet",
          "प्रेशर कुकर",
          "மடிக்கணினி",
          "RO purifier",
          "সিলিং ফ্যান",
          "IS 302-2-7:2010",
        ].map((example) => (
          <button
            key={example}
            onClick={() => {
              setTerm(example);
              setPage(0);
            }}
          >
            {example}
          </button>
        ))}
        {term && (
          <button
            onClick={() => {
              setTerm("");
              setPage(0);
            }}
          >
            {tr("Clear", "हटाएँ")}
          </button>
        )}
      </div>
      <div aria-live="polite" aria-busy={!rows && !error}>
        {error ? (
          <p role="alert">{tr("Catalogue unavailable. Please try again.", "सूची उपलब्ध नहीं है।")}</p>
        ) : !rows ? (
          "…"
        ) : rows.length ? (
          <>
            <p className="matchNote">
              {term
                ? rows[0]?.match === "semantic"
                  ? tr("Possible match. Check the product scope.", "संभावित मिलान। दायरा जाँचें।")
                  : tr(
                      "Check the listed scope and current edition with BIS.",
                      "BIS से दायरा और संस्करण जाँचें।",
                    )
                : tr("Selected records · Page ", "चुने हुए रिकॉर्ड · पृष्ठ ") + (page + 1)}
            </p>
            {rows.slice(0, pageSize).map((i) => (
              <Result item={i} key={i.id} tr={tr} />
            ))}
            <div className="prompts followups">
              {page > 0 && (
                <button onClick={() => setPage(page - 1)}>{tr("Previous", "पिछला")}</button>
              )}
              {rows.length > pageSize && (
                <button onClick={() => setPage(page + 1)}>
                  {tr("Next page", "अगला पृष्ठ")} <ArrowRight size={14} />
                </button>
              )}
            </div>
          </>
        ) : (
          <p>{tr("No match in the pilot collection.", "इस संग्रह में कोई मिलान नहीं है।")}</p>
        )}
      </div>
      <a
        className="link"
        href="https://www.bis.gov.in/know-your-standard/?lang=en"
        target="_blank"
        rel="noreferrer"
      >
        {tr("Open Know Your Standard", "Know Your Standard खोलें")} ↗
      </a>
    </>
  );
}
type Labs = { source?: Evidence; example: boolean; leads: LabLead[]; sites: Lab[] };
export function LabsPanel({ tr }: { tr: Tr }) {
  const [edition, setEdition] = useState("2025"),
    [tests, setTests] = useState("A,B"),
    [city, setCity] = useState("Jodhpur");
  const [data, setData] = useState<Labs | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    request<Labs>("labs?" + new URLSearchParams({ edition, tests, city }))
      .then((v) => {
        if (live) {
          setData(v);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [edition, tests, city]);
  return (
    <>
      <h1>{tr("Find a testing lab", "परीक्षण लैब खोजें")}</h1>
      <p>
        {tr(
          "Use BIS LIMS to search by IS number. Confirm the exact edition, testing scope, exclusions and recognition with the lab before sending a sample.",
          "BIS LIMS में IS नंबर खोजें। नमूना भेजने से पहले संस्करण, मान्यता और परीक्षणों की पुष्टि करें।",
        )}
      </p>
      <a className="primary" target="_blank" rel="noreferrer" href="https://lims.bis.gov.in/">
        {tr("Open BIS LIMS", "BIS LIMS खोलें")}
        <ArrowRight size={17} />
      </a>
      {failed ? (
        <p role="alert">{tr("Directory unavailable.", "सूची उपलब्ध नहीं है।")}</p>
      ) : (
        data && (
          <>
            {data.source && <Source value={data.source} tr={tr} />}
            <VerifiedLabs
              tr={tr}
              leads={data.leads}
              edition={edition}
              change={(v) => setEdition(v)}
            />
            {data.example && (
              <details>
                <summary>{tr("Open fictional lab demo", "काल्पनिक उदाहरण खोलें")}</summary>
                <section className="example">
                  <h2>{tr("Scope matching demo", "परीक्षण मिलान का उदाहरण")}</h2>
                  <p className="caution">
                    {tr(
                      "Fictional labs and tests for IS 9873 (Part 1). These are not referrals.",
                      "IS 9873 (भाग 1) की काल्पनिक लैब और परीक्षण। ये वास्तविक सुझाव नहीं हैं।",
                    )}
                  </p>
                  <div className="filters">
                    <label>
                      {tr("Edition", "संस्करण")}
                      <select value={edition} onChange={(e) => setEdition(e.target.value)}>
                        <option>2025</option>
                        <option>2019</option>
                      </select>
                    </label>
                    <label>
                      {tr("Required tests", "परीक्षण")}
                      <select value={tests} onChange={(e) => setTests(e.target.value)}>
                        <option value="A,B">A + B</option>
                        <option>A</option>
                        <option>B</option>
                      </select>
                    </label>
                    <label>
                      {tr("Preferred city", "शहर")}
                      <select value={city} onChange={(e) => setCity(e.target.value)}>
                        <option>Jodhpur</option>
                        <option>Jaipur</option>
                      </select>
                    </label>
                  </div>
                  <div aria-live="polite">
                    {data.sites.map((l) => (
                      <div key={l.name} className="result">
                        <FlaskConical size={20} />
                        <span>
                          <strong>
                            {l.name} · {l.city}
                          </strong>
                          {tr("Covers", "उपलब्ध")} {l.tests.join(", ")} · {l.edition}
                        </span>
                        <b className={l.missing.length ? "partial" : ""}>
                          {l.missing.length
                            ? tr("Missing ", "अनुपलब्ध ") + l.missing.join(", ")
                            : tr("Full match", "पूरा मिलान")}
                        </b>
                      </div>
                    ))}
                  </div>
                </section>
              </details>
            )}
          </>
        )
      )}
    </>
  );
}
export function Consumer({ tr, ask }: { tr: Tr; ask: (text: string) => void }) {
  return (
    <>
      <h1>{tr("Consumer help", "उपभोक्ता सहायता")}</h1>
      <p>
        {tr(
          "Choose the mark or issue. Keep personal details, receipts and verification numbers out of chat.",
          "चिह्न या समस्या चुनें। निजी विवरण, बिल या नंबर चैट में न डालें।",
        )}
      </p>
      <LocalComplaint tr={tr} />
      {[
        tr("Verify a gold HUID", "सोने का HUID जाँचें"),
        tr("Verify licence (CM/L)", "लाइसेंस जाँचें (CM/L)"),
        tr("Check an R-number", "आर नंबर जाँचें"),
        tr("Prepare a complaint", "शिकायत की तैयारी"),
      ].map((x) => (
        <button key={x} onClick={() => ask(x)} className="result">
          <strong>{x}</strong>
          <ArrowRight size={18} />
        </button>
      ))}
    </>
  );
}
