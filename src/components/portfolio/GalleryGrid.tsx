"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Expand } from "lucide-react";
import type { PortfolioItem } from "@/data/portfolio";
import GalleryFilters from "./GalleryFilters";
import GalleryLightbox from "./GalleryLightbox";
import PlaceholderSlot from "./PlaceholderSlot";
import { T, useLang } from "@/lib/i18n";

/** Masonry photo gallery with subcategory filters and a lightbox. Images lazy-load. */
export default function GalleryGrid({ items, subcategories }: { items: PortfolioItem[]; subcategories: string[] }) {
  const { t } = useLang();
  const [filter, setFilter] = useState("All");
  const [open, setOpen] = useState<number | null>(null);

  const visible = useMemo(() => (filter === "All" ? items : items.filter((i) => i.subcategory === filter)), [items, filter]);
  const photos = useMemo(() => visible.filter((i) => !i.placeholder), [visible]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { All: items.filter((i) => !i.placeholder).length };
    subcategories.forEach((s) => (c[s] = items.filter((i) => i.subcategory === s && !i.placeholder).length));
    return c;
  }, [items, subcategories]);

  return (
    <>
      <GalleryFilters options={subcategories} value={filter} onChange={setFilter} counts={counts} />
      <div className="mt-8 columns-2 gap-2 sm:gap-3 md:columns-3 xl:columns-4" data-testid="gallery-grid">
        {visible.map((it) => {
          if (it.placeholder)
            return (
              <div key={it.id} className="mb-2 break-inside-avoid sm:mb-3">
                <PlaceholderSlot label={it.subcategory} />
              </div>
            );
          const k = photos.indexOf(it);
          return (
            <motion.button
              layout="position"
              key={it.id}
              onClick={() => setOpen(k)}
              className="group relative mb-2 block w-full break-inside-avoid overflow-hidden rounded-[4px] bg-bone sm:mb-3"
              style={{ aspectRatio: `${it.width} / ${it.height}` }}
              aria-label={t("Open {s} photo").replace("{s}", t(it.subcategory))}
              data-testid="gallery-item"
            >
              <img
                src={it.thumbnail}
                alt={it.alt}
                width={it.width}
                height={it.height}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-[1s] ease-soft group-hover:scale-[1.04]"
              />
              <span className="absolute inset-0 bg-black/0 transition-colors duration-500 group-hover:bg-black/20" />
              <span className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] uppercase tracking-label text-white opacity-0 transition-opacity duration-500 group-hover:opacity-100">
                {t(it.subcategory)}
                <Expand className="h-4 w-4" />
              </span>
            </motion.button>
          );
        })}
      </div>
      <GalleryLightbox items={photos} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </>
  );
}
