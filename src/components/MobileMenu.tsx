"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { NAV, isActive } from "./Navigation";
import { EASE } from "./AnimationWrapper";
import { site, telLink, waLink } from "@/data/catalog";
import { LangSwitch, useLang } from "@/lib/i18n";

export default function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = usePathname();
  const { t } = useLang();

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const links = [...NAV, { href: "/contact/", label: "Contact me" }];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label={t("Menu")}
          className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-accent px-[var(--gutter)] pb-8 pt-[var(--header-h)] text-paper xl:hidden"
          // Opacity-only reveal: it runs on the GPU. The old circular clip-path repainted the whole page every frame and flickered on tablets.
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
          style={{ willChange: "opacity", transform: "translateZ(0)", backfaceVisibility: "hidden" }}
        >
          {/* concentric line art */}
          <svg aria-hidden className="pointer-events-none absolute transform-gpu -right-1/3 -top-1/4 h-[130vw] w-[130vw] opacity-[0.12]" viewBox="0 0 200 200">
            {Array.from({ length: 9 }).map((_, i) => (
              <circle key={i} cx="100" cy="100" r={20 + i * 10} fill="none" stroke="#fff" strokeWidth=".4" />
            ))}
          </svg>

          <ul className="relative my-auto flex flex-col items-center gap-0.5 text-center">
            {links.map((l, i) => {
              const active = isActive(path, l.href);
              return (
                <li key={l.href} className="overflow-hidden">
                  <motion.div initial={{ y: "105%" }} animate={{ y: 0 }} exit={{ y: "105%" }} transition={{ duration: 0.8, delay: 0.12 + i * 0.06, ease: EASE }}>
                    <Link href={l.href} onClick={onClose} aria-current={active ? "page" : undefined} className={`block py-2 font-display text-[clamp(1.5rem,6.6vw,1.9rem)] font-normal leading-tight tracking-[-0.01em] ${active ? "underline decoration-paper/60 decoration-1 underline-offset-[6px]" : ""}`}>
                      {t(l.label)}
                    </Link>
                  </motion.div>
                </li>
              );
            })}
          </ul>

          <motion.div className="relative" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.45 } }} exit={{ opacity: 0 }}>
            <div className="mb-5 flex justify-center"><LangSwitch tone="light" id="menu-lang" /></div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-paper/20 pt-5 text-sm">
              <a href={waLink()} target="_blank" rel="noreferrer">{t("WhatsApp")}</a>
              <a href={telLink}>{site.phone}</a>
              <a href={site.instagram} target="_blank" rel="noreferrer">{t("Instagram")}</a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
