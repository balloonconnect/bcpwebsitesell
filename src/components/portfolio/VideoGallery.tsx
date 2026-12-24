"use client";

import { useMemo, useState } from "react";
import { Film } from "lucide-react";
import type { PortfolioItem } from "@/data/portfolio";
import GalleryFilters from "./GalleryFilters";
import VideoCard from "./VideoCard";
import VideoPlayer from "./VideoPlayer";
import { T, useLang } from "@/lib/i18n";

/** Films grouped into separate collections (one section per subcategory), with filters. */
export default function VideoGallery({ items, subcategories }: { items: PortfolioItem[]; subcategories: string[] }) {
  const [filter, setFilter] = useState("All");
  const [open, setOpen] = useState<number | null>(null);
  const videos = useMemo(() => items.filter((i) => i.type === "video"), [items]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { All: videos.length };
    subcategories.forEach((s) => (c[s] = videos.filter((v) => v.subcategory === s).length));
    return c;
  }, [videos, subcategories]);
  const groups = (filter === "All" ? subcategories : [filter]).map((s) => ({ s, list: videos.filter((v) => v.subcategory === s) }));
  const playlist = groups.flatMap((g) => g.list);

  return (
    <>
      <GalleryFilters options={subcategories} value={filter} onChange={setFilter} counts={counts} />
      <div className="mt-4 space-y-16" data-testid="video-gallery">
        {groups.map(({ s, list }) => (
          <section key={s} aria-labelledby={`h-${s}`} data-testid="video-collection">
            <div className="flex items-end justify-between border-b border-line pb-3 pt-8">
              <h2 id={`h-${s}`} className="font-display text-[clamp(1.5rem,1.2rem+1vw,2.25rem)]"><T>{s}</T></h2>
              {list.length > 0 && <span className="label">{list.length} <T>{list.length === 1 ? "video" : "videos"}</T></span>}
            </div>
            {list.length ? (
              <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {list.map((v) => (
                  <VideoCard key={v.id} item={v} index={playlist.indexOf(v)} onPlay={() => setOpen(playlist.indexOf(v))} />
                ))}
              </div>
            ) : (
              <div className="mt-6 flex items-center gap-4 rounded-[4px] border border-dashed border-ink/20 bg-bone/60 p-6" data-testid="placeholder-slot">
                <Film className="h-6 w-6 shrink-0 text-mute" strokeWidth={1.25} />
                <p className="text-[14px] text-mute"><T>Films coming soon.</T></p>
              </div>
            )}
          </section>
        ))}
      </div>
      <VideoPlayer items={playlist} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </>
  );
}
