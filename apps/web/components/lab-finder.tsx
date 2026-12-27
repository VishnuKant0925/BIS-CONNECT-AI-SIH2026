"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { LabSearch, LabSite } from "@bis/contracts";
import { downloadText } from "./cases";
import { ProductPicker } from "./picker";
import { request, Source, type Tr } from "./shared";

const pageSize = 10;
export function LabFinder({
  tr,
  designation,
  choose,
}: {
  tr: Tr;
  designation: string;
  choose: (designation: string) => void;
}) {
  if (designation)
    return <Sites key={designation} tr={tr} designation={designation} back={() => choose("")} />;
  return (
    <section className="labFinder">
      <h2>{tr("Find labs for a product", "उत्पाद के लिए लैब खोजें")}</h2>
      <ProductPicker
        tr={tr}
        label={tr("Product to test", "परीक्षण के लिए उत्पाद")}
        examples={[
          tr("Pressure cooker", "प्रेशर कुकर"),
          tr("Industrial safety helmet", "औद्योगिक सुरक्षा हेलमेट"),
          "IS 694",
        ]}
        choose={(item) => choose(item.designation)}
        empty={(term) => (
          <>
            <p>
              {tr(
                "No listed product matches. Try another name or the exact IS number.",
                "कोई सूचीबद्ध उत्पाद नहीं मिला। दूसरा नाम या सही IS संख्या लिखें।",
              )}
            </p>
            {/^\s*is\b.*\d/i.test(term) && (
              <button className="link" onClick={() => choose(term)}>
                {tr("Check lab entries for ", "लैब प्रविष्टियाँ देखें: ") + term}
                <ArrowRight size={16} />
              </button>
            )}
          </>
        )}
      />
    </section>
  );
}

function Sites({ tr, designation, back }: { tr: Tr; designation: string; back: () => void }) {
  const [state, setState] = useState("");
  const [edition, setEdition] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<LabSearch | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    let live = true;
    request<LabSearch>(
      "labs/search?" +
        new URLSearchParams({
          q: designation,
          offset: String(page * pageSize),
          limit: String(pageSize),
          ...(state ? { state } : {}),
          ...(edition ? { edition } : {}),
        }),
    )
      .then((value) => {
        if (live) {
          setData(value);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [designation, state, edition, page]);
  const kinds: Record<LabSite["kind"], string> = {
    recognised: tr("BIS recognised lab", "BIS मान्यता प्राप्त लैब"),
    bis: tr("BIS lab", "BIS लैब"),
    government: tr("Government lab", "सरकारी लैब"),
  };
  async function copy(site: LabSite, key: string) {
    const line =
      tr(
        "Please confirm current recognition, availability, sample quantity, charges, turnaround and exclusions for ",
        "कृपया वर्तमान मान्यता, उपलब्धता, नमूनों की संख्या, शुल्क, समय और अपवाद की पुष्टि करें: ",
      ) +
      site.listed +
      (site.code ? " · OSL " + site.code : "");
    try {
      await navigator.clipboard.writeText(line);
      setCopied(key);
    } catch {
      downloadText("inquiry.txt", [line]);
    }
  }
  return (
    <section className="labFinder" aria-live="polite" aria-busy={!data && !failed}>
      <button className="link" onClick={back}>
        {tr("Choose another product", "दूसरा उत्पाद चुनें")}
      </button>
      <h2>{tr("Laboratories for ", "प्रयोगशालाएँ: ") + designation}</h2>
      {failed ? (
        <p role="alert">{tr("Directory unavailable.", "सूची उपलब्ध नहीं है।")}</p>
      ) : !data ? (
        "…"
      ) : !data.collected ? (
        <p>
          {tr(
            "We have no collected entry for this standard. Search the number in BIS LIMS.",
            "इस मानक की प्रविष्टि हमारे पास नहीं है। BIS LIMS में संख्या खोजें।",
          )}
        </p>
      ) : (
        <>
          <p className="caution">
            {tr(
              "These entries were read from BIS LIMS on the date shown. Confirm the edition, tests, exclusions and recognition with the lab before sending a sample.",
              "ये प्रविष्टियाँ दिखाई गई तिथि को BIS LIMS से ली गईं। नमूना भेजने से पहले संस्करण, परीक्षण, अपवाद और मान्यता लैब से जाँचें।",
            )}
          </p>
          {data.source && <Source value={data.source} tr={tr} />}
          {!!data.tests.length && (
            <p>
              {tr("Tests named in LIMS: ", "LIMS में दिए परीक्षण: ")}
              {data.tests.join(", ")}
            </p>
          )}
          {(data.states.length > 1 || data.editions.length > 1) && (
            <div className="filters">
              <label>
                {tr("State", "राज्य")}
                <select
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">{tr("All states", "सभी राज्य")}</option>
                  {data.states.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Edition", "संस्करण")}
                <select
                  value={edition}
                  onChange={(e) => {
                    setEdition(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">{tr("All editions", "सभी संस्करण")}</option>
                  {data.editions.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <p role="status">
            {data.total
              ? tr(`${data.total} entries found`, `${data.total} प्रविष्टियाँ मिलीं`)
              : tr(
                  "No unexpired entry matches. Change the filters or check LIMS.",
                  "कोई मान्य प्रविष्टि नहीं मिली। फ़िल्टर बदलें या LIMS देखें।",
                )}
          </p>
          {data.sites.map((site) => {
            const key = site.name + site.listed;
            const place = [...new Set([site.town, site.state].filter(Boolean))].join(", ");
            return (
              <article key={key} className="saved labSite">
                <strong>{site.name}</strong>
                <p>
                  {[place, kinds[site.kind]].filter(Boolean).join(" · ")}
                  <br />
                  {site.listed} · {site.tests} {tr("tests listed", "परीक्षण सूचीबद्ध")}
                  {site.exclusions > 0 &&
                    " · " + site.exclusions + tr(" with exclusions", " में अपवाद")}
                  {site.charge
                    ? " · " +
                      tr("Listed charge ₹", "सूचीबद्ध शुल्क ₹") +
                      site.charge.toLocaleString("en-IN")
                    : ""}
                  {site.until && " · " + tr("Validity shown ", "दिखाई गई वैधता ") + site.until}
                </p>
                <button className="link" onClick={() => copy(site, key)}>
                  {copied === key
                    ? tr("Inquiry copied", "पूछताछ की प्रति बनाई")
                    : tr("Copy inquiry", "पूछताछ की प्रति बनाएँ")}
                </button>
              </article>
            );
          })}
          <div className="prompts followups">
            {page > 0 && (
              <button onClick={() => setPage(page - 1)}>{tr("Previous", "पिछला")}</button>
            )}
            {(page + 1) * pageSize < data.total && (
              <button onClick={() => setPage(page + 1)}>
                {tr("Next page", "अगला पृष्ठ")} <ArrowRight size={14} />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
