"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PortfolioItem } from "@/data/portfolio";
import { T, useLang } from "@/lib/i18n";

/** Full-screen photo viewer: prev/next and close icons, ← → Esc keys, swipe on touch, focus kept inside. */
export default function GalleryLightbox({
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
  const open = index !== null;
  const [dir, setDir] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const n = items.length;

  const go = useCallback(
    (d: number) => {
      if (index === null || n < 2) return;
      setDir(d);
      onIndex((index + d + n) % n);
    },
    [index, n, onIndex],
  );

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.classList.add("no-scroll");
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Tab" && dialogRef.current) {
        const f = dialogRef.current.querySelectorAll<HTMLElement>("button");
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("no-scroll");
      prevFocus?.focus?.();
    };
  }, [open, go, onClose]);

  // preload neighbours
  useEffect(() => {
    if (index === null) return;
    [index + 1, index - 1].forEach((k) => {
      const it = items[(k + n) % n];
      if (it?.image) { const im = new window.Image(); im.src = it.image; }
    });
  }, [index, items, n]);

  if (typeof document === "undefined") return null;
  const { t } = useLang();
  const item = index !== null ? items[index] : null;

  return createPortal(
    <AnimatePresence>
      {open && item && (
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("Photo viewer")}
          className="fixed inset-0 z-[80] flex flex-col bg-[rgba(12,10,10,0.96)] text-white"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          data-testid="lightbox"
          onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const dx = e.changedTouches[0].clientX - touch.current.x;
            const dy = e.changedTouches[0].clientY - touch.current.y;
            touch.current = null;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
            else if (dy > 90) onClose();
          }}
        >
          <div className="flex items-center justify-between px-[var(--gutter)] py-4">
            <p className="text-[12px] uppercase tracking-label text-white/70" data-testid="lightbox-counter">
              {index! + 1} / {n} <span className="mx-2 text-white/30">·</span> {t(item.subcategory)}
            </p>
            <button
              ref={closeRef}
              onClick={onClose}
              aria-label={t("Close")}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 transition-colors hover:bg-white hover:text-ink"
              data-testid="lightbox-close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-20" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <AnimatePresence initial={false} mode="popLayout" custom={dir}>
              <motion.img
                key={item.id}
                src={item.image}
                alt={item.alt}
                custom={dir}
                initial={{ opacity: 0, x: dir * 60 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir * -60 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="max-h-full max-w-full select-none rounded-[3px] object-contain"
                draggable={false}
                data-testid="lightbox-image"
              />
            </AnimatePresence>

            {n > 1 && (
              <>
                <button
                  onClick={() => go(-1)}
                  aria-label={t("Previous photo")}
                  className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 backdrop-blur transition-colors hover:bg-white hover:text-ink sm:left-5"
                  data-testid="lightbox-prev"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  onClick={() => go(1)}
                  aria-label={t("Next photo")}
                  className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 backdrop-blur transition-colors hover:bg-white hover:text-ink sm:right-5"
                  data-testid="lightbox-next"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
          <p className="pb-5 text-center text-[11px] uppercase tracking-label text-white/40 sm:hidden"><T>Swipe to browse</T></p>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
