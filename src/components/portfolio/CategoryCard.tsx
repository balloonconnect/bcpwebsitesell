import Image from "next/image";
import Link from "next/link";
import { BookOpen, Play } from "lucide-react";
import { coverOf, realCount, type PortfolioCategory } from "@/data/portfolio";
import { T, useLang } from "@/lib/i18n";

/** One category tile — cover, number, title, description, optional real photo count and an Explore link. */
export default function CategoryCard({ category }: { category: PortfolioCategory }) {
  const cover = coverOf(category);
  const count = realCount(category.slug);
  const unit = category.layout === "gallery" ? (count === 1 ? "photo" : "photos") : count === 1 ? "video" : "videos";
  return (
    <Link href={`/collections/${category.slug}/`} className="group block" data-testid="category-card">
      <div
        className="relative overflow-hidden rounded-[4px] bg-bone"
        style={{ aspectRatio: cover?.width && cover?.height ? `${cover.width} / ${cover.height}` : "4 / 5" }}
        data-testid="category-cover"
      >
        {cover ? (
          <Image
            src={cover.thumbnail}
            alt={cover.alt}
            fill
            sizes="(min-width:1024px) 31vw, (min-width:640px) 47vw, 92vw"
            className="object-cover transition-transform duration-[1.2s] ease-soft group-hover:scale-[1.05]"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-[radial-gradient(120%_90%_at_50%_10%,#fff_0%,#F8F1EB_55%,#efe2d6_100%)] text-accent">
            <BookOpen className="h-12 w-12" strokeWidth={1} />
            <span className="font-display text-2xl italic"><T>Albums & Prints</T></span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-70 transition-opacity duration-500 group-hover:opacity-90" />
        {category.layout === "films" && (
          <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink transition-transform duration-500 group-hover:scale-110">
            <Play className="ml-1 h-6 w-6" fill="currentColor" />
          </span>
        )}
        <span className="absolute left-4 top-4 rounded-[3px] bg-white/90 px-2 py-1 text-[11px] tracking-label text-ink">{category.number}</span>
        {count > 0 && (
          <span className="absolute bottom-4 left-4 text-[11px] uppercase tracking-label text-white" data-testid="category-count">
            {count} <T>{unit}</T>
          </span>
        )}
      </div>
      <h2 className="mt-5 font-display text-[clamp(1.5rem,1.2rem+1vw,2rem)] leading-tight transition-colors group-hover:text-accent"><T>{category.title}</T></h2>
      <p className="mt-2 max-w-[42ch] text-[14px] leading-relaxed text-mute"><T>{category.short}</T></p>
      <span className="link-line mt-4 inline-block"><T>Explore Gallery</T></span>
    </Link>
  );
}
