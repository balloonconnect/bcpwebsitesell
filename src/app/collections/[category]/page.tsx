import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { categories, getCategory, itemsIn } from "@/data/portfolio";
import { Reveal, SplitText } from "@/components/AnimationWrapper";
import GalleryGrid from "@/components/portfolio/GalleryGrid";
import AlbumGallery from "@/components/portfolio/AlbumGallery";
import VideoGallery from "@/components/portfolio/VideoGallery";
import PortfolioCTA from "@/components/portfolio/PortfolioCTA";
import { T, useLang } from "@/lib/i18n";

export const dynamicParams = false;
export const generateStaticParams = () => categories.map((c) => ({ category: c.slug }));
export const generateMetadata = ({ params }: { params: { category: string } }): Metadata => {
  const c = getCategory(params.category);
  return { title: c?.title ?? "Collection", description: c?.description };
};

export default function CategoryPage({ params }: { params: { category: string } }) {
  const c = getCategory(params.category);
  if (!c) notFound();
  const list = itemsIn(c.slug);
  const i = categories.findIndex((x) => x.slug === c.slug);
  const next = categories[(i + 1) % categories.length];

  return (
    <>
      <div className="px-[var(--gutter)] pt-[calc(var(--header-h)+2.5rem)]">
        <nav className="eyebrow flex items-center gap-2">
          <Link href="/collections/" className="link-underline inline-flex items-center gap-2" data-testid="back-to-work">
            <ArrowLeft className="h-3.5 w-3.5" /><T>Our Work</T>
          </Link>
          <span>/</span>
          <span className="text-ink"><T>{c.title}</T></span>
        </nav>
        <header className="mt-6 grid items-end gap-6 border-b border-line pb-10 md:grid-cols-[1fr_minmax(0,46ch)]">
          <div>
            <p className="text-[13px] tracking-label text-flame">{c.number}</p>
            <h1 className="display-l mt-3 font-display" data-testid="category-title"><SplitText text={c.title} /></h1>
          </div>
          <Reveal delay={0.2}><p className="text-[15px] leading-relaxed text-mute"><T>{c.description}</T></p></Reveal>
        </header>

        <div className="mt-8 pb-8">
          {c.layout === "gallery" && <GalleryGrid items={list} subcategories={c.subcategories} />}
          {c.layout === "albums" && <AlbumGallery items={list} subcategories={c.subcategories} />}
          {c.layout === "films" && <VideoGallery items={list} subcategories={c.subcategories} />}
        </div>

        <Link href={`/collections/${next.slug}/`} className="group mb-20 mt-16 flex items-end justify-between gap-6 border-t border-line pt-8" data-testid="next-collection">
          <span>
            <span className="eyebrow"><T v={{ n: next.number }}>{"Next collection · {n}"}</T></span>
            <span className="display-m mt-2 block font-display transition-transform duration-500 ease-soft group-hover:translate-x-2"><T>{next.title}</T></span>
          </span>
          <span className="link-line mb-2 shrink-0"><T>View</T></span>
        </Link>
      </div>
      <PortfolioCTA />
    </>
  );
}
