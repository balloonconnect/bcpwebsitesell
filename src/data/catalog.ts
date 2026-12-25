import { studio } from "@/lib/studio/config";

// Site-wide business details (shown across the site). Edit here to change them everywhere.

export const site = {
  artist: studio.name,
  tagline: studio.tagline,
  announcement: studio.announcement,
  // Contact details
  phone: studio.phone,
  whatsapp: studio.whatsapp,
  email: studio.email,
  /** Printed on quotations and invoices. */
  address: studio.address,
  /** Registration line (for example Udyam) shown on the site, quotations, invoices, WhatsApp messages and emails. */
  msme: studio.msme,
  instagram: studio.instagram,
  instagramHandle: studio.instagramHandle,
  /** Cities the studio shoots in. */
  serviceAreas: studio.serviceAreas,
  /** Same, as a sentence fragment. */
  serviceText: studio.serviceAreas.join(" and ").replace(/^All over/, "all over"),
  /** Public address of the site; used for SEO (canonical, sitemap, share previews). */
  url: studio.url,
};

export const footerLinks = [
  { href: "/privacy/", label: "Privacy" },
  { href: "/terms/", label: "Terms" },
];

/** Contact links */
export const waLink = (text = `Hi ${studio.name}, I'd like to know more.`) =>
  `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
export const telLink = `tel:${site.phone.replace(/\s/g, "")}`;
