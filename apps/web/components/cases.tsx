"use client";
import { useEffect, useState } from "react";
import type { Answer, PrivateDesk, Standard } from "@bis/contracts";
import { request, Result, type Tr } from "./shared";

export function downloadText(name: string, lines: string[]) {
  const url = URL.createObjectURL(
    new Blob(["\ufeff", lines.join("\n")], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Cases({
  tr,
  answer,
  ask,
}: {
  tr: Tr;
  answer?: Answer;
  ask: (text: string) => void;
}) {
  const [desk, setDesk] = useState<PrivateDesk | null>(null);
  const [variant, setVariant] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [host] = useState(() => (typeof window === "undefined" ? "" : window.location.hostname));
  const lang = tr("en", "hi");
  const selected = answer?.context.listing;
  const endpoint = "private/cases?language=" + lang;
  useEffect(() => {
    let active = true;

    // Check the private session only when the panel has been opened.
    request<PrivateDesk>(endpoint)
      .then((data) => {
        if (active) setDesk(data);
      })
      .catch(() => {
        if (active) setDesk(null);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);
  async function run(action: () => Promise<void>, reset = false) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setDesk(reset ? null : await request<PrivateDesk>(endpoint));
    } catch (e) {
      if (e instanceof Error && e.message === "401") setDesk(null);
      setMessage(
        tr(
          "Could not complete this action. Check your passkey, session and product release.",
          "यह कार्य पूरा नहीं हुआ। पासकी, सत्र और उत्पाद का संस्करण जाँचें।",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function login(kind: "create" | "login") {
    const { startRegistration, startAuthentication } = await import("@simplewebauthn/browser");
    const data = await request<{ id: string; options: unknown }>("private/start", { kind });
    const response =
      kind === "create"
        ? await startRegistration({
            optionsJSON: data.options as Parameters<typeof startRegistration>[0]["optionsJSON"],
          })
        : await startAuthentication({
            optionsJSON: data.options as Parameters<typeof startAuthentication>[0]["optionsJSON"],
          });
    await request("private/finish", { id: data.id, response });
  }
  function sheet(item: Standard, name: string) {
    downloadText("BIS-preparation-" + item.id + ".txt", [
      tr("Independent preparation sheet", "तैयारी पत्र"),
      name,
      item.title,
      item.designation,
      item.source.title +
        " · " +
        item.source.locator +
        " · " +
        item.source.checked +
        " · v" +
        item.source.version,
      item.source.url,
      "",
      tr("Responsible person ___________________", "जिम्मेदार व्यक्ति ___________________"),
      tr(
        "Confirm product use, materials, model, factory and market.",
        "उपयोग, सामग्री, मॉडल, कारखाना और बाज़ार जाँचें।",
      ),
      tr(
        "Check current edition, amendments, effective dates and exemptions.",
        "संस्करण, संशोधन, तिथियाँ और छूट जाँचें।",
      ),
      tr(
        "Confirm the exact test scope, samples and exclusions with a recognised lab.",
        "मान्यता प्राप्त लैब से परीक्षण, नमूने और अपवाद जाँचें।",
      ),
      tr("Open questions ___________________", "बाकी प्रश्न ___________________"),
      tr("Confirm decisions with BIS.", "निर्णय की पुष्टि BIS से करें।"),
    ]);
  }
  return (
    <section className="casePanel">
      <h2>{tr("Private cases", "निजी केस")}</h2>
      {answer?.standards[0] && selected && (
        <button className="link" onClick={() => sheet(answer.standards[0]!, "")}>
          {tr("Download preparation sheet", "तैयारी पत्र डाउनलोड करें")}
        </button>
      )}
      <p>
        {tr(
          "Saving is optional. Only the variant name and listing reference enter your account. Leave personal details out.",
          "केवल नाम और सूची का संदर्भ सहेजें। व्यक्तिगत जानकारी न दें।",
        )}
      </p>
      {host === "127.0.0.1" ? (
        <a className="link" href="http://localhost:3000">
          {tr("Open localhost for passkeys", "पासकी के लिए localhost खोलें")}
        </a>
      ) : !desk ? (
        <>
          <p>
            {tr(
              "Use a device passkey. Keep access to your passkey as there is no email recovery.",
              "डिवाइस की पासकी सुरक्षित रखें। ईमेल से खाता वापस नहीं मिलेगा।",
            )}
          </p>
          <div className="prompts followups">
            <button disabled={busy} onClick={() => run(() => login("login"))}>
              {tr("Sign in with passkey", "पासकी से प्रवेश")}
            </button>
            <button disabled={busy} onClick={() => run(() => login("create"))}>
              {tr("Create passkey", "पासकी बनाएँ")}
            </button>
          </div>
        </>
      ) : (
        <>
          {selected && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await request("private/cases", {
                    listing: selected.id,
                    version: selected.version,
                    variant,
                  });
                  setVariant("");
                });
              }}
            >
              <label className="field">
                <input
                  aria-label={tr("Variant name", "प्रकार का नाम")}
                  required
                  maxLength={100}
                  value={variant}
                  onChange={(e) => setVariant(e.target.value)}
                  placeholder={tr("Variant name", "प्रकार का नाम")}
                />
              </label>
              <button className="primary" disabled={busy || !variant.trim()}>
                {tr("Save private case", "निजी केस सहेजें")}
              </button>
            </form>
          )}
          <p>
            {tr("Saved cases", "सहेजे गए केस")} · {desk.cases.length}
          </p>
          {desk.cases.map((c) => (
            <div className="saved" key={c.id}>
              <strong>{c.variant}</strong>
              {c.item ? (
                <Result item={c.item} tr={tr} />
              ) : (
                <p>
                  {tr(
                    "Source changed or unavailable. Repeat the search.",
                    "स्रोत बदल गया है या उपलब्ध नहीं है। फिर खोजें।",
                  )}
                </p>
              )}
              <div className="prompts followups">
                {c.item && (
                  <>
                    <button onClick={() => ask(c.item!.title)}>
                      {tr("Review product", "उत्पाद देखें")}
                    </button>
                    <button onClick={() => sheet(c.item!, c.variant)}>
                      {tr("Export sheet", "पत्र डाउनलोड करें")}
                    </button>
                    {selected?.id === c.listing && (
                      <button
                        onClick={() => setVariant(c.variant.slice(0, 92) + tr(" copy", " प्रति"))}
                      >
                        {tr("Copy variant", "प्रति बनाएँ")}
                      </button>
                    )}
                  </>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm(tr("Delete this case?", "यह केस हटाएँ?")))
                      void run(async () => {
                        await request("private/cases/remove", { id: c.id });
                      });
                  }}
                >
                  {tr("Delete case", "केस हटाएँ")}
                </button>
              </div>
            </div>
          ))}
          <details>
            <summary>{tr("Account details", "खाते की जानकारी")}</summary>
            <code>{desk.account}</code>
          </details>
          <div className="prompts followups">
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await request("private/logout", {});
                }, true)
              }
            >
              {tr("Sign out", "साइन आउट")}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    tr(
                      "Delete your account and all its cases? This cannot be undone.",
                      "खाता और सभी केस स्थायी रूप से हटाएँ?",
                    ),
                  )
                )
                  void run(async () => {
                    await request("private/close", { confirm: "delete" });
                  }, true);
              }}
            >
              {tr("Delete account", "खाता हटाएँ")}
            </button>
          </div>
        </>
      )}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}
export function CasePanel({
  answer,
  tr,
  ask,
}: {
  answer: Answer;
  tr: Tr;
  ask: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="casePanel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {tr("Save a variant or export a preparation sheet", "प्रकार सहेजें या तैयारी पत्र डाउनलोड करें")}
      </summary>
      {open && <Cases tr={tr} ask={ask} answer={answer} />}
    </details>
  );
}
