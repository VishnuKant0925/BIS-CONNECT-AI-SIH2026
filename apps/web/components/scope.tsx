"use client";
import { useRef, useState } from "react";
import { X, BookOpenCheck } from "lucide-react";
import { request, type Tr } from "./shared";

type Coverage = { products: number; guides: number; nextReview: string | null };
export function Scope({ tr }: { tr: Tr }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Coverage | "loading" | "unavailable">("loading");
  const sequence = useRef(0);
  async function open() {
    const id = ++sequence.current;
    setData("loading");
    ref.current?.showModal();
    try {
      const result = await request<Coverage>("coverage");
      if (id === sequence.current) setData(result);
    } catch {
      if (id === sequence.current) setData("unavailable");
    }
  }
  return (
    <>
      <button type="button" className="scopeLink" aria-haspopup="dialog" onClick={open}>
        {tr("Coverage & limits", "दायरा और सीमाएँ")}
      </button>
      <dialog
        ref={ref}
        className="scopeSheet"
        aria-labelledby="scope-heading"
        lang={tr("en", "hi")}
      >
        <div className="scopeHeading">
          <BookOpenCheck size={24} />
          <h2 id="scope-heading">{tr("Coverage & limits", "दायरा और सीमाएँ")}</h2>
          <button
            type="button"
            aria-label={tr("Close", "बंद करें")}
            onClick={() => ref.current?.close()}
          >
            <X size={22} />
          </button>
        </div>
        <p>
          {tr(
            "BIS Connect AI is an independent pilot. Confirm the exact product, edition, scope and current orders with BIS before making a decision.",
            "BIS Connect AI एक स्वतंत्र पायलट है। निर्णय लेने से पहले BIS से उत्पाद, संस्करण, दायरे और मौजूदा आदेशों की पुष्टि करें।",
          )}
        </p>
        <div role="status" className="scopeStats">
          {data === "loading" ? (
            tr("Checking published sources…", "प्रकाशित स्रोतों की जाँच हो रही है…")
          ) : data === "unavailable" ? (
            tr(
              "Current coverage is unavailable. Check the BIS website directly.",
              "दायरे की जानकारी उपलब्ध नहीं है। BIS की वेबसाइट देखें।",
            )
          ) : (
            <>
              <div>
                <b>{data.products}</b>
                {tr("Product mappings", "उत्पाद मानचित्रण")}
              </div>
              <div>
                <b>{data.guides}</b>
                {tr("Service guides", "सेवा मार्गदर्शिकाएँ")}
              </div>
              {data.nextReview && (
                <small>
                  {tr("Next source review", "स्रोत की अगली समीक्षा")} ·{" "}
                  <time dateTime={data.nextReview}>{data.nextReview}</time>
                </small>
              )}
            </>
          )}
        </div>
        <h3>{tr("What you can check", "क्या जाँच सकते हैं")}</h3>
        <p>
          {tr(
            "Search selected Scheme I and II entries. Answers are available in English and Hindi. Matching in other scripts varies by product. Check the source link and its date for each result.",
            "योजना I और II की चुनी हुई प्रविष्टियाँ खोजें। उत्तर हिन्दी और अंग्रेज़ी में हैं। अन्य लिपियों में मिलान उत्पाद के अनुसार बदलता है। हर उत्तर का स्रोत और तारीख देखें।",
          )}
        </p>
        <p>
          {tr(
            "An empty search can mean missing coverage. Only BIS can confirm a licence or mark. This tool cannot certify compliance, verify a HUID or reproduce standards text.",
            "खाली परिणाम का कारण सीमित जानकारी हो सकती है। लाइसेंस या चिह्न की पुष्टि BIS से करें। यह साधन अनुपालन या HUID सत्यापित नहीं करता और मानक का मूल पाठ नहीं देता।",
          )}
        </p>
        <h3>{tr("Privacy and corrections", "गोपनीयता और सुधार")}</h3>
        <p>
          {tr(
            "Keep identifiers and documents out of chat. Use Report an issue below an answer to flag errors. The report references the answer and its sources. You can delete saved cases in My cases.",
            "चैट में पहचान संख्या या दस्तावेज़ न डालें। त्रुटि बताने के लिए उत्तर के नीचे रिपोर्ट विकल्प चुनें। रिपोर्ट उत्तर और उसके स्रोतों से जुड़ती है। सहेजे गए मामले मेरे मामले में हटा सकते हैं।",
          )}
        </p>
        <a href="https://www.bis.gov.in/" target="_blank" rel="noreferrer">
          {tr("Open the official BIS website", "BIS की आधिकारिक वेबसाइट खोलें")} ↗
        </a>
      </dialog>
    </>
  );
}
