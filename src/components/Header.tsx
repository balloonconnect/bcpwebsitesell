"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import Navigation from "./Navigation";
import MobileMenu from "./MobileMenu";
import { site } from "@/data/catalog";
import { EASE } from "./AnimationWrapper";
import { LangSwitch, useLang } from "@/lib/i18n";

export default function Header() {
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  const hint = true; // the burger keeps animating whenever the menu is closed, so visitors always see there is a menu
  const reduce = useReducedMotion();
  const { t } = useLang();
  const path = usePathname();
  const onHome = path === "/";

  useEffect(() => setMenu(false), [path]);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [path]);
  const light = menu; // header sits on the burgundy menu → white text

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-500 ${light ? "text-paper" : "text-ink"} ${
          solid && !menu && !onHome ? "bg-paper/95" : ""
        }`}
      >
        {onHome && !menu && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(var(--header-h)+2.5rem)] bg-[linear-gradient(to_bottom,rgba(255,255,255,0.95)_0%,rgba(255,255,255,0.85)_45%,rgba(255,255,255,0)_100%)]" />
        )}
        <div className="grid h-[var(--header-h)] grid-cols-[1fr_auto] items-center gap-x-8 px-[var(--gutter)] xl:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]">
          <Link href="/" className="flex items-center gap-2.5 whitespace-nowrap font-display text-[clamp(1rem,0.9rem+0.45vw,1.35rem)] leading-none tracking-[-0.02em]" aria-label={`${t(site.artist)} — ${t("home")}`}>
            <Image src="/brand/bcp-logo-96.png" alt="" width={44} height={44} priority className="h-9 w-9 shrink-0 sm:h-11 sm:w-11" />
            <span className="hidden min-[400px]:inline">{site.artist}</span>
            <span className="min-[400px]:hidden">Balloon Connect</span>
          </Link>

          <Navigation />

          <div className="flex items-center justify-end gap-4 text-[12px] sm:gap-5 sm:text-[13px] xl:gap-7">
            <span className="hidden xl:inline-flex"><LangSwitch id="hdr-lang" /></span>
            <Link href="/contact/" className="btn-primary hidden !min-h-[40px] !px-5 xl:inline-flex">
              <span className="diamond diamond-pulse" />
              {t("Contact me")}
            </Link>
            <button
              className={`relative -mr-2 flex h-11 items-center gap-2.5 rounded-full border border-current px-3.5 xl:hidden ${menu ? "" : "bg-paper/90 shadow-[0_1px_8px_rgba(0,0,0,0.12)]"}`}
              onClick={() => setMenu((m) => !m)}
              aria-expanded={menu}
              aria-controls="mobile-menu"
              aria-label={menu ? t("Close menu") : t("Menu")}
              data-testid="menu-toggle"
            >
              {hint && !menu && !reduce && <span aria-hidden className="menu-hint-ring" data-testid="menu-hint" />}
              {!menu && <span className="text-[12px] font-medium uppercase tracking-[0.14em]" data-testid="menu-label">{t("Menu")}</span>}
              <span aria-hidden className="relative block h-4 w-5 shrink-0">
                {[0, 7, 14].map((y, i) => (
                  <motion.span
                    key={i}
                    className="absolute left-0 h-[2px] w-5 rounded-full bg-current"
                    style={{ top: y, originX: i === 1 ? 1 : 0 }}
                    animate={
                      menu
                        ? i === 1 ? { opacity: 0 } : { rotate: i === 0 ? 45 : -45, y: i === 0 ? 7 : -7, scaleX: 1 }
                        : hint && !reduce
                          ? { rotate: 0, y: 0, opacity: 1, scaleX: [1, 0.55, 1] }
                          : { rotate: 0, y: 0, opacity: 1, scaleX: 1 }
                    }
                    transition={
                      !menu && hint && !reduce
                        ? { duration: 0.9, ease: EASE, delay: i * 0.12, repeat: Infinity, repeatDelay: 2.2 }
                        : { duration: 0.4, ease: EASE }
                    }
                  />
                ))}
              </span>
            </button>
          </div>
        </div>
      </header>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />
    </>
  );
}
