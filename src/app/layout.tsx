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

const TITLE = "Balloon Connect Photography — Wedding, Maternity & Baby Photographers All Over Tamil Nadu & Bangalore";
const DESCRIPTION =
  "Balloon Connect Photography captures weddings, engagements, maternity, baby shower, newborn, kids and family celebrations all over Tamil Nadu and Bangalore. View our work, build a custom package and book on WhatsApp.";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: TITLE, template: "%s — Balloon Connect Photography" },
  description: DESCRIPTION,
  applicationName: "Balloon Connect Photography",
  alternates: { canonical: "./" },
  keywords: [
    "wedding photographer Coimbatore",
    "maternity photoshoot Coimbatore",
    "baby photoshoot Tiruppur",
    "wedding photographer Tamil Nadu",
    "wedding photography Bangalore",
    "candid photography",
    "baby shower photography",
    "photography packages",
  ],
  openGraph: {
    type: "website",
    siteName: "Balloon Connect Photography",
    locale: "en_IN",
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    images: [{ url: "/brand/bcp-logo-512.png", width: 512, height: 512, alt: "Balloon Connect Photography" }],
  },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: ["/brand/bcp-logo-512.png"] },
};

export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: "Balloon Connect Photography",
    description: DESCRIPTION,
    url: site.url,
    image: `${site.url}/brand/bcp-logo-512.png`,
    logo: `${site.url}/brand/bcp-logo-512.png`,
    telephone: site.phone,
    email: site.email,
    sameAs: [site.instagram],
    areaServed: [{ "@type": "State", name: "Tamil Nadu" }, { "@type": "City", name: "Bangalore" }],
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
