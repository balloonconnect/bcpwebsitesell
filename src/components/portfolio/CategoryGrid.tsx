import { Reveal } from "@/components/AnimationWrapper";
import { categories } from "@/data/portfolio";
import CategoryCard from "./CategoryCard";
import { T, useLang } from "@/lib/i18n";

export default function CategoryGrid() {
  return (
    <section id="collections" className="scroll-mt-[var(--header-h)] px-[var(--gutter)] py-20 md:py-28" data-testid="category-grid">
      <div className="mb-12 flex flex-wrap items-end justify-between gap-4">
        <h2 className="display-m font-display"><T>Collections</T></h2>
        <p className="eyebrow"><T v={{ n: categories.length }}>{"{n} collections"}</T></p>
      </div>
      <div className="grid grid-cols-1 gap-x-[clamp(1rem,0.5rem+1.5vw,2rem)] gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c, i) => (
          <Reveal key={c.slug} delay={(i % 3) * 0.08}>
            <CategoryCard category={c} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}
