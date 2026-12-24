"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { computeQuote, type Quote } from "./engine";
import { emptyRequirements, type Requirements } from "./parse";
import type { Recommendation, RecItem } from "./recommend";
import { emptyState, type PackageState } from "./types";

export interface ChatMessage {
  id: number;
  from: "bot" | "user";
  text: string;
}
export type Slot = "events" | "dates" | "times" | "venue" | "budget" | "style" | "medium" | "albums" | "addons" | "notes";

export interface AssistantState {
  messages: ChatMessage[];
  req: Requirements;
  done: Slot[];
  expecting: Slot | null;
  rec: Recommendation | null;
  /** items currently accepted by the customer (editable) */
  items: RecItem[];
  removed: string[];
  applied: string[];
}

export const initialAssistant = (): AssistantState => ({ messages: [], req: emptyRequirements(), done: [], expecting: null, rec: null, items: [], removed: [], applied: [] });

interface Ctx {
  state: PackageState;
  update: (fn: (s: PackageState) => PackageState) => void;
  replace: (s: PackageState) => void;
  reset: () => void;
  quote: Quote;
  /** Name and mobile number the visitor gave at the start of the chat (saved in this browser only). */
  contact: ChatContact | null;
  setContact: (c: ChatContact | null) => void;
  assistant: AssistantState;
  setAssistant: (fn: (a: AssistantState) => AssistantState) => void;
  ready: boolean;
}

export interface ChatContact {
  name: string;
  /** 10-digit Indian mobile number */
  mobile: string;
}

const C = createContext<Ctx | null>(null);
const KEY = "bcp-package-v1";
const CONTACT_KEY = "bcp-chat-contact-v1";

export function PackageProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PackageState>(emptyState);
  const [assistant, setAssistantRaw] = useState<AssistantState>(initialAssistant);
  const [contact, setContactRaw] = useState<ChatContact | null>(null);
  const [ready, setReady] = useState(false);

  // restore the saved package and chat contact
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { state?: PackageState };
        if (saved.state && Array.isArray(saved.state.events)) setState({ ...emptyState(), ...saved.state });
      }
      const c = JSON.parse(localStorage.getItem(CONTACT_KEY) || "null") as ChatContact | null;
      if (c && c.name && /^\d{10}$/.test(c.mobile)) setContactRaw(c);
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ state }));
    } catch {}
  }, [state, ready]);

  const value = useMemo<Ctx>(
    () => ({
      state,
      update: (fn) => setState((s) => fn(s)),
      replace: setState,
      reset: () => {
        setState(emptyState());
        setAssistantRaw(initialAssistant());
      },
      quote: computeQuote(state),
      contact,
      setContact: (c) => {
        setContactRaw(c);
        try {
          if (c) localStorage.setItem(CONTACT_KEY, JSON.stringify(c));
          else localStorage.removeItem(CONTACT_KEY);
        } catch {}
      },
      assistant,
      setAssistant: (fn) => setAssistantRaw((a) => fn(a)),
      ready,
    }),
    [state, contact, assistant, ready],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}

export const usePackage = () => {
  const c = useContext(C);
  if (!c) throw new Error("usePackage must be used inside PackageProvider");
  return c;
};
