/**
 * Portfolio data for /collections — Balloon Connect Photography.
 *
 * Every photo is a real BCP photograph from @balloon_connect_photography.
 * Image paths are configurable: change PHOTO_BASE (or any item's image/thumbnail)
 * to point at another folder or a CDN without touching the components.
 *
 * Placeholder slots: items with `placeholder: true` are clearly labelled temporary
 * slots shown where real photos are still to be added. Replace them by adding real
 * items with the same category/subcategory and deleting the placeholder.
 *
 * Films: `videoUrl` accepts an Instagram reel/post URL, a YouTube URL or a Vimeo URL.
 */

export const PHOTO_BASE = "/portfolio";

export type MediaType = "image" | "video";

export interface PortfolioItem {
  id: string;
  category: string; // category slug
  subcategory: string;
  title: string;
  image: string; // full-size image (lightbox)
  thumbnail: string; // grid image
  alt: string;
  type: MediaType;
  videoUrl?: string;
  featured?: boolean;
  width?: number;
  height?: number;
  placeholder?: boolean;
}

export type Layout = "gallery" | "albums" | "films";

export interface PortfolioCategory {
  slug: string;
  number: string;
  title: string;
  short: string; // card description
  description: string; // gallery page intro
  subcategories: string[];
  cover: string; // item id used as the cover
  layout: Layout;
}

export const categories: PortfolioCategory[] = [
  {
    slug: "wedding",
    number: "01",
    title: "Wedding Photography",
    short: "Rituals, candid emotion and the quiet details of the big day.",
    description:
      "From the muhurtham to the reception — traditional rituals, candid moments, couple portraits and the small details that make your wedding yours.",
    subcategories: ["Traditional Wedding", "Candid Wedding", "Wedding Reception", "Wedding Couple Portraits", "Wedding Details"],
    cover: "DWiBQFWkn5V",
    layout: "gallery",
  },
  {
    slug: "engagement-pre-wedding",
    number: "02",
    title: "Engagement & Pre-Wedding",
    short: "Your story before the wedding — rings, promises and couple portraits.",
    description: "Engagement ceremonies, pre-wedding shoots and relaxed couple portraits that tell the story of the two of you.",
    subcategories: ["Engagement", "Pre-Wedding", "Couple Portraits", "Save The Date"],
    cover: "DbXE3NGEp2Z",
    layout: "gallery",
  },
  {
    slug: "maternity",
    number: "03",
    title: "Maternity Photography",
    short: "Celebrating the wait — graceful portraits of motherhood.",
    description: "Outdoor and indoor maternity portraits, couple maternity sessions and creative concepts that celebrate the journey to parenthood.",
    subcategories: ["Outdoor Maternity", "Indoor Maternity", "Couple Maternity", "Creative Maternity Concepts"],
    cover: "Da9KGSNSpnm",
    layout: "gallery",
  },
  {
    slug: "baby-shower",
    number: "04",
    title: "Baby Shower Photography",
    short: "Seemantham, valaikappu and the blessings of family.",
    description: "The ceremony, the couple, the family blessings and the décor — every part of your baby shower, beautifully captured.",
    subcategories: ["Baby Shower Ceremony", "Couple Portraits", "Family Moments", "Decoration & Details"],
    cover: "DQxtVndkjdn",
    layout: "gallery",
  },
  {
    slug: "newborn-baby",
    number: "05",
    title: "Newborn & Baby Photography",
    short: "Tiny fingers, first smiles and every milestone after.",
    description: "Newborn sessions, baby milestones, portraits, kids photography and first birthdays — the little moments that pass too quickly.",
    subcategories: ["Newborn Photography", "Baby Milestones", "Baby Portraits", "Kids Photography", "First Birthday"],
    cover: "DSMFI-Gkos2",
    layout: "gallery",
  },
  {
    slug: "family-celebrations",
    number: "06",
    title: "Family & Celebrations",
    short: "Birthdays, functions and family portraits worth framing.",
    description: "Birthdays, family portraits, puberty and tonsure functions and housewarmings — the celebrations that bring everyone together.",
    subcategories: ["Birthday Photography", "Family Portraits", "Puberty Function", "Tonsure Function", "Housewarming"],
    cover: "DUR6UMnkm2g",
    layout: "gallery",
  },
  {
    slug: "albums-prints",
    number: "07",
    title: "Albums & Prints",
    short: "Premium albums, frames and calendars to hold in your hands.",
    description: "Wedding, maternity and baby albums, premium album designs, photo frames and calendars — your photographs, made to last.",
    subcategories: ["Wedding Albums", "Maternity Albums", "Baby Albums", "Premium Album Designs", "Photo Frames", "Calendars"],
    cover: "",
    layout: "albums",
  },
  {
    slug: "films",
    number: "08",
    title: "Films & Cinematic Videos",
    short: "Cinematic wedding films, highlights, teasers and reels.",
    description: "Wedding cinematic films, highlights, pre-wedding films, teasers, event films and Instagram reels.",
    subcategories: ["Wedding Cinematic Films", "Wedding Highlights", "Pre-Wedding Films", "Teaser Videos", "Event Films", "Instagram Reels"],
    cover: "DWvFklkEpxm",
    layout: "films",
  },
  {
    slug: "glamour-model",
    number: "09",
    title: "Glamour & Model Portfolio",
    short: "Fashion, glamour portraits and model portfolios.",
    description: "Fashion shoots, glamour portraits, model portfolios and creative concept photography.",
    subcategories: ["Fashion Photography", "Glamour Portraits", "Model Portfolio", "Creative Concepts"],
    cover: "DOYTXrFkiGY",
    layout: "gallery",
  },
];

