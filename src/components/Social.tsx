"use client";

import { site, waLink } from "@/data/catalog";
import ChatButton from "./chat/ChatButton";
import { T } from "@/lib/i18n";

const Insta = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);
const WhatsApp = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden>
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.2-.2-.4-.3Z" />
  </svg>
);

/** "Follow my work" + round icon buttons (reference footer pattern). */
export default function Social({ label = true, stack = false }: { label?: boolean; stack?: boolean }) {
  const btn =
    "grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-paper transition-colors duration-300 hover:border-ink hover:bg-ink hover:text-paper";
  return (
    <div className={`flex items-center gap-3 ${stack ? "flex-col md:flex-row" : ""}`}>
      {label && <span className={`mr-2 text-[11px] uppercase tracking-label text-mute ${stack ? "hidden md:inline" : ""}`}><T>Follow my work</T></span>}
      <a href={site.instagram} target="_blank" rel="noreferrer" aria-label={`Instagram ${site.instagramHandle}`} className={btn}><Insta /></a>
      <a href={waLink()} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${site.phone}`} className={btn}><WhatsApp /></a>
      {stack && <ChatButton />}
    </div>
  );
}
