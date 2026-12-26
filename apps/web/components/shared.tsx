import type { Evidence, Standard } from "@bis/contracts";
import { ArrowUpRight, BookOpen, ExternalLink } from "lucide-react";
export type Tr = (en: string, hi: string) => string;
export async function request<T>(path: string, body?: unknown, key?: string): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: "Bearer " + key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.status === 204 ? (undefined as T) : response.json();
}
export function Source({ value, tr }: { value: Evidence; tr: Tr }) {
  return (
    <a className="source" href={value.url} rel="noopener noreferrer" target="_blank">
      <ExternalLink size={14} />
      <span>
        {value.title} · {value.locator}
        <small>
          {tr("Source checked", "स्रोत जाँच")} {value.checked}
        </small>
      </span>
    </a>
  );
}
export function Result({ item, tr }: { item: Standard; tr: Tr }) {
  return (
    <a className="result" href={item.source.url} target="_blank" rel="noopener noreferrer">
      <BookOpen size={20} />
      <span>
        <strong>{item.designation}</strong>
        {item.title}
        <small>
          {item.source.title} · {item.source.locator} · {tr("Checked", "जाँच")} {item.source.checked}
        </small>
      </span>
      <ArrowUpRight size={18} />
    </a>
  );
}
export function Logo() {
  return (
    <span className="logo">
      <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden>
        <rect width="48" height="48" rx="14" fill="#204ed6" />
        <path
          fill="none"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m10 24 10 10 18-20M11 13l9 9 6-6"
        />
      </svg>
      BIS Connect <span>AI</span>
    </span>
  );
}
