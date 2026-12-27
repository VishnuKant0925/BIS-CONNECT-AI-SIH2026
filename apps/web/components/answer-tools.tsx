"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Copy, Square, Volume2 } from "lucide-react";
import type { Answer } from "@bis/contracts";
import type { Tr } from "./shared";

function subscribe(update: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  window.speechSynthesis.addEventListener("voiceschanged", update);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
}
// Remote voices send the text to a third party. Offer voices installed on the device only.
function localVoice(language: string) {
  if (!("speechSynthesis" in window)) return undefined;
  const voices = window.speechSynthesis
    .getVoices()
    .filter((v) => v.localService && v.lang.toLowerCase().startsWith(language));
  return voices.find((v) => v.lang.toLowerCase().endsWith("in")) ?? voices[0];
}
export function AnswerTools({ answer, tr }: { answer: Answer; tr: Tr }) {
  const voice = useSyncExternalStore(
    subscribe,
    () => localVoice(answer.language)?.voiceURI,
    () => undefined,
  );
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState<"" | "done" | "failed">("");
  useEffect(
    () => () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );
  function listen() {
    window.speechSynthesis.cancel();
    if (speaking) {
      setSpeaking(false);
      return;
    }
    // Short utterances avoid the length cut-off in some browsers.
    const parts = [answer.title, ...answer.blocks.flatMap((b) => [b.heading, b.text])];
    parts.forEach((text, index) => {
      const line = new SpeechSynthesisUtterance(text);
      line.voice = localVoice(answer.language) ?? null;
      line.lang = answer.language === "hi" ? "hi-IN" : "en-IN";
      if (index === parts.length - 1) line.onend = () => setSpeaking(false);
      line.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(line);
    });
    setSpeaking(true);
  }
  async function copy() {
    const lines = [
      answer.title,
      ...answer.blocks.flatMap((b) => [
        "",
        b.heading,
        b.text,
        ...b.sources.map((s) => `${s.title} · ${s.locator} · ${s.checked} · ${s.url}`),
      ]),
      "",
      ...answer.standards.map((s) => `${s.designation} · ${s.title}`),
      tr(
        "Independent pilot. Confirm decisions with BIS.",
        "स्वतंत्र परियोजना। निर्णय की पुष्टि BIS से करें।",
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }
  return (
    <div className="feedback answerTools">
      {voice && (
        <button type="button" aria-pressed={speaking} onClick={listen}>
          {speaking ? <Square size={14} /> : <Volume2 size={15} />}
          {speaking ? tr("Stop", "रोकें") : tr("Listen", "सुनें")}
        </button>
      )}
      <button type="button" onClick={copy}>
        <Copy size={14} />
        {tr("Copy with sources", "स्रोतों सहित कॉपी करें")}
      </button>
      <span role="status">
        {copied === "done"
          ? tr("Copied", "कॉपी हो गया")
          : copied === "failed"
            ? tr("Could not copy", "कॉपी नहीं हुआ")
            : ""}
      </span>
    </div>
  );
}
