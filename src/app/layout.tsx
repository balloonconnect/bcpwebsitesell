import type { Metadata, Viewport } from "next";
import "@fontsource/playfair-display/400.css";
import "@fontsource/playfair-display/700.css";
import "@fontsource/inter/600.css";
import "@fontsource/playfair-display/400-italic.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/caveat/500.css";
import "@fontsource/noto-sans-tamil/400.css";
import "@fontsource/noto-sans-tamil/500.css";
import "@fontsource/noto-sans-tamil/600.css";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import OfferPopup from "@/components/OfferPopup";
import CookieBanner from "@/components/CookieBanner";
import { MotionConfig } from "@/components/MotionConfig";
import { PackageProvider } from "@/lib/package/store";
import { LangProvider, T } from "@/lib/i18n";
import FloatingChat from "@/components/chat/FloatingChat";
import Analytics from "@/components/Analytics";
import { site } from "@/data/catalog";
import { studio } from "@/lib/studio/config";

const TITLE = studio.seo.title || `${studio.name} — Photographers ${site.serviceText}`;
const DESCRIPTION =
  studio.seo.description || `${studio.name} photographs weddings, maternity, baby and family celebrations ${site.serviceText}. View our work, build a custom package and book on WhatsApp.`;
const LOGO = studio.logo || "/brand/bcp-logo-512.png";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: TITLE, template: `%s — ${studio.name}` },
  description: DESCRIPTION,
  applicationName: studio.name,
  alternates: { canonical: "./" },
  keywords: studio.seo.keywords,
  openGraph: {
    type: "website",
    siteName: studio.name,
    locale: "en_IN",
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    images: [{ url: LOGO, width: 512, height: 512, alt: studio.name }],
  },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: [LOGO] },
};

export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: studio.name,
    description: DESCRIPTION,
    url: site.url,
    image: `${site.url}${LOGO}`,
    logo: `${site.url}${LOGO}`,
    telephone: site.phone,
    email: site.email,
    sameAs: [site.instagram],
    areaServed: (studio.seo.areaServed.length ? studio.seo.areaServed : studio.serviceAreas.map((name) => ({ type: "Place", name }))).map((a) => ({ "@type": a.type, name: a.name })),
    knowsAbout: ["Wedding photography", "Maternity photography", "Baby and kids photography", "Baby shower photography", "Wedding films", "Photo albums"],
  };
  return (
    <html lang="en">
      <body
        style={
          {
            "--font-display": "'Playfair Display', Georgia, 'Times New Roman', 'Noto Sans Tamil', serif",
            "--font-script": "'Caveat', 'Noto Sans Tamil', cursive",
            "--font-sans": "'Inter', 'Noto Sans Tamil', system-ui, -apple-system, sans-serif",
          } as React.CSSProperties
        }
      >
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <LangProvider>
        <MotionConfig>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[300] focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
              <T>Skip to content</T>
            </a>
            <PackageProvider>
              <Header />
              <main id="main">{children}</main>
              <Footer />
              <FloatingChat />
              <OfferPopup />
              <CookieBanner />
              <Analytics />
            </PackageProvider>
        </MotionConfig>
        </LangProvider>
      </body>
    </html>
  );
}