/* ---------- Photos ---------- */

// [code, category, subcategory, width, height, featured?]
type Row = [string, string, string, number, number, boolean?];

const PHOTOS: Row[] = [
  // Wedding
  ["DWiBQFWkn5V", "wedding", "Traditional Wedding", 800, 800, true],
  ["DVulwFBEu7Z", "wedding", "Traditional Wedding", 800, 800],
  ["DWvFklkEpxm", "wedding", "Traditional Wedding", 800, 800],
  ["DbCd3CByJmj", "wedding", "Traditional Wedding", 640, 800],
  ["DS-gpmlElbs", "wedding", "Traditional Wedding", 800, 800],
  ["DWgiKKyEqMA", "wedding", "Candid Wedding", 800, 800],
  ["DWlqr4mEqX7", "wedding", "Candid Wedding", 800, 800],
  ["Da7Gm__ShYu", "wedding", "Candid Wedding", 640, 800],
  ["DTMynIfEmtv", "wedding", "Wedding Reception", 800, 800],
  ["DTOtfVVkorx", "wedding", "Wedding Reception", 800, 800],
  ["DVpVlITkpAo", "wedding", "Wedding Couple Portraits", 800, 800, true],
  ["DWjCvq0kvRs", "wedding", "Wedding Couple Portraits", 800, 800],
  ["DbDmp2YStY-", "wedding", "Wedding Couple Portraits", 640, 800],
  ["DbPjA89EhTm", "wedding", "Wedding Couple Portraits", 800, 800],
  ["DT9d4jREmNT", "wedding", "Wedding Couple Portraits", 800, 800],
  ["DWpvjdjkscK", "wedding", "Wedding Couple Portraits", 800, 800],
  ["DWsfZLukqHh", "wedding", "Wedding Couple Portraits", 800, 800],
  ["DbFB-06SYn7", "wedding", "Wedding Details", 640, 800],
  ["DTSUM9HkmNq", "wedding", "Wedding Details", 800, 800],
  ["DTAiw61EtWb", "wedding", "Wedding Details", 800, 800],
  ["DVNMHhFEjjZ", "wedding", "Wedding Details", 800, 800],
  // Engagement & Pre-Wedding
  ["DbLM1URpFWw", "engagement-pre-wedding", "Engagement", 640, 800],
  ["DVUohoPElqY", "engagement-pre-wedding", "Engagement", 800, 800],
  ["DVc0xuuEp6B", "engagement-pre-wedding", "Couple Portraits", 800, 800],
  ["DVFgwc9Ev8D", "engagement-pre-wedding", "Couple Portraits", 800, 800],
  ["DbXE3NGEp2Z", "engagement-pre-wedding", "Pre-Wedding", 800, 800, true],
  ["DWnPJ4MknWh", "engagement-pre-wedding", "Pre-Wedding", 800, 800],
  ["DbNsE_VkhQA", "engagement-pre-wedding", "Pre-Wedding", 800, 800],
  ["DVfOhbFkq8K", "engagement-pre-wedding", "Pre-Wedding", 800, 800],
  ["DbfLPMwknaW", "engagement-pre-wedding", "Save The Date", 800, 800],
  // Maternity
  ["Da9KGSNSpnm", "maternity", "Outdoor Maternity", 640, 800, true],
  ["DT_mJszkhR9", "maternity", "Couple Maternity", 800, 800],
  ["DUChXalEnTl", "maternity", "Creative Maternity Concepts", 800, 800],
  // Baby Shower
  ["DQxtVndkjdn", "baby-shower", "Family Moments", 640, 800, true],
  ["DR4dDEDEkpo", "baby-shower", "Family Moments", 800, 800],
  ["DRlUW3Gkoch", "baby-shower", "Family Moments", 800, 800],
  ["DQy_KkekoG5", "baby-shower", "Family Moments", 640, 800],
  ["DR3iOD8Ep7b", "baby-shower", "Family Moments", 800, 800],
  ["DRi7ibXEqqi", "baby-shower", "Family Moments", 800, 800],
  // Newborn & Baby
  ["DSMFI-Gkos2", "newborn-baby", "Baby Portraits", 800, 800, true],
  ["DU7N4DeErc9", "newborn-baby", "Baby Portraits", 800, 800],
  ["DUmi8pKEk4A", "newborn-baby", "Baby Milestones", 800, 800],
  ["DUj8k_UkpN3", "newborn-baby", "Baby Milestones", 800, 800],
  ["DUhLppKEiPi", "newborn-baby", "Kids Photography", 800, 800],
  ["DSTrYasEvcP", "newborn-baby", "Kids Photography", 800, 800],
  ["DSNKbD4kusZ", "newborn-baby", "Kids Photography", 800, 800],
  ["DNlBq4oSWk0", "newborn-baby", "Kids Photography", 800, 450],
  // Family & Celebrations
  ["DUR6UMnkm2g", "family-celebrations", "Family Portraits", 800, 800, true],
  // Glamour & Model
  ["DOYTXrFkiGY", "glamour-model", "Model Portfolio", 640, 800, true],
  ["DOUmcuHElXw", "glamour-model", "Model Portfolio", 640, 800],
  ["DOXSdfjEjTw", "glamour-model", "Model Portfolio", 640, 800],
  ["DQoih2JkhM1", "glamour-model", "Glamour Portraits", 640, 800],
  ["DQdEonYkk6L", "glamour-model", "Glamour Portraits", 800, 450],
  ["DOIHl0oEg9Q", "glamour-model", "Fashion Photography", 640, 800],
  ["DNrmZ3lZNin", "glamour-model", "Creative Concepts", 800, 450],
  ["DNjyx_VyF3T", "glamour-model", "Creative Concepts", 640, 800],
];

