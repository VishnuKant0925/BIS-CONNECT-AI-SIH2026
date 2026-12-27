"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  FlaskConical,
  Globe2,
  Landmark,
  LoaderCircle,
  Menu,
  MessageSquarePlus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
  X,
  BadgeCheck,
  Flag,
  LockKeyhole,
} from "lucide-react";
import type { Answer, Facts, Lang } from "@bis/contracts";
import { Cases, CasePanel } from "../components/cases";
import { Catalogue, Consumer, LabsPanel } from "../components/tools";
import { Logo, request, Result, Source, type Tr } from "../components/shared";
import Link from "next/link";
import { Scope } from "../components/scope";
import { AnswerTools } from "../components/answer-tools";
import { Certification, type Listing } from "../components/certification";
import { RelatedPanel } from "../components/related";

type View = "home" | "catalogue" | "plan" | "lab" | "consumer" | "cases";
type Turn = { text: string; answer: Answer };
function Feedback({ id, tr }: { id: string; tr: Tr }) {
  const [state, setState] = useState("closed");
  async function send(reason: string) {
    setState("sending");
    try {
      await request("feedback", { interactionId: id, reason });
      setState("done");
    } catch {
      setState("failed");
    }
  }
  if (state === "done")
    return (
      <small role="status">
        {tr(
          "Thank you. Your report is in the review queue.",
          "धन्यवाद। रिपोर्ट समीक्षा के लिए भेजी गई है।",
        )}
      </small>
    );
  return (
    <div className="feedback">
      <button onClick={() => setState(state === "closed" ? "open" : "closed")}>
        <Flag size={14} />
        {tr("Report an issue", "समस्या बताएँ")}
      </button>
      {state === "sending"
        ? "…"
        : state !== "closed" && (
            <>
              {state === "failed" && tr("Try again", "दोबारा प्रयास करें")}
              {[
                ["incorrect", tr("Incorrect", "गलत")],
                ["outdated", tr("Outdated", "पुराना")],
                ["unclear", tr("Unclear", "अस्पष्ट")],
                ["broken_link", tr("Broken link", "खराब लिंक")],
              ].map(([k, v]) => (
                <button key={k} onClick={() => send(k!)}>
                  {v}
                </button>
              ))}
            </>
          )}
    </div>
  );
}
export default function Home() {
  const [lang, setLang] = useState<Lang>("en"),
    [view, setView] = useState<View>("home");
  const [input, setInput] = useState(""),
    [result, setResult] = useState<Answer | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [menu, setMenu] = useState(false);
  const [previous, setPrevious] = useState<{ text: string; context: Facts } | null>(null);
  // Kept in page memory only. New question or leaving the page clears it.
  const [history, setHistory] = useState<Turn[]>([]);
  const [tested, setTested] = useState("");
  const [planned, setPlanned] = useState<Listing | undefined>();
  const seq = useRef(0);
  const tr: Tr = (en, hi) => (lang === "hi" ? hi : en);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  function go(dest: View, listing?: Listing, designation = "") {
    seq.current++;
    setView(dest);
    setMenu(false);
    setInput("");
    setResult(null);
    setError(false);
    setBusy(false);
    setPrevious(null);
    setHistory([]);
    setPlanned(listing);
    setTested(designation);
    window.scrollTo(0, 0);
  }
  async function ask(text: string, context: Facts = {}, language = lang) {
    if (!text.trim()) return;
    // A language change repeats the current question, so it is not a new turn.
    if (previous && result && language === lang)
      setHistory([...history, { text: previous.text, answer: result }].slice(-10));
    const n = ++seq.current;
    setBusy(true);
    setView("home");
    setMenu(false);
    setError(false);
    setResult(null);
    setPrevious({ text, context });
    setInput("");
    window.scrollTo(0, 0);
    try {
      const response = await request<Answer>("ask", { text, language, context });
      if (n === seq.current) setResult(response);
    } catch {
      if (n === seq.current) setError(true);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  function changeLanguage() {
    const next = lang === "en" ? "hi" : "en";
    setLang(next);
    if (previous && view === "home") void ask(previous.text, previous.context, next);
  }
  const nav: [View, string][] = [
    ["home", tr("Assistant", "सहायक")],
    ["catalogue", tr("Standards", "मानक")],
    ["plan", tr("Certification", "प्रमाणन")],
    ["lab", tr("Testing labs", "परीक्षण लैब")],
    ["consumer", tr("Consumer help", "उपभोक्ता सहायता")],
    ["cases", tr("My cases", "मेरे केस")],
  ];
  const explore = [
    {
      name: tr("Find a standard", "मानक खोजें"),
      copy: tr("Look up an IS number, product or edition.", "IS नंबर, उत्पाद या संस्करण से खोजें।"),
      icon: BookOpen,
      color: "blue",
      action: "catalogue" as const,
    },
    {
      name: tr("Certification", "प्रमाणन"),
      copy: tr("Explore schemes and application steps.", "योजनाएँ और आवेदन के चरण देखें।"),
      icon: BadgeCheck,
      color: "green",
      action: "plan" as const,
    },
    {
      name: tr("Testing labs", "परीक्षण लैब"),
      copy: tr("Match a test to a laboratory’s scope.", "लैब में उपलब्ध परीक्षण जाँचें।"),
      icon: FlaskConical,
      color: "purple",
      action: "lab" as const,
    },
    {
      name: tr("Consumer help", "उपभोक्ता सहायता"),
      copy: tr("Check marks or prepare a complaint.", "चिह्न जाँचें या शिकायत की तैयारी करें।"),
      icon: UserRoundCheck,
      color: "orange",
      action: "consumer" as const,
    },
  ];
  const active = !!previous && view === "home";
  const composer = (
    <form
      className={"composer" + (active ? " follow" : "")}
      onSubmit={(e) => {
        e.preventDefault();
        void ask(input, result?.context);
      }}
    >
      <textarea
        maxLength={650}
        aria-label={tr("Ask BIS Connect", "प्रश्न पूछें")}
        rows={2}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!busy) void ask(input, result?.context);
          }
        }}
        placeholder={
          active
            ? tr("Ask a follow-up question…", "अगला प्रश्न पूछें…")
            : tr(
                "Ask about a product, an IS number or a BIS service…",
                "उत्पाद, IS नंबर या BIS सेवा के बारे में पूछें…",
              )
        }
      />
      <div className="composerFoot">
        <span>
          <ShieldCheck size={17} />
          {tr("Answers with official sources", "आधिकारिक स्रोतों के साथ उत्तर")}
        </span>
        <button
          aria-label={tr("Send question", "प्रश्न भेजें")}
          disabled={busy || !input.trim()}
          className="send"
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp size={23} />}
        </button>
      </div>
    </form>
  );
  return (
    <div className="shell">
      <header>
        <div className="wrap bar">
          <button aria-label="BIS Connect AI" onClick={() => go("home")}>
            <Logo />
          </button>
          <nav className={menu ? "open" : ""}>
            {nav.map(([k, label]) => (
              <button aria-current={view === k ? "page" : undefined} key={k} onClick={() => go(k)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <button className="lang" onClick={changeLanguage}>
              <Globe2 size={17} />
              {tr("हिन्दी", "English")}
            </button>
            <button
              className="hamburger"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        {view === "home" && !active ? (
          <>
            <div className="hero">
              <div className="wrap intro">
                <div className="eyebrow">
                  <Sparkles size={15} />
                  {tr("AI standards assistant", "एआई मानक सहायक")}
                </div>
                <h1>
                  {tr("Indian Standards, ", "भारतीय मानक, ")}
                  <em>{tr("simplified.", "आसान भाषा में।")}</em>
                </h1>
                <p>
                  {tr(
                    "Find standards, understand certification and get help with BIS services.",
                    "मानक खोजें, प्रमाणन समझें और BIS सेवाओं के बारे में जानें।",
                  )}
                </p>
                {composer}
                <div className="prompts">
                  <span>{tr("Try asking", "उदाहरण")}</span>
                  {[
                    tr("Wooden toy safety", "लकड़ी का खिलौना"),
                    tr("Bike helmet", "बाइक हेलमेट"),
                    tr("Two factories, one licence?", "दो कारखाने, एक लाइसेंस?"),
                    tr("Verify gold HUID", "सोने का HUID जाँचें"),
                  ].map((x) => (
                    <button key={x} onClick={() => ask(x)}>
                      {x}
                      <ArrowUpRight size={14} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <section className="wrap services">
              <div className="serviceHead">
                <h2>{tr("Explore services", "सेवाएँ देखें")}</h2>
                <button
                  onClick={() => ask(tr("Training and Standards Clubs", "प्रशिक्षण और मानक क्लब"))}
                >
                  {tr("Training & clubs", "प्रशिक्षण और क्लब")}
                  <ArrowRight size={16} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {explore.map(({ icon: Icon, name, copy, color, action }) => (
                  <button key={name} className="tile" onClick={() => go(action)}>
                    <span className={"tileIcon " + color}>
                      <Icon size={23} />
                    </span>
                    <ArrowUpRight className="tileArrow" size={19} />
                    <strong>{name}</strong>
                    <span>{copy}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : (
          <div className="workspace">
            <div className="workBar">
              <button className="link" onClick={() => go("home")}>
                <MessageSquarePlus size={17} />
                {tr("New question", "नया प्रश्न")}
              </button>
              {active && (
                <small>
                  {tr("Clear this session with New question", "नया प्रश्न चुनते ही सत्र मिट जाएगा")}
                </small>
              )}
            </div>
            {view === "catalogue" ? (
              <Catalogue tr={tr} />
            ) : view === "plan" ? (
              <Certification tr={tr} ask={(text) => ask(text)} initial={planned} />
            ) : view === "lab" ? (
              <LabsPanel key={tested} tr={tr} initial={tested} />
            ) : view === "cases" ? (
              <Cases tr={tr} ask={(text) => ask(text)} />
            ) : view === "consumer" ? (
              <Consumer tr={tr} ask={(x) => ask(x)} />
            ) : (
              <>
                {!!history.length && (
                  <section aria-label={tr("Earlier in this conversation", "इस बातचीत में पहले")}>
                    {history.map((turn) => (
                      <details key={turn.answer.id} className="turn">
                        <summary>
                          {turn.text}
                          <small>{turn.answer.title}</small>
                        </summary>
                        {turn.answer.blocks.map((block, i) => (
                          <div key={i} className="block">
                            <h3>{block.heading}</h3>
                            <p>{block.text}</p>
                            <div className="citations">
                              {block.sources.map((s) => (
                                <Source key={s.id + s.locator} value={s} tr={tr} />
                              ))}
                            </div>
                          </div>
                        ))}
                        {turn.answer.standards.map((s) => (
                          <Result key={s.id} item={s} tr={tr} />
                        ))}
                      </details>
                    ))}
                  </section>
                )}
                <div className="bubble">{previous?.text}</div>
                <section aria-live="polite" aria-busy={busy}>
                  {busy ? (
                    <p className="flex gap-3">
                      <LoaderCircle className="animate-spin" />
                      {tr("Checking sources…", "स्रोत जाँचे जा रहे हैं…")}
                    </p>
                  ) : error ? (
                    <button
                      className="link"
                      onClick={() => previous && ask(previous.text, previous.context)}
                    >
                      <RotateCcw size={17} />
                      {tr("Service unavailable. Retry", "सेवा उपलब्ध नहीं है। फिर प्रयास करें।")}
                    </button>
                  ) : (
                    result && (
                      <>
                        <div className="answerTag">
                          <Sparkles size={16} /> BIS Connect AI{" "}
                          <span>
                            {result.status === "limited"
                              ? tr("Limited evidence", "सीमित जानकारी")
                              : result.status === "clarify"
                                ? tr("Detail needed", "जानकारी चाहिए")
                                : tr("Guidance", "मार्गदर्शन")}
                          </span>
                        </div>
                        <h1>{result.title}</h1>
                        {result.retrieval && (
                          <div className="matchNote" role="status">
                            {result.retrieval.method === "exact"
                              ? tr("Exact reference", "सटीक संदर्भ")
                              : result.retrieval.method === "hybrid"
                                ? tr("Keyword and semantic search", "शब्द और अर्थ से खोज")
                                : result.retrieval.method === "semantic"
                                  ? tr("Semantic suggestion", "अर्थ आधारित सुझाव")
                                  : tr("Keyword search", "शब्दों से खोज")}
                            {" · "}
                            {result.retrieval.generation === "qwen"
                              ? tr("Local AI with checked citations", "स्रोतों के साथ स्थानीय एआई")
                              : result.retrieval.generation === "clarification"
                                ? tr("Confirm a match", "मिलान की पुष्टि करें")
                                : tr("Direct from the index", "सूची से प्राप्त")}
                          </div>
                        )}
                        {result.blocks.map((block, i) => (
                          <div key={i} className="block">
                            <h3>{block.heading}</h3>
                            <p>{block.text}</p>
                            <div className="citations">
                              {block.sources.map((s) => (
                                <Source key={s.id + s.locator} value={s} tr={tr} />
                              ))}
                            </div>
                          </div>
                        ))}
                        {result.standards.map((s) => (
                          <Result key={s.id} item={s} tr={tr} />
                        ))}
                        <div className="prompts followups">
                          {result.suggestions.map((s) => (
                            <button key={s} onClick={() => ask(s, result.context)}>
                              {s}
                              <ArrowRight size={15} />
                            </button>
                          ))}
                          {result.context.listing && (
                            <button onClick={() => go("plan", result.context.listing)}>
                              {tr("Plan certification", "प्रमाणन की योजना")}
                              <ArrowRight size={15} />
                            </button>
                          )}
                          {result.intent === "lab" && (
                            <button
                              onClick={() => go("lab", undefined, result.standards[0]?.designation)}
                            >
                              {tr("Open lab finder", "लैब खोजें")}
                              <ArrowRight size={15} />
                            </button>
                          )}
                        </div>
                        <AnswerTools key={"tools" + result.id} answer={result} tr={tr} />
                        {result.context.listing && (
                          <RelatedPanel
                            key={"related" + result.id}
                            listing={result.context.listing.id}
                            version={result.context.listing.version}
                            tr={tr}
                          />
                        )}
                        {result.context.listing && (
                          <CasePanel
                            key={"cases" + result.id}
                            answer={result}
                            tr={tr}
                            ask={(text) => ask(text)}
                          />
                        )}
                        <Feedback key={result.id} id={result.id} tr={tr} />
                      </>
                    )
                  )}
                </section>
                {composer}
                <small className="privacy">
                  <LockKeyhole size={13} />
                  {tr(
                    "Keep IDs, receipts and personal details out of chat.",
                    "नंबर, बिल या निजी जानकारी चैट में न डालें।",
                  )}
                </small>
              </>
            )}
          </div>
        )}
      </main>
      <footer>
        <div className="wrap">
          <span>
            <Landmark size={16} />
            {tr(
              "Independent pilot. Confirm decisions with BIS.",
              "स्वतंत्र परियोजना। निर्णय की पुष्टि BIS से करें।",
            )}
          </span>
          <div className="flex gap-6">
            <Scope tr={tr} />
            <Link href="/review">{tr("Source review", "स्रोत समीक्षा")}</Link>
            <a href="https://www.bis.gov.in/" target="_blank" rel="noreferrer">
              {tr("BIS website", "BIS वेबसाइट")}
              <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
