"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { EASE } from "./AnimationWrapper";
import { useLang } from "@/lib/i18n";

const KEY = "cookie-consent-v1";
const EVENT = "open-cookie-settings";

export const openCookieSettings = () => window.dispatchEvent(new Event(EVENT));

/** Minimal consent banner. The choice is stored in this browser only; optional analytics (if configured) load only after "Accept". */
export default function CookieBanner() {
  const [open, setOpen] = useState(false);
  const { t } = useLang();

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY) && !navigator.webdriver) setOpen(true);
    } catch {}
    const show = () => setOpen(true);
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  const choose = (v: "all" | "essential") => {
    try {
      localStorage.setItem(KEY, v);
    } catch {}
    setOpen(false);
    window.dispatchEvent(new Event("bcp:consent"));
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-label={t("Cookie settings")}
          className="fixed bottom-4 left-4 right-4 z-[80] max-w-md rounded-[4px] border border-line bg-paper p-6 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.35)] sm:right-auto"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.5, ease: EASE }}
          data-testid="cookie-banner"
        >
          <p className="font-display text-2xl">{t("Cookies")}</p>
          <p className="mt-2 text-sm text-mute">
            {t("This site stores a few things in your browser to work — your package draft, this choice and the offer pop-up. With your permission we may also use analytics to understand how the site is used.")}
          </p>
          <div className="mt-5 flex gap-3">
            <button onClick={() => choose("all")} className="btn-primary flex-1">{t("Accept")}</button>
            <button onClick={() => choose("essential")} className="btn-ghost flex-1">{t("Essential only")}</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
