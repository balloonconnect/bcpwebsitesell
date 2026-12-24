import type { MetadataRoute } from "next";
import { categories } from "@/data/portfolio";
import { site } from "@/data/catalog";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/collections/", "/build-your-package/", "/about/", "/contact/", "/privacy/", "/terms/", ...categories.map((c) => `/collections/${c.slug}/`)];
  return pages.map((p) => ({
    url: `${site.url}${p}`,
    changeFrequency: p === "/" || p.startsWith("/collections") ? "weekly" : "monthly",
    priority: p === "/" ? 1 : p === "/build-your-package/" || p === "/collections/" ? 0.9 : p.startsWith("/collections/") ? 0.7 : 0.5,
  }));
}
