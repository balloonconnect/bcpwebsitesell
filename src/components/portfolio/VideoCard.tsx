import { Play } from "lucide-react";
import type { PortfolioItem } from "@/data/portfolio";
import { T, useLang } from "@/lib/i18n";

/** Film tile. Uses the item thumbnail when one is set, otherwise a branded poster. */
export default function VideoCard({ item, onPlay, index }: { item: PortfolioItem; onPlay: () => void; index: number }) {
  const { t } = useLang();
  const tones = ["from-[#4D1224] to-[#1a0a0f]", "from-[#2a1d1a] to-[#0f0c0b]", "from-[#5b3a2c] to-[#1c120e]", "from-[#3a2a33] to-[#120d10]"];
  return (
    <button onClick={onPlay} className="group block w-full text-left" aria-label={t("Play {s}").replace("{s}", t(item.title))} data-testid="video-card">
      <div className={`relative aspect-[9/14] overflow-hidden rounded-[4px] bg-gradient-to-br ${tones[index % tones.length]}`}>
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.alt} loading="lazy" className="h-full w-full object-cover transition-transform duration-[1s] ease-soft group-hover:scale-[1.04]" />
        ) : (
          <div className="absolute inset-0 flex flex-col justify-between p-5 text-white">
            <span className="text-[10px] uppercase tracking-label text-white/60"><T>BCP Films</T></span>
            <span className="font-display text-[clamp(1.25rem,1rem+0.8vw,1.6rem)] italic leading-tight">{t(item.title)}</span>
          </div>
        )}
        <span className="absolute inset-0 bg-black/10 transition-colors duration-500 group-hover:bg-black/30" />
        <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-lg transition-transform duration-500 group-hover:scale-110">
          <Play className="ml-0.5 h-5 w-5" fill="currentColor" />
        </span>
      </div>
      <p className="mt-3 text-[11px] uppercase tracking-label text-mute">{t(item.subcategory)}</p>
      <p className="mt-1 text-[15px] leading-snug group-hover:text-accent">{t(item.title)}</p>
    </button>
  );
}