const photo = ([code, category, subcategory, width, height, featured]: Row, i: number): PortfolioItem => ({
  id: code,
  category,
  subcategory,
  title: `${subcategory} ${String(i + 1).padStart(2, "0")}`,
  image: `${PHOTO_BASE}/bcp-ig-${code}.webp`,
  thumbnail: `${PHOTO_BASE}/bcp-ig-${code}.webp`,
  alt: `${subcategory} photograph by Balloon Connect Photography`,
  type: "image",
  featured: !!featured,
  width,
  height,
});

/* ---------- Films & album videos (Instagram reels from @balloon_connect_photography) ---------- */

// [code, category, subcategory, title]
type Reel = [string, string, string, string];
const IG = (code: string) => `https://www.instagram.com/reel/${code}/`;

const REELS: Reel[] = [
  ["DbHrLEpSij0", "films", "Wedding Cinematic Films", "Wedding film"],
  ["Da4UU9SyunK", "films", "Wedding Cinematic Films", "Every wedding has a story"],
  ["DQ_ypi_ElEB", "films", "Wedding Cinematic Films", "Wedding film"],
  ["DbUuurqSDut", "films", "Wedding Highlights", "Post-wedding highlights"],
  ["DbZdbbWhtut", "films", "Wedding Highlights", "Post-wedding highlights"],
  ["DVAUHfoEsNk", "films", "Wedding Highlights", "Candid wedding highlights"],
  ["DS2iwkREkv3", "films", "Wedding Highlights", "Wedding in 360°"],
  ["Da-fkO0kwW7", "films", "Wedding Highlights", "Reception highlights"],
  ["DcpX4XYy-yB", "films", "Pre-Wedding Films", "Couple shoot"],
  ["DaJz12YysnM", "films", "Pre-Wedding Films", "Love story frames"],
  ["DTZmnBtkg6G", "films", "Pre-Wedding Films", "Post-wedding couple film"],
  ["DaYYA5RSHEW", "films", "Teaser Videos", "Behind the wedding film"],
  ["DZAlB1gyAFR", "films", "Event Films", "Maternity shoot, Bangalore"],
  ["De8QbWsSdyA", "films", "Event Films", "Maternity shoot, Udumalaipet"],
  ["Dajeeh1y9Be", "films", "Event Films", "Tiny kicks, big love"],
  ["Da2Ciabyaz0", "films", "Event Films", "Every child has a story"],
  ["DOTsVykEjSZ", "films", "Instagram Reels", "Collaboration shoot"],
  ["DYFG4VjyPxY", "films", "Instagram Reels", "Portrait retouching"],
  ["DTUUDMPks8G", "films", "Instagram Reels", "Before → after"],
  // Albums & Prints — album delivery and design videos
  ["DTCM5mckmUJ", "albums-prints", "Wedding Albums", "Wedding album delivered"],
  ["DZFbhWsS5Ph", "albums-prints", "Wedding Albums", "Wedding album delivery"],
  ["DYYoue-SyZl", "albums-prints", "Baby Albums", "Baby shower album"],
  ["DSB7bwckhcD", "albums-prints", "Baby Albums", "Baby shower album delivery"],
  ["DSuH-_aEqzf", "albums-prints", "Baby Albums", "Tiny smiles album"],
  ["DZeF8KzyxAD", "albums-prints", "Premium Album Designs", "Puberty ceremony album"],
  ["Dax00gnyFg0", "albums-prints", "Premium Album Designs", "Behind every album"],
  ["DXwPRxIyUQe", "albums-prints", "Premium Album Designs", "Delivered with love"],
  ["DNf_GABylJp", "albums-prints", "Premium Album Designs", "Album delivery"],
  ["DNhB_i-yMET", "albums-prints", "Premium Album Designs", "Album delivery"],
  ["DS8B52mkhXw", "albums-prints", "Photo Frames", "From phone to print"],
];

