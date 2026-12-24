"use client";

import { useEffect } from "react";

const GA = process.env.NEXT_PUBLIC_GA_ID || "";
const PIXEL = process.env.NEXT_PUBLIC_META_PIXEL_ID || "";

function load(src: string, id: string) {
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.id = id;
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/**
 * Inert until the owner sets NEXT_PUBLIC_GA_ID and/or NEXT_PUBLIC_META_PIXEL_ID at build time.
 * Even then it loads only after the visitor chose "Accept" in the cookie banner.
 */
export default function Analytics() {
  useEffect(() => {
    if (!GA && !PIXEL) return;
    const run = () => {
      let consent = "";
      try {
        consent = localStorage.getItem("cookie-consent-v1") || "";
      } catch {}
      if (consent !== "all") return;
      const w = window as unknown as Record<string, unknown> & { dataLayer?: unknown[] };
      if (GA) {
        w.dataLayer = w.dataLayer || [];
        const gtag = (...a: unknown[]) => w.dataLayer!.push(a);
        gtag("js", new Date());
        gtag("config", GA);
        load(`https://www.googletagmanager.com/gtag/js?id=${GA}`, "ga-script");
      }
      if (PIXEL) {
        load("https://connect.facebook.net/en_US/fbevents.js", "fb-script");
        const q: unknown[] = [];
        const fbq = ((...a: unknown[]) => q.push(a)) as unknown as Record<string, unknown>;
        w.fbq = fbq;
        (w.fbq as (...a: unknown[]) => void)("init", PIXEL);
        (w.fbq as (...a: unknown[]) => void)("track", "PageView");
      }
    };
    run();
    window.addEventListener("bcp:consent", run);
    return () => window.removeEventListener("bcp:consent", run);
  }, []);
  return null;
}
