/**
 * BCP rate card — the ONE place prices live.
 *
 * Nothing in the UI hard-codes a price: every component reads this catalogue through the pricing engine
 * (src/lib/package/engine.ts). The shape mirrors the database tables (services, packages, discounts,
 * events, payment schedule) so it can later be served from an admin-managed backend unchanged.
 *
 * Rules for editing:
 *  - `price: null` means "no configured rate" and is always shown as "Request a Quote" — never estimated.
 *  - Package concepts have NO configured package price yet (`startingPrice: null`) → "Request a Custom Quote".
 *  - Set `enabled: false` to hide a service everywhere.
 */

export type Group = "photography" | "videography" | "album" | "frame" | "addon" | "digital";

export interface Service {
  id: string;
  group: Group;
  name: string;
  /** Rupees. null = not configured → "Request a Quote". */
  price: number | null;
  /** True when the item is priced per event (photography / videography). Otherwise once per package. */
  perEvent: boolean;
  /** Services sharing a conflictKey cannot be selected together for the same event (half vs full day). */
  conflictKey?: string;
  coverage?: "half" | "full";
  style?: "traditional" | "candid";
  size?: "12x18" | "12x8";
  sheets?: number;
  /** Extra-sheet line (priced per sheet, quantity = sheets). */
  extraSheet?: boolean;
  detail?: string;
  /** Shown beside the price (e.g. "+ travel"). */
  priceNote?: string;
  /** Rate must be double-checked by BCP before the price is published. */
  verifyRate?: boolean;
  enabled: boolean;
}

export interface EventType {
  id: string;
  label: string;
}

export interface PackageConcept {
  id: string;
  name: string;
  category: string;
  blurb: string;
  /** Event types pre-selected when "Customize Package" is used (editable). */
  events: string[];
  /** Portfolio photo id (public/portfolio/bcp-ig-<id>.webp). */
  photo: string;
  /** Picture uploaded by the admin (public URL). Takes priority over `photo`. */
  image?: string;
  /** null → "Request a Custom Quote". */
  startingPrice: number | null;
  /** Only set values BCP has defined. Unset fields render as "Confirmed in your quote". */
  crew?: string;
  coverage?: string;
  album?: string;
  video?: string;
  included?: string[];
  /** Grouped inclusions as printed on the BCP package poster. */
  groups?: { title: string; items: string[] }[];
  /** Sale label from the poster, e.g. "Mega Sale". */
  badge?: string;
  /** Rate-card service ids offered as optional extras for this concept. */
  addOns: string[];
}

export interface Discount {
  code: string;
  label: string;
  type: "percent" | "flat";
  value: number;
  minSubtotal?: number;
  enabled: boolean;
}

export interface PaymentStep {
  id: string;
  label: string;
  pct: number;
  when: string;
}

export interface Rules {
  /** Events up to this many hours are recommended as half day, longer as full day. */
  halfDayMaxHours: number;
  defaultAlbumSize: "12x18" | "12x8";
  /** Added on top of the rate-card subtotal for the final customer-facing estimate (individual prices are not shown). */
  markupPercent: number;
}

export interface Catalogue {
  services: Service[];
  events: EventType[];
  packages: PackageConcept[];
  discounts: Discount[];
  payment: PaymentStep[];
  rules: Rules;
}

const ph = (style: "traditional" | "candid", coverage: "half" | "full", price: number): Service => ({
  id: `ph-${style}-${coverage}`,
  group: "photography",
  name: `${style === "traditional" ? "Traditional" : "Candid"} Photography – ${coverage === "half" ? "Half Day" : "Full Day"}`,
  price,
  perEvent: true,
  conflictKey: `photo-${style}`,
  coverage,
  style,
  enabled: true,
});
const vd = (style: "traditional" | "candid", coverage: "half" | "full", price: number): Service => ({
  id: `vd-${style}-${coverage}`,
  group: "videography",
  name: `${style === "traditional" ? "Traditional" : "Candid"} Videography – ${coverage === "half" ? "Half Day" : "Full Day"}`,
  price,
  perEvent: true,
  conflictKey: `video-${style}`,
  coverage,
  style,
  enabled: true,
});
const album = (size: "12x18" | "12x8", sheets: number, price: number): Service => ({
  id: `alb-${size}-${sheets}`,
  group: "album",
  name: `${size === "12x18" ? "12×18" : "12×8"} Album – ${sheets} Sheets`,
  price,
  perEvent: false,
  size,
  sheets,
  enabled: true,
});
const digital = (id: string, name: string): Service => ({ id, group: "digital", name, price: null, perEvent: false, enabled: true });

