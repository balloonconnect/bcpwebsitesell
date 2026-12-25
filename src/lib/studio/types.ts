/** One studio's settings. Everything that used to be hard-coded for Balloon Connect Photography lives here.
 *
 *  This object ships in the public browser bundle, so it must never hold a secret, the account mail (Mail A),
 *  or the admin login list (Mail B). Those stay in the backend and in the host's private settings. */

export type PlanId = "trial" | "starter" | "studio" | "pro" | "own";

export type FeatureId =
  | "portal" // website, customer portal, UPI proof, in-site gallery
  | "brandColours"
  | "logo"
  | "alerts" // admin bell and global search
  | "whatsappTemplates"
  | "albums" // album selection
  | "backup" // daily backup and restore
  | "customDomain"
  | "guestList"
  | "gstInvoice"
  | "balanceReminders"
  | "bookingBoard"
  | "clientFavourites"
  | "reviewRequests"
  | "expenses"
  | "staffRoles"
  | "referrals";

export type StudioSettings = {
  /** Stable id, also the Supabase `studios.id` slug for hosted studios. */
  slug: string;
  /** Business name shown on the site, quotations, invoices and messages. */
  name: string;
  /** Person behind the studio, used in the tagline. */
  ownerName: string;
  tagline: string;
  announcement: string;
  phone: string;
  /** Digits only, with country code (for wa.me links). */
  whatsapp: string;
  email: string;
  address: string;
  /** Printed on invoices when set. */
  gstin: string;
  /** Registration line (for example Udyam) shown on quotations and invoices. */
  msme: string;
  instagram: string;
  /** Link customers open to leave a Google review; used by the review request message. */
  reviewUrl: string;
  instagramHandle: string;
  serviceAreas: string[];
  /** Public address of the site; used for SEO and share previews. */
  url: string;
  logo: string;
  /** Search and share-preview text. Leave blank to build it from the name and service areas. */
  seo: { title: string; description: string; keywords: string[]; /** Places for search engines; blank means the service areas are used as plain places. */ areaServed: { type: "State" | "City" | "Place"; name: string }[] };
  brandColour: string;
  upi: { id: string; payee: string; qrImage: string };
  backend: { apiUrl: string; proofUrl: string };
  plan: PlanId;
  /** ISO date the paid period ends; empty for lifetime or not yet set. */
  planEndsAt: string;
  invoice: {
    prefix: string;
    /** GST rate in percent applied to services (18 for photography). 0 turns GST off. */
    gstRate: number;
    /** Two-letter state code of the studio, to choose CGST+SGST or IGST. */
    stateCode: string;
    /** First number used for the next invoice. */
    nextNumber: number;
  };
  /** Percent split of the four payment stages. Totals 100. */
  payPlan: number[];
  /** Days before an event or due date to send a balance reminder. */
  reminderDays: number[];
};