const reel = ([code, category, subcategory, title]: Reel): PortfolioItem => ({
  id: code,
  category,
  subcategory,
  title,
  image: "",
  thumbnail: "",
  alt: `${title} — video by Balloon Connect Photography`,
  type: "video",
  videoUrl: IG(code),
});

/* ---------- Clearly labelled temporary slots ---------- */

const slot = (category: string, subcategory: string): PortfolioItem => ({
  id: `slot-${category}-${subcategory.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  category,
  subcategory,
  title: subcategory,
  image: "",
  thumbnail: "",
  alt: `Photo coming soon — ${subcategory}`,
  type: "image",
  placeholder: true,
});

export const items: PortfolioItem[] = [...PHOTOS.map(photo), ...REELS.map(reel)];

/** Subcategories with no real content get one labelled slot so the filter is never empty. */
export function itemsIn(slug: string): PortfolioItem[] {
  const cat = getCategory(slug);
  if (!cat) return [];
  const real = items.filter((i) => i.category === slug);
  const slots = cat.subcategories.filter((s) => !real.some((i) => i.subcategory === s)).map((s) => slot(slug, s));
  return [...real, ...slots];
}

export const realCount = (slug: string) => items.filter((i) => i.category === slug).length;
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug);
export const getItem = (id: string) => items.find((i) => i.id === id);
export const coverOf = (c: PortfolioCategory) => (c.cover ? getItem(c.cover) : undefined);

/** Hero photographs (real, featured). */
export const heroPhotos = ["Da7Gm__ShYu", "Da9KGSNSpnm", "DOYTXrFkiGY", "DbCd3CByJmj", "DQxtVndkjdn"]
  .map(getItem)
  .filter(Boolean) as PortfolioItem[];

/** Turns an Instagram / YouTube / Vimeo URL into an embeddable player URL (no autoplay). */
export function embedUrl(url: string): string {
  const ig = url.match(/instagram\.com\/(?:reel|p|tv)\/([\w-]+)/);
  if (ig) return `https://www.instagram.com/reel/${ig[1]}/embed/`;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}?dnt=1`;
  return url;
}
