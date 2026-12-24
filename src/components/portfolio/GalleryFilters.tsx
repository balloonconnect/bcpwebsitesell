"use client";

import { T, useLang } from "@/lib/i18n";

/** Pill filters for subcategories. Horizontal scroll on phones. */
export default function GalleryFilters({
  options,
  value,
  onChange,
  counts,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  counts?: Record<string, number>;
}) {
  const { t } = useLang();
  const all = ["All", ...options];
  return (
    <div role="tablist" aria-label={t("Filter by type")} className="no-scrollbar -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-[var(--gutter)] pb-1" data-testid="gallery-filters">
      {all.map((o) => {
        const active = o === value;
        const n = counts?.[o];
        return (
          <button
            key={o}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 text-[12px] uppercase tracking-label transition-colors duration-300 ${
              active ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink"
            }`}
            data-testid="filter"
          >
            {t(o)}
            {n ? <span className={active ? "text-paper/60" : "text-mute"}>{n}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
