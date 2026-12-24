import Artwall from "@/components/Artwall";
import Wordmark from "@/components/Wordmark";
import { FooterContent } from "@/components/Footer";
import { site } from "@/data/catalog";
import { T } from "@/lib/i18n";

export default function Home() {
  return (
    <>
      <Artwall />

      {/* centred title */}
      <div className="pointer-events-none fixed inset-0 z-30 grid place-items-center px-6 text-center">
        {/* Translucent panel keeps the title readable over any artwork:
            #111 text on ≥88% white gives a contrast ratio well above WCAG AA (4.5:1) and AAA (7:1). */}
        <div className="snap-frame flex flex-col items-center rounded-xl bg-white/[0.88] px-6 py-6 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.35)] backdrop-blur-md sm:px-12 sm:py-9" data-testid="home-title">
          <span className="snap-corner tl text-ink" aria-hidden /><span className="snap-corner tr text-ink" aria-hidden /><span className="snap-corner bl text-ink" aria-hidden /><span className="snap-corner br text-ink" aria-hidden />
          <span className="snap-rec" aria-hidden /><span className="snap-flash" aria-hidden />
          <h1 className="font-display max-w-[16ch] text-[clamp(2.4rem,1.1rem+5vw,5.25rem)] font-bold leading-[0.98] tracking-[-0.025em] text-ink">
            <Wordmark text={site.artist} />
          </h1>
          <p className="mt-4 text-[12px] font-semibold uppercase leading-relaxed tracking-wide text-ink sm:text-[13px]" data-testid="home-tagline">
            {/* phones: "Photography by" / "Vignesh Kannan" on two lines */}
            <T>{site.tagline.replace(/\s+Vignesh Kannan$/, "")}</T>
            <br className="sm:hidden" />
            <span className="hidden sm:inline"> </span>
            <T>{site.tagline.match(/Vignesh Kannan$/)?.[0] ?? ""}</T>
          </p>
        </div>
      </div>

      {/* announcement, utility links and socials over the wall */}
      <div id="home-footer" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-white via-white/90 to-transparent px-[var(--gutter)] pb-6 pt-20 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <FooterContent overlay />
      </div>
    </>
  );
}
