import type { StudioSettings } from "./types";

/** Settings of the first studio (Balloon Connect Photography). A new studio overrides these through
 *  `NEXT_PUBLIC_STUDIO_CONFIG` (see `config.ts`) or the setup wizard at /setup. */
export const DEFAULT_STUDIO: StudioSettings = {
  slug: "bcp",
  name: "Balloon Connect Photography",
  ownerName: "Vignesh Kannan",
  tagline: "Photography by Vignesh Kannan",
  announcement: "Weddings · Maternity · Baby · Celebrations — book your photoshoot on WhatsApp.",
  phone: "+91 70942 95334",
  whatsapp: "917094295334",
  email: "balloonconnectcbe@gmail.com",
  address: "Coimbatore, Tamil Nadu",
  gstin: "",
  msme: "UDYAM-TN-03-0160318",
  reviewUrl: "",
  instagram: "https://www.instagram.com/balloon_connect_photography/",
  instagramHandle: "@balloon_connect_photography",
  serviceAreas: ["All over Tamil Nadu", "Bangalore"],
  url: "https://bcpwebsite-two.vercel.app",
  logo: "/brand/bcp-logo-512.png",
  seo: {
    title: "Balloon Connect Photography — Wedding, Maternity & Baby Photographers All Over Tamil Nadu & Bangalore",
    description:
      "Balloon Connect Photography captures weddings, engagements, maternity, baby shower, newborn, kids and family celebrations all over Tamil Nadu and Bangalore. View our work, build a custom package and book on WhatsApp.",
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
    areaServed: [{ type: "State", name: "Tamil Nadu" }, { type: "City", name: "Bangalore" }],
  },
  brandColour: "#14110F",
  upi: { id: "7094295334@okbizaxis", payee: "Balloon Connect Photography", qrImage: "/brand/upi-qr.png" },
  backend: {
    apiUrl: "https://script.google.com/macros/s/AKfycbzJBwYYtakqoNDD2MazNwtqD8vTAbmyK6Eh77B5oXAF1CqEg9cQwFnWtnhu_ntTJxOr/exec",
    proofUrl: "https://bcppaymemt.vercel.app/",
  },
  plan: "pro",
  planEndsAt: "",
  invoice: { prefix: "BCP", gstRate: 0, stateCode: "33", nextNumber: 1 },
  payPlan: [10, 50, 30, 10],
  reminderDays: [7, 2, 0],
};