export const catalogue: Catalogue = {
  services: [
    // Photography
    ph("traditional", "half", 4500),
    ph("traditional", "full", 9000),
    ph("candid", "half", 6000),
    ph("candid", "full", 12000),
    // Videography
    vd("traditional", "half", 4500),
    vd("traditional", "full", 9000),
    vd("candid", "half", 6000),
    vd("candid", "full", 12000),
    // Albums — 12×18
    album("12x18", 20, 3000),
    album("12x18", 30, 4000),
    album("12x18", 40, 5000),
    album("12x18", 50, 6000),
    { id: "alb-12x18-extra", group: "album", name: "12×18 Extra Sheet", price: 450, perEvent: false, size: "12x18", extraSheet: true, enabled: true },
    // Albums — 12×8
    album("12x8", 20, 2000),
    album("12x8", 30, 2700),
    album("12x8", 40, 3400),
    album("12x8", 50, 4200),
    { id: "alb-12x8-extra", group: "album", name: "12×8 Extra Sheet", price: 350, perEvent: false, size: "12x8", extraSheet: true, enabled: true },
    // Other albums
    { id: "alb-combo", group: "album", name: "Special Combo Mixed Sheet", price: 3000, perEvent: false, enabled: true },
    { id: "alb-a4", group: "album", name: "A4 Album", price: 3499, perEvent: false, detail: "20 sheets / 40 sides", enabled: true },
    { id: "alb-a3", group: "album", name: "A3 Album", price: 4999, perEvent: false, detail: "20 sheets / 40 sides", enabled: true },
    // Frames
    { id: "frame-12x8", group: "frame", name: "12×8 Frame", price: 600, perEvent: false, enabled: true },
    { id: "frame-12x10", group: "frame", name: "12×10 Frame", price: 650, perEvent: false, enabled: true },
    { id: "frame-12x18", group: "frame", name: "12×18 Frame", price: 600, perEvent: false, verifyRate: true, detail: "Rate to be verified by BCP before publishing", enabled: true },
    // Add-ons
    { id: "calendar", group: "addon", name: "Calendar", price: 500, perEvent: false, enabled: true },
    { id: "pendrive", group: "addon", name: "Pendrive", price: 1000, perEvent: false, enabled: true },
    { id: "pendrive-premium", group: "addon", name: "Premium Pendrive", price: 1500, perEvent: false, enabled: true },
    { id: "outdoor", group: "addon", name: "Outdoor Photoshoot", price: 5000, perEvent: false, priceNote: "+ travel", detail: "Travel charges are quoted separately by BCP", enabled: true },
    // Video & digital deliverables — no configured rate yet → Request a Quote
    digital("dg-highlight", "Highlight Video"),
    digital("dg-full-video", "Full Event Video"),
    digital("dg-cinematic", "Cinematic Reel"),
    digital("dg-reel", "Short Instagram Reel"),
    digital("dg-gallery", "Digital Photo Gallery"),
    digital("dg-edited", "Edited Digital Photos"),
    digital("dg-extra-edit", "Additional Photo Editing"),
  ],

  events: [
    { id: "engagement", label: "Engagement" },
    { id: "wedding", label: "Wedding" },
    { id: "reception", label: "Reception" },
    { id: "pre-wedding", label: "Pre-Wedding" },
    { id: "post-wedding", label: "Post-Wedding" },
    { id: "baby-shower", label: "Baby Shower" },
    { id: "maternity", label: "Maternity" },
    { id: "birthday", label: "Birthday" },
    { id: "baby-shoot", label: "Baby Shoot" },
    { id: "puberty", label: "Puberty Function" },
    { id: "housewarming", label: "Housewarming" },
    { id: "other", label: "Other" },
  ],

  // 11 package concepts. No package price or inclusion is configured yet, so each shows
  // "Request a Custom Quote" until BCP fills these in (admin panel / this file).
  packages: [
    { id: "wedding-essential", name: "Budget Wedding Package", category: "Wedding", blurb: "Complete traditional photo and video coverage with a function album, frame and calendar.", events: ["wedding"], photo: "DWiBQFWkn5V", startingPrice: 33000, badge: "Mega Sale", groups: [{ title: "Complete coverage", items: ["Traditional photography", "Traditional videography", "Edited full wedding video + branded pendrive", "Function album – glossy | 30 sheets | 200 photos", "1 premium frame (12×18)", "Personalized calendar", "Instagram-ready edited photos"] }], addOns: ["alb-12x18-40", "frame-12x18", "dg-highlight"] },
    { id: "wedding-signature", name: "Special Wedding Package", category: "Wedding", blurb: "Semi-candid photo and video coverage with a 50-sheet special album and instant stage-photo access.", events: ["wedding"], photo: "DVpVlITkpAo", startingPrice: 45000, badge: "Mega Sale", groups: [{ title: "Capture & deliverables", items: ["Semi-candid photography", "Semi-candid videography", "Edited full wedding video + branded pendrive", "Function album – SPL 50 sheets | 300 photos", "2 premium frames (12×18)", "Personalized calendar", "Instagram-ready edited photos", "Instant QR code access to stage photos"] }], addOns: ["alb-12x18-50", "pendrive-premium", "dg-cinematic"] },
    { id: "wedding-grand", name: "Grand Wedding Package", category: "Wedding", blurb: "Traditional + candid on a 3-camera setup, semi-cinematic video, couple and function albums and four frames.", events: ["engagement", "wedding", "reception"], photo: "DWvFklkEpxm", startingPrice: 85000, badge: "Mega Sale", groups: [{ title: "Coverage includes", items: ["Traditional + candid photography (3 camera setup)", "Semi-cinematic video coverage • Insta360 live moments", "Edited full wedding video + branded pendrive"] }, { title: "Albums & prints", items: ["Couple album & function album – 12×18 | 60 sheets (special pages)", "4 premium frames (12×18) • Personalized calendar"] }, { title: "Exclusive choice (pick one)", items: ["Receiving video (in hall)", "Outdoor couple shoot (pre/post wedding)"] }], addOns: ["outdoor", "dg-cinematic"] },
    { id: "baby-shower-memories", name: "Baby Shower Package", category: "Baby Shower", blurb: "Semi-candid coverage of your baby shower with a 20-page glossy album, frame and calendar.", events: ["baby-shower"], photo: "DQxtVndkjdn", startingPrice: 7499, badge: "Mega Sale", groups: [{ title: "What you'll get", items: ["Semi-candid photography", "Instagram-ready edited photos", "1 premium frame (12×18)", "Personalized calendar", "12×18 premium album – 20 glossy pages"] }], addOns: ["calendar", "pendrive"] },
    { id: "baby-kids-memories", name: "Baby Shoot Package", category: "Baby & Kids", blurb: "Candid baby and kids photography with a frame, calendar and your choice of 12×18 album.", events: ["baby-shoot"], photo: "DSMFI-Gkos2", startingPrice: 5499, badge: "Mega Sale", groups: [{ title: "Memories package includes", items: ["Candid photography", "Instagram-ready edited photos", "1 premium frame (12×18)", "Personalized calendar"] }, { title: "Album options", items: ["12×18 big album | 20 sheets – ₹6,999", "12×18 small album | 20 sheets – ₹5,499"] }], addOns: ["calendar", "pendrive"] },
  ],

  // No discounts are configured. Add entries here (or via the admin panel) to enable promo codes.
  discounts: [],

  payment: [
    { id: "advance", label: "Booking Advance", pct: 10, when: "At booking" },
    { id: "photos", label: "Photo Delivery", pct: 50, when: "Before photo delivery" },
    { id: "video", label: "Video & Album Layout", pct: 30, when: "Before video and album layout delivery" },
    { id: "final", label: "Album & Frame Delivery", pct: 10, when: "Before album printing / delivery" },
  ],

  rules: { halfDayMaxHours: 5, defaultAlbumSize: "12x18", markupPercent: 15 },
};

export const serviceById = (id: string, cat: Catalogue = catalogue) => cat.services.find((s) => s.id === id);
export const eventLabel = (type: string, cat: Catalogue = catalogue) => cat.events.find((e) => e.id === type)?.label ?? type;
