"use client";

import { Sparkles } from "lucide-react";
import { useLang } from "@/lib/i18n";

export const OPEN_CHAT_EVENT = "bcp:open-chat";

/** Round AI-sparkle button; opens the floating assistant. Same size as the social buttons beside it. */
export default function ChatButton({ className = "" }: { className?: string }) {
  const { t } = useLang();
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_CHAT_EVENT))}
      aria-label={t("Chat with the BCP assistant")}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full bg-flame text-white transition-transform duration-300 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
      data-testid="chat-social"
    >
      <Sparkles className="h-[18px] w-[18px]" aria-hidden />
    </button>
  );
}
