"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { TA as TA0 } from "./i18n-ta";
import { TA_PAGES } from "./i18n-ta-pages";
import { TA_APP } from "./i18n-ta-app";
import { TA_CHAT, translateDynamic } from "./i18n-chat";

const TA: Record<string, string> = { ...TA0, ...TA_PAGES, ...TA_APP, ...TA_CHAT };

export type Lang = "en" | "ta";
const KEY = "bcp-lang";

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (en: string) => string };
const LangContext = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (s) => s });

/** Server and first paint are always English (static export); the saved choice is applied right after hydration. */
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "ta" || saved === "en") setLangState(saved);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {}
  }, []);

  const t = useCallback((en: string) => (lang === "ta" ? TA[en] ?? translateDynamic(en, TA) ?? en : en), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Fills {tokens} in an already-translated string; token values may be React nodes (e.g. <em>). */
export function fillTokens(text: string, v?: Record<string, React.ReactNode>): React.ReactNode {
  if (!v) return text;
  const parts = text.split(/(\{\w+\})/g);
  return parts.map((p, i) => {
    const m = /^\{(\w+)\}$/.exec(p);
    return m && m[1] in v ? <span key={i} style={{ display: "contents" }}>{v[m[1]]}</span> : p;
  });
}

/** Inline translation of a plain English string: <T>Home</T>. Unknown strings fall back to English.
 *  Use {tokens} + v={{token: value}} for dynamic parts. */
export function T({ children, v }: { children: string; v?: Record<string, React.ReactNode> }) {
  return <>{fillTokens(useLang().t(children), v)}</>;
}

/** EN | தமிழ் switch. `tone="light"` is for the dark mobile menu. */
export function LangSwitch({ tone = "dark", id = "lang" }: { tone?: "dark" | "light"; id?: string }) {
  const { lang, setLang } = useLang();
  const on = tone === "light" ? "bg-paper text-accent" : "bg-ink text-paper";
  const off = tone === "light" ? "text-paper" : "text-ink";
  const ring = tone === "light" ? "border-paper/40" : "border-ink/30";
  const opt = (l: Lang, label: string, name: string) => (
    <button
      type="button"
      onClick={() => setLang(l)}
      aria-pressed={lang === l}
      aria-label={name}
      lang={l}
      data-testid={`${id}-${l}`}
      className={`min-h-[36px] min-w-[44px] rounded-full px-3 text-[13px] font-medium transition-colors ${lang === l ? on : off}`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Language / மொழி" className={`inline-flex items-center gap-0.5 rounded-full border p-0.5 ${ring}`} data-testid={`${id}-switch`}>
      {opt("en", "EN", "English")}
      {opt("ta", "தமிழ்", "தமிழ்")}
    </div>
  );
}
