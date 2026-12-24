"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { embedUrl, type PortfolioItem } from "@/data/portfolio";
import { T, useLang } from "@/lib/i18n";

/** Video lightbox. The player only loads when opened and never autoplays. */
export default function VideoPlayer({
  items,
  index,
  onClose,
  onIndex,
}: {
  items: PortfolioItem[];
  index: number | null;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const n = items.length;
  const open = index !== null;

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    document.body.classList.add("no-scroll");
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && n > 1) onIndex(((index ?? 0) + 1) % n);
      if (e.key === "ArrowLeft" && n > 1) onIndex(((index ?? 0) - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("no-scroll");
      prev?.focus?.();
    };
  }, [open, index, n, onClose, onIndex]);

  if (typeof document === "undefined") return null;
  const { t } = useLang();
  const it = index !== null ? items[index] : null;

  return createPortal(
    <AnimatePresence>
      {it && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={t(it.title)}
          className="fixed inset-0 z-[80] flex flex-col bg-[rgba(12,10,10,0.96)] text-white"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          data-testid="video-player"
        >
          <div className="flex items-center justify-between gap-4 px-[var(--gutter)] py-4">
            <p className="min-w-0 truncate text-[12px] uppercase tracking-label text-white/70">
              {index! + 1} / {n} <span className="mx-2 text-white/30">·</span> {t(it.title)}
            </p>
            <button ref={closeRef} onClick={onClose} aria-label={t("Close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 hover:bg-white hover:text-ink" data-testid="video-close">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6 sm:px-20" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="h-full max-h-[min(86vh,900px)] w-full max-w-[min(100%,calc((86vh)*0.56))] overflow-hidden rounded-[6px] bg-white">
              <iframe
                key={it.id}
                src={embedUrl(it.videoUrl!)}
                title={t(it.title)}
                className="h-full w-full"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                loading="lazy"
                data-testid="video-iframe"
              />
            </div>
            {n > 1 && (
              <>
                <button onClick={() => onIndex((index! - 1 + n) % n)} aria-label={t("Previous video")} className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white hover:text-ink sm:left-5">
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button onClick={() => onIndex((index! + 1) % n)} aria-label={t("Next video")} className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white hover:text-ink sm:right-5">
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
