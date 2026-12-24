import Link from "next/link";
import { Instagram, MessageCircle } from "lucide-react";
import { Reveal } from "@/components/AnimationWrapper";
import { site, waLink } from "@/data/catalog";
import { T, useLang } from "@/lib/i18n";

export default function PortfolioCTA() {
  return (
    <section className="bg-bone px-[var(--gutter)] py-20 text-center md:py-28" data-testid="portfolio-cta">
      <Reveal>
        <span className="diamond diamond-pulse" />
        <h2 className="display-m mx-auto mt-6 max-w-[18ch] font-display"><T>YOUR STORY DESERVES TO BE CAPTURED.</T></h2>
        <p className="mx-auto mt-6 max-w-[52ch] text-[15px] leading-relaxed text-mute">
          <T>From your wedding day to your little one's first milestones, let us turn your beautiful moments into memories that last forever.</T>
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a href={waLink("Hi Balloon Connect Photography, I'd like to book a photoshoot.")} target="_blank" rel="noopener noreferrer" className="btn-accent w-full sm:w-auto" data-testid="cta-book">
            <span className="diamond" /><T>Book Your Photoshoot</T>
          </a>
          <Link href="/contact/" className="btn-ghost !min-h-[56px] w-full !px-9 sm:w-auto" data-testid="cta-contact"><T>Contact Us</T></Link>
        </div>
        <div className="mt-10 flex flex-col items-center justify-center gap-4 text-[14px] sm:flex-row sm:gap-10">
          <a href={waLink()} target="_blank" rel="noopener noreferrer" className="link-underline inline-flex items-center gap-2" data-testid="cta-whatsapp">
            <MessageCircle className="h-4 w-4" />WhatsApp {site.phone}
          </a>
          <a href={site.instagram} target="_blank" rel="noopener noreferrer" className="link-underline inline-flex items-center gap-2" data-testid="cta-instagram">
            <Instagram className="h-4 w-4" />{site.instagramHandle}
          </a>
        </div>
      </Reveal>
    </section>
  );
}
