"use client";

import { useState } from "react";
import type { PortfolioItem } from "@/data/portfolio";
import PlaceholderSlot from "./PlaceholderSlot";
import VideoCard from "./VideoCard";
import VideoPlayer from "./VideoPlayer";
import { T, useLang } from "@/lib/i18n";

/** Albums & Prints — one shelf per product type: album walkthrough videos plus labelled photo slots. */
export default function AlbumGallery({ items, subcategories }: { items: PortfolioItem[]; subcategories: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const videos = items.filter((i) => i.type === "video");

  return (
    <div className="space-y-16" data-testid="album-gallery">
      {subcategories.map((s, k) => {
        const list = items.filter((i) => i.subcategory === s);
        const vids = list.filter((i) => i.type === "video");
        return (
          <section key={s} aria-labelledby={`a-${k}`} className="grid gap-6 md:grid-cols-[minmax(0,15rem)_1fr] md:gap-10" data-testid="album-shelf">
            <div className="border-t border-line pt-4">
              <p className="text-[13px] tracking-label text-flame">{String(k + 1).padStart(2, "0")}</p>
              <h2 id={`a-${k}`} className="mt-2 font-display text-[clamp(1.5rem,1.2rem+1vw,2.25rem)] leading-tight"><T>{s}</T></h2>
              {vids.length > 0 && <p className="label mt-3">{vids.length} <T>{vids.length === 1 ? "video" : "videos"}</T></p>}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 xl:grid-cols-4">
              {vids.map((v) => (
                <VideoCard key={v.id} item={v} index={videos.indexOf(v)} onPlay={() => setOpen(videos.indexOf(v))} />
              ))}
              {vids.length === 0 && <PlaceholderSlot label={s} ratio="aspect-[9/14]" />}
            </div>
          </section>
        );
      })}
      <VideoPlayer items={videos} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </div>
  );
}
