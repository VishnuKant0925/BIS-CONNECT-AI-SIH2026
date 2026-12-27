"use client";
import { useState } from "react";
import type { OrderChange, OrderChanges } from "@bis/contracts";
import { request, Source, type Tr } from "./shared";

export function OrderChangesPanel({ tr }: { tr: Tr }) {
  const [data, setData] = useState<OrderChanges | null>(null);
  const [failed, setFailed] = useState(false);
  const language = tr("en", "hi");
  async function load() {
    setFailed(false);
    try {
      setData(await request<OrderChanges>("changes?language=" + language));
    } catch {
      setFailed(true);
    }
  }
  const list = (title: string, rows: OrderChange[], ended: boolean) =>
    !!rows.length && (
      <>
        <h3>{title}</h3>
        <ul className="changes">
          {rows.map((c, i) => (
            <li key={i}>
              <strong>{c.title}</strong> · {c.designation}
              <small>
                {ended
                  ? tr("Ended by ", "समाप्ति सूचना ") + c.ref + ", " + c.date
                  : tr("Enforcement date ", "लागू होने की तिथि ") + c.date}
              </small>
            </li>
          ))}
        </ul>
        {[...new Map(rows.map((c) => [c.source.id, c.source])).values()].map((s) => (
          <Source key={s.id} value={s} tr={tr} />
        ))}
      </>
    );
  return (
    <details
      className="casePanel"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>{tr("Upcoming and ended orders", "आने वाले और समाप्त आदेश")}</summary>
      {failed ? (
        <p role="alert">{tr("Order list unavailable.", "आदेश सूची उपलब्ध नहीं है।")}</p>
      ) : !data ? (
        "…"
      ) : (
        <>
          <p>
            {tr(
              "Dates as shown on the BIS lists. Read the order itself before deciding.",
              "तिथियाँ BIS की सूचियों के अनुसार हैं। निर्णय से पहले आदेश पढ़ें।",
            )}
          </p>
          {list(tr("Listed enforcement dates", "सूचीबद्ध लागू होने की तिथियाँ"), data.upcoming, false)}
          {list(tr("Ended", "समाप्त"), data.ended, true)}
          {!data.upcoming.length && !data.ended.length && (
            <p>{tr("The list is awaiting review.", "सूची की समीक्षा बाकी है।")}</p>
          )}
        </>
      )}
    </details>
  );
}
