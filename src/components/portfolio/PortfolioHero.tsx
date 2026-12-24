import Image from "next/image";
import { Reveal, SplitText } from "@/components/AnimationWrapper";
import { heroPhotos } from "@/data/portfolio";
import { T, useLang } from "@/lib/i18n";

/** Collections hero — editorial heading plus a full-width strip of real BCP photographs. */
export default function PortfolioHero() {
  const [a, b, c, d, e] = heroPhotos;
  return (
    <section className="px-[var(--gutter)] pt-[calc(var(--header-h)+3rem)]" data-testid="portfolio-hero">
      <div className="grid items-end gap-8 border-b border-line pb-10 md:grid-cols-[1fr_minmax(0,44ch)]">
        <div>
          <p className="eyebrow flex items-center gap-3"><span className="diamond" /><T>Portfolio</T></p>
          <h1 className="display-xl mt-4 font-display">
            <SplitText text="OUR WORK" />
          </h1>
          <Reveal delay={0.15}>
            <p className="mt-4 font-display text-[clamp(1.35rem,1.1rem+1vw,2rem)] italic"><T>Stories captured. Memories preserved.</T></p>
          </Reveal>
        </div>
        <Reveal delay={0.25}>
          <p className="text-[15px] leading-relaxed text-mute">
            <T>Every photograph tells a story. Explore our collection of weddings, maternity moments, baby portraits, celebrations and creative photography.</T>
          </p>
          <a href="#collections" className="btn-primary mt-6" data-testid="explore-collections">
            <span className="diamond" /><T>Explore Collections</T>
          </a>
        </Reveal>
      </div>

      {/* Editorial strip — 5 real photographs at their own aspect ratio (nothing cropped); 3 on phones */}
      <div className="mt-[var(--gutter)] flex items-start gap-2 sm:gap-3" data-testid="hero-strip">
        {[a, b, c, d, e].map((p, i) =>
          p ? (
            <div key={p.id} className={`min-w-0 ${i > 2 ? "hidden md:block" : ""}`} style={{ flex: `${(p.width ?? 4) / (p.height ?? 5)} 1 0` }}>
              <div className="relative w-full" style={{ aspectRatio: `${p.width ?? 4} / ${p.height ?? 5}` }}>
                <Reveal delay={0.1 * i} y={40} className="absolute inset-0 overflow-hidden rounded-[4px] bg-bone">
                  <Image src={p.image} alt={p.alt} fill priority={i < 3} sizes="(min-width:768px) 22vw, 33vw" className="object-cover" />
                </Reveal>
              </div>
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
