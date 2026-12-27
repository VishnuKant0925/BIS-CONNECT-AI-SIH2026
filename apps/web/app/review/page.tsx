"use client";
import { useState } from "react";
import Link from "next/link";
import type { AdminSource, Insight, Review } from "@bis/contracts";
import { Logo, request } from "../../components/shared";
type Desk = Review & {
  actor: string;
  insights: Insight[];
  drafts: { source_id: string; locator: string; url: string; checked: string }[];
  audit: { id: number; action: string; subject: string; actor: string; reason: string }[];
};
export default function Page() {
  const [key, setKey] = useState(""),
    [desk, setDesk] = useState<Desk | null>(null),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  async function load(path?: string, body?: unknown) {
    setBusy(true);
    setMsg("");
    try {
      if (path) await request("admin/" + path, body, key);
      setDesk(await request<Desk>("admin", undefined, key));
      if (path) setMsg("Review queue updated.");
    } catch (e) {
      setMsg(
        "Request failed. Check access, dates and source version. " +
          (e instanceof Error ? e.message : ""),
      );
    } finally {
      setBusy(false);
    }
  }
  function change(item: AdminSource, action: string) {
    const reason = prompt("Reason for this decision (5–240 characters)");
    if (!reason) return;
    let draft;
    if (action === "stage") {
      const url = prompt("BIS source URL", item.url);
      if (!url) return;
      const locator = prompt("Document locator", item.locator);
      if (!locator) return;
      const checked = prompt("Date you checked it (YYYY-MM-DD)");
      if (!checked) return;
      draft = { url, locator, checked, rights: "link_only" };
    }
    void load("sources/" + item.id, { action, reason, draft, expectedVersion: item.version });
  }
  return (
    <main className="workspace review">
      <Link href="/">
        <Logo />
      </Link>
      <h1>Source review</h1>
      <p>
        Production reviewers must sign in with their assigned passkey under My cases before entering
        their role key.
      </p>
      {!desk ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
        >
          <label className="field">
            <input
              type="password"
              required
              aria-label="Access key"
              autoComplete="off"
              placeholder="Access key"
              onChange={(e) => setKey(e.target.value)}
              value={key}
            />
          </label>
          <button className="primary" disabled={busy}>
            Open review queue
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-6">
          <strong>{desk.actor}</strong>
          <button className="link" onClick={() => load()}>
            Refresh
          </button>
          <button
            onClick={() => {
              void request("private/logout", {}).catch(() => {});
              setDesk(null);
              setKey("");
              setMsg("");
            }}
          >
            Sign out
          </button>
        </div>
      )}
      <p role="status">{msg}</p>
      {desk && (
        <>
          <h2>Review deadlines</h2>
          <p>
            {desk.sources.filter((s) => s.state === "published" && s.daysLeft < 0).length} expired ·{" "}
            {
              desk.sources.filter(
                (s) => s.state === "published" && s.daysLeft >= 0 && s.daysLeft <= 14,
              ).length
            }{" "}
            due within 14 days
          </p>
          <p>
            Expired evidence is hidden from new answers. Review the source and any affected cases
            before publishing a replacement.
          </p>
          <h2>Usage, last 30 days</h2>
          {desk.insights.length ? (
            <>
              <p>
                Topics with many limited or clarifying answers may need more evidence. Counts only.
                Question text is never stored.
              </p>
              <table className="insights">
                <thead>
                  <tr>
                    <th scope="col">Topic</th>
                    <th scope="col">Answers</th>
                    <th scope="col">Limited</th>
                    <th scope="col">Needed detail</th>
                    <th scope="col">Reported</th>
                  </tr>
                </thead>
                <tbody>
                  {desk.insights.map((row) => (
                    <tr key={row.intent}>
                      <th scope="row">{row.intent}</th>
                      <td>{row.total}</td>
                      <td>{row.limited}</td>
                      <td>{row.clarify}</td>
                      <td>{row.reported}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p>No answers recorded yet.</p>
          )}
          <h2>Feedback</h2>
          {!desk.issues.length && <p>No reports yet.</p>}
          {desk.issues.map((i) => (
            <div key={i.id} className="block">
              {i.intent} · {i.reason} · {i.sourceIds.join(", ")} ·{" "}
              {i.resolved ? (
                "Resolved"
              ) : desk.actor === "reviewer" ? (
                <button
                  className="link"
                  onClick={() => {
                    const reason = prompt("Resolution");
                    if (reason) void load("feedback/" + i.id + "/resolve", { reason });
                  }}
                >
                  Resolve
                </button>
              ) : (
                "Open"
              )}
            </div>
          ))}
          <h2>Source versions</h2>
          {desk.sources.map((item) => {
            const draft = desk.drafts.find((d) => d.source_id === item.id);
            return (
              <div className="block" key={item.id}>
                <a className="link" target="_blank" rel="noreferrer" href={item.url}>
                  {item.title} ↗
                </a>
                <p>
                  v{item.version} · {item.state} · {item.checked} · {item.locator}
                </p>
                <p className={item.daysLeft <= 14 ? "caution" : ""}>
                  {item.daysLeft < 0 ? "Expired" : "Review by"} {item.reviewBy} ·{" "}
                  {item.affectedCases} linked cases
                </p>
                {draft && (
                  <p>
                    <a href={draft.url} target="_blank" rel="noreferrer">
                      Pending draft ↗ {draft.locator} · {draft.checked}
                    </a>
                  </p>
                )}
                {desk.actor === "editor" ? (
                  /^(guide|products)/.test(item.id) ? (
                    <small>Use the checked release workflow to update these records.</small>
                  ) : (
                    !draft && (
                      <button disabled={busy} onClick={() => change(item, "stage")}>
                        Stage revision
                      </button>
                    )
                  )
                ) : (
                  <div className="flex gap-5">
                    {(draft || item.state === "staged") && (
                      <button disabled={busy} onClick={() => change(item, "publish")}>
                        Approve and publish
                      </button>
                    )}
                    {item.state === "published" && (
                      <button disabled={busy} onClick={() => change(item, "withdraw")}>
                        Withdraw
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <h2>Recent decisions</h2>
          {desk.audit.map((a) => (
            <p key={a.id}>
              {a.actor} · {a.action} · {a.subject} · {a.reason}
            </p>
          ))}
        </>
      )}
    </main>
  );
}
