"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { footerLinks, site, telLink, waLink } from "@/data/catalog";
import Social from "./Social";
import { openCookieSettings } from "./CookieBanner";
import { useLang } from "@/lib/i18n";

/** Announcement + utility links + social. Used at the bottom of every page and overlaid on the home photo wall. */
export function FooterContent({ overlay = false }: { overlay?: boolean }) {
  const { t } = useLang();
  return (
    <div className={`flex gap-6 md:flex-row md:items-end md:justify-between ${overlay ? "items-end justify-between" : "flex-col"}`}>
      <div>
        <p className="flex max-w-[34ch] items-start gap-3 text-[12px] uppercase leading-relaxed tracking-label sm:text-[13px]" data-testid="announcement">
          <span className="diamond diamond-pulse mt-[0.55em]" />
          {t(site.announcement)}
        </p>
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[11px] uppercase tracking-label">
          {footerLinks.map((l) => (
            <li key={l.href}><Link href={l.href} className="link-underline">{t(l.label)}</Link></li>
          ))}
          <li><button onClick={openCookieSettings} className="link-underline uppercase tracking-label">{t("Cookie settings")}</button></li>
        </ul>
        <p className="mt-3 text-[11px] uppercase tracking-label text-mute" data-testid="msme">MSME: {site.msme}</p>
      </div>
      <Social stack={overlay} />
    </div>
  );
}

export default function Footer() {
  const path = usePathname();
  const { t } = useLang();
  if (path === "/") return null; // home shows the footer as an overlay on the artwall
  return (
    <footer className="mt-32 border-t border-line px-[var(--gutter)] py-10">
      <FooterContent />
      <address className="mt-8 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-[13px] not-italic" data-testid="footer-contact">
        <span className="font-medium">{site.artist}</span>
        <a href={telLink} className="link-underline">{site.phone}</a>
        <a href={waLink()} target="_blank" rel="noreferrer" className="link-underline">{t("WhatsApp")}</a>
        <a href={`mailto:${site.email}`} className="link-underline">{site.email}</a>
        <a href={site.instagram} target="_blank" rel="noreferrer" className="link-underline">{site.instagramHandle}</a>
      </address>
      <p className="mt-4 text-[11px] text-mute">© {new Date().getFullYear()} {site.artist}. {t("Serving {x}.").replace("{x}", t(site.serviceText))}</p>
    </footer>
  );
}
