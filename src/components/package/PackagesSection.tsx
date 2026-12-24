"use client";

import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Reveal } from "@/components/AnimationWrapper";
import { catalogue, eventLabel, type PackageConcept } from "@/data/pricing";
import { formatINR } from "@/lib/package/engine";
import { OPEN_CHAT_EVENT } from "@/components/chat/ChatButton";
import { SectionHeading } from "./ui";
import { T, useLang } from "@/lib/i18n";
import { useLivePackages } from "@/lib/package/live";

export const TBC = "Confirmed in your quote";
export const photoSrc = (id: string) => `/portfolio/bcp-ig-${id}.webp`;
export const priceLabel = (p: PackageConcept) => (p.startingPrice === null ? "Request a Custom Quote" : `${formatINR(p.startingPrice)} only`);

function PackageCard({ pkg, index }: { pkg: PackageConcept; index: number }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);

  // the chat assistant takes over: it starts a plan for this package's events, then prices it and offers the quotation
  const customize = () =>
    window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { plan: true, seed: pkg.events.map((e) => eventLabel(e)).join(", "), label: pkg.name } }));
  const row = (label: string, value?: string) => (
    <div className="flex justify-between gap-4 border-t border-line py-2.5 text-[13px]"><dt className="text-mute">{t(label)}</dt><dd className="text-right">{value ? t(value) : <span className="text-mute">{t(TBC)}</span>}</dd></div>
  );

  return (
    <Reveal delay={(index % 3) * 0.07}>
      <article className="flex h-full flex-col overflow-hidden rounded-[10px] border border-line bg-white transition-shadow duration-500 hover:shadow-[0_28px_60px_-36px_rgba(0,0,0,0.4)]" data-testid="package-card">
        <div className="relative aspect-[4/3] overflow-hidden bg-bone">
          {pkg.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pkg.image} alt={`${pkg.name} — photograph by Balloon Connect Photography`} loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-soft hover:scale-[1.04]" data-testid="package-image" />
          ) : (
            <Image src={photoSrc(pkg.photo)} alt={`${pkg.name} — sample photograph by Balloon Connect Photography`} fill sizes="(min-width:1024px) 31vw, (min-width:640px) 47vw, 92vw" className="object-cover transition-transform duration-[1.2s] ease-soft hover:scale-[1.04]" />
          )}
          <span className="absolute left-3 top-3 rounded-full bg-white/92 px-3 py-1 text-[11px] uppercase tracking-label">{String(index + 1).padStart(2, "0")} · {t(pkg.category)}</span>
          {pkg.badge && pkg.startingPrice !== null && <span className="absolute right-3 top-3 rounded-full bg-flame px-3 py-1 text-[11px] uppercase tracking-label text-white">{t(pkg.badge)}</span>}
        </div>
        <div className="flex flex-1 flex-col p-5">
          <h3 className="font-display text-[1.5rem] leading-tight">{t(pkg.name)}</h3>
          <p className="mt-2 text-[14px] leading-relaxed text-mute">{t(pkg.blurb)}</p>
          <p className="mt-4 font-medium" data-testid="package-price">{pkg.startingPrice === null ? t("Request a Custom Quote") : t("{p} only").replace("{p}", formatINR(pkg.startingPrice))}</p>

          {open && (
            <dl className="mt-4" data-testid="package-details">
              {row("Event category", pkg.events.map((e) => t(eventLabel(e))).join(" + "))}
              {pkg.groups ? pkg.groups.map((g) => (
                <div key={g.title} className="border-t border-line py-2.5 text-[13px]" data-testid="package-group">
                  <dt className="mb-1.5 text-[11px] uppercase tracking-label text-flame-strong">{t(g.title)}</dt>
                  <dd><ul className="space-y-1">{g.items.map((it) => <li key={it} className="flex gap-2"><span className="diamond mt-[7px] shrink-0" aria-hidden />{t(it)}</li>)}</ul></dd>
                </div>
              )) : row("Included services", pkg.included?.map((x) => t(x)).join(", "))}
              {!pkg.groups && row("Photographers / videographers", pkg.crew)}
              {!pkg.groups && row("Coverage duration", pkg.coverage)}
              {!pkg.groups && row("Album", pkg.album)}
              {!pkg.groups && row("Video deliverables", pkg.video)}
              {pkg.addOns.some((id) => catalogue.services.some((x) => x.id === id)) && <div className="border-t border-line py-2.5 text-[13px]">
                <dt className="mb-1.5 text-mute">{t("Optional add-ons")}</dt>
                <dd>
                  <ul className="space-y-1">
                    {pkg.addOns.map((id) => {
                      const s = catalogue.services.find((x) => x.id === id);
                      return s ? <li key={id}>{t(s.name)}</li> : null;
                    })}
                  </ul>
                </dd>
              </div>}
              <p className="border-t border-line pt-2.5 text-[12px] text-mute">{t(pkg.startingPrice === null ? "Inclusions and pricing for this package are confirmed in your quote. Customize it to build your own." : "Package as advertised by BCP. Dates are confirmed after availability is checked. Customize it to adjust.")}</p>
            </dl>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-ghost !min-h-[44px] !px-4" data-testid="package-details-btn">
              {t(open ? "Hide Details" : "View Details")}<ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            <button onClick={customize} className="btn-primary !min-h-[44px] !px-4" data-testid="package-customize">{t("Customize Package")}</button>
          </div>
        </div>
      </article>
    </Reveal>
  );
}

export function PackagesSection() {
  const { t } = useLang();
  const packages = useLivePackages();
  return (
    <section aria-labelledby="packages-h" data-testid="packages-section">
      <SectionHeading eyebrow="Our packages" title="Pick a package, then make it yours">
        Each package is a starting point — tap Customize and the chat assistant will tailor it to your event and give you a quotation.
      </SectionHeading>
      <h2 id="packages-h" className="sr-only">{t("Packages")}</h2>
      <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {packages.map((p, i) => (
          <PackageCard key={p.id} pkg={p} index={i} />
        ))}
      </div>
    </section>
  );
}
