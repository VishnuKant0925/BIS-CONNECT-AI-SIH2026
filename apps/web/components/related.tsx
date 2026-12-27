"use client";
import { useEffect, useState } from "react";
import type { RelatedItem } from "@bis/contracts";
import { request, Result, type Tr } from "./shared";

export function Related({ listing, version, tr }: { listing: string; version: number; tr: Tr }) {
  const [rows, setRows] = useState<RelatedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const language = tr("en", "hi");
  useEffect(() => {
    let live = true;
    request<RelatedItem[]>(
      "related?" + new URLSearchParams({ listing, version: String(version), language }),
    )
      .then((value) => {
        if (live) {
          setRows(value);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [listing, version, language]);
  const groups = [
    {
      kind: "same_standard",
      name: tr("Other products under this IS number", "इसी IS संख्या के अन्य उत्पाद"),
    },
    { kind: "similar_product", name: tr("Similar products", "मिलते-जुलते उत्पाद") },
  ];
  return (
    <div role="status">
      <p>
        {tr(
          "Suggested by similar product names in this collection. A related entry does not mean that standard applies to your product.",
          "ये सुझाव इस संग्रह में मिलते-जुलते उत्पाद नामों से हैं। संबंधित प्रविष्टि का अर्थ यह नहीं कि वह मानक आपके उत्पाद पर लागू है।",
        )}
      </p>
      {failed ? (
        <p>{tr("Related entries are unavailable.", "संबंधित प्रविष्टियाँ उपलब्ध नहीं हैं।")}</p>
      ) : !rows ? (
        "…"
      ) : !rows.length ? (
        <p>{tr("No close entry in this collection.", "इस संग्रह में कोई निकट प्रविष्टि नहीं है।")}</p>
      ) : (
        groups.map(({ kind, name }) => {
          const items = rows.filter((r) => r.relation === kind);
          return (
            !!items.length && (
              <div key={kind}>
                <h3>{name}</h3>
                {items.map((item) => (
                  <Result key={item.id} item={item} tr={tr} />
                ))}
              </div>
            )
          );
        })
      )}
    </div>
  );
}
export function RelatedPanel(props: { listing: string; version: number; tr: Tr }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="casePanel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{props.tr("Related standards", "संबंधित मानक")}</summary>
      {open && <Related {...props} />}
    </details>
  );
}
