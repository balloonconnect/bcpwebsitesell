"use client";

import Image from "next/image";
import { Reveal, SplitText } from "@/components/AnimationWrapper";
import { PackagesSection, photoSrc } from "./PackagesSection";
import { OPEN_CHAT_EVENT } from "@/components/chat/ChatButton";
import { T, useLang } from "@/lib/i18n";

const COLLAGE = [
  { id: "DWiBQFWkn5V", label: "Wedding", cls: "col-span-2 row-span-2" },
  { id: "Da9KGSNSpnm", label: "Maternity", cls: "row-span-2" },
  { id: "DWgiKKyEqMA", label: "Candid", cls: "" },
  { id: "DSMFI-Gkos2", label: "Baby", cls: "" },
  { id: "DUR6UMnkm2g", label: "Family", cls: "" },
];

function Hero() {
  const { t } = useLang();
  return (
    <section className="px-[var(--gutter)] pt-[calc(var(--header-h)+3rem)]" data-testid="package-hero">
      <div className="grid items-end gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="eyebrow flex items-center gap-3"><span className="diamond" /><T>Build Your Package</T></p>
          <h1 className="display-l mt-4 font-display">
            <SplitText text="Your Moments. Your Package. Your Choice." />
          </h1>
          <Reveal delay={0.2}>
            <p className="mt-6 max-w-[48ch] text-[clamp(1rem,0.95rem+0.3vw,1.2rem)] leading-relaxed text-mute">
              <T>Every celebration is unique. Chat with our assistant to build a photography package that matches your event, style and budget — and get your quotation instantly.</T>
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="btn-primary" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { plan: true } }))} data-testid="hero-build"><T>Build My Package</T></button>
              <button className="btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { plan: true } }))} data-testid="hero-ai"><T>Get AI Suggestions</T></button>
            </div>
          </Reveal>
        </div>
        <div className="grid h-[clamp(300px,42vw,520px)] grid-cols-3 grid-rows-3 gap-2 sm:gap-3" aria-label={t("Sample photographs")}>
          {COLLAGE.map((c, i) => (
            <Reveal key={c.id} delay={0.08 * i} y={30} className={`relative overflow-hidden rounded-[8px] bg-bone ${c.cls || ""}`}>
              <Image src={photoSrc(c.id)} alt={`${c.label} photography by Balloon Connect Photography`} fill priority={i < 3} sizes="(min-width:1024px) 22vw, 45vw" className="object-cover" />
              <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] uppercase tracking-label"><T>{c.label}</T></span>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Inner() {
  return (
    <div className="bg-paper" data-testid="package-page">
      <Hero />
      <div className="mx-auto mt-12 max-w-site border-t border-line px-[var(--gutter)] py-12 md:py-16">
        <PackagesSection />
      </div>
    </div>
  );
}

export default function PackageExperience() {
  return <Inner />;
}
