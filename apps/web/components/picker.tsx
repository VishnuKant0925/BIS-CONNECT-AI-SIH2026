"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Search } from "lucide-react";
import type { Standard } from "@bis/contracts";
import { request, type Tr } from "./shared";

/** Search the product index and choose one listed entry. */
export function ProductPicker({
  tr,
  label,
  examples,
  choose,
  empty,
}: {
  tr: Tr;
  label: string;
  examples: string[];
  choose: (item: Standard) => void;
  empty: (term: string) => ReactNode;
}) {
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Standard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const language = tr("en", "hi");
  useEffect(() => {
    if (!term.trim()) return;
    let live = true;
    const timer = setTimeout(() => {
      request<Standard[]>("standards?" + new URLSearchParams({ q: term, language, limit: "8" }))
        .then((value) => {
          if (live) {
            setRows(value);
            setFailed(false);
          }
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term, language]);
  const listed = rows?.filter((r) => r.scheme) ?? [];
  function search(value: string) {
    setTerm(value);
    setRows(null);
  }
  return (
    <>
      <label className="field">
        <Search size={20} />
        <input
          aria-label={label}
          maxLength={120}
          value={term}
          onChange={(e) => search(e.target.value)}
          placeholder={tr("Try pressure cooker or laptop", "प्रेशर कुकर या लैपटॉप लिखें")}
        />
      </label>
      <div className="prompts followups">
        {examples.map((x) => (
          <button key={x} onClick={() => search(x)}>
            {x}
          </button>
        ))}
      </div>
      {!!term.trim() && (
        <div aria-live="polite" aria-busy={!rows && !failed}>
          {failed ? (
            <p role="alert">{tr("Search unavailable. Please try again.", "खोज उपलब्ध नहीं है।")}</p>
          ) : !rows ? (
            "…"
          ) : listed.length ? (
            listed.map((item) => (
              <button key={item.id} className="result" onClick={() => choose(item)}>
                <span>
                  <strong>{item.title}</strong>
                  {item.designation} · {tr("Scheme", "योजना")} {item.scheme}
                </span>
                <ArrowRight size={18} />
              </button>
            ))
          ) : (
            empty(term.trim())
          )}
        </div>
      )}
    </>
  );
}
