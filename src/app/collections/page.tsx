import type { Metadata } from "next";
import PortfolioHero from "@/components/portfolio/PortfolioHero";
import CategoryGrid from "@/components/portfolio/CategoryGrid";
import PortfolioCTA from "@/components/portfolio/PortfolioCTA";

export const metadata: Metadata = {
  title: "Our Work",
  description:
    "Weddings, engagement, maternity, baby shower, newborn, family celebrations, albums, films and glamour photography by Balloon Connect Photography.",
};

export default function WorkPage() {
  return (
    <>
      <PortfolioHero />
      <CategoryGrid />
      <PortfolioCTA />
    </>
  );
}
