// Site-wide business details (shown across the site). Edit here to change them everywhere.

export const site = {
  artist: "Balloon Connect Photography",
  tagline: "Photography by Vignesh Kannan",
  announcement: "Weddings · Maternity · Baby · Celebrations — book your photoshoot on WhatsApp.",
  // Contact details
  phone: "+91 70942 95334",
  whatsapp: "917094295334",
  email: "balloonconnectcbe@gmail.com",
  /** Printed on quotations and invoices. */
  address: "Coimbatore, Tamil Nadu",
  /** MSME (Udyam) registration — shown on the site, quotations, invoices, WhatsApp messages and emails. */
  msme: "UDYAM-TN-03-0160318",
  instagram: "https://www.instagram.com/balloon_connect_photography/",
  instagramHandle: "@balloon_connect_photography",
  /** Cities BCP shoots in. */
  serviceAreas: ["All over Tamil Nadu", "Bangalore"],
  /** Same, as a sentence fragment. */
  serviceText: "all over Tamil Nadu and Bangalore",
  /** Public address of the site; used for SEO (canonical, sitemap, share previews). Change when a custom domain is added. */
  url: "https://bcpwebsite-two.vercel.app",
};

export const footerLinks = [
  { href: "/privacy/", label: "Privacy" },
  { href: "/terms/", label: "Terms" },
];

/** Contact links */
export const waLink = (text = "Hi Balloon Connect Photography, I'd like to know more.") =>
  `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
export const telLink = `tel:${site.phone.replace(/\s/g, "")}`;
