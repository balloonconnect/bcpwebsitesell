/**
 * BCP internal item price list — ADMIN ONLY. This file is bundled only as the starting list shown in the admin panel
 * (Item prices tab); the saved, editable copy lives in the backend and is never returned to the public site.
 */
export interface ItemPrice {
  id: string;
  category: string;
  name: string;
  /** Rupees. */
  price: number;
  /** e.g. "Half day", "per sheet". */
  unit?: string;
}

const row = (category: string, name: string, price: number, unit = ""): ItemPrice => ({
  id: `${category}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  category, name, price, unit,
});

export const DEFAULT_ITEM_PRICES: ItemPrice[] = [
  row("Photography", "Traditional Photographer", 4500, "Half day"),
  row("Photography", "Traditional Photographer", 9000, "Full day"),
  row("Photography", "Candid Photographer", 6000, "Half day"),
  row("Photography", "Candid Photographer", 12000, "Full day"),
  row("Videography", "Traditional Videographer", 4500, "Half day"),
  row("Videography", "Traditional Videographer", 9000, "Full day"),
  row("Videography", "Candid Videographer", 6000, "Half day"),
  row("Videography", "Candid Videographer", 12000, "Full day"),
  row("12×18 Album", "20 Sheets", 3600),
  row("12×18 Album", "30 Sheets", 4800),
  row("12×18 Album", "40 Sheets", 6000),
  row("12×18 Album", "50 Sheets", 7200),
  row("12×18 Album", "SPL Album", 5400),
  row("12×18 Album", "Extra Sheet", 700, "per sheet"),
  row("12×8 Album", "20 Sheets", 2400),
  row("12×8 Album", "30 Sheets", 3240),
  row("12×8 Album", "40 Sheets", 4080),
  row("12×8 Album", "50 Sheets", 5040),
  row("12×8 Album", "Extra Sheet", 450, "per sheet"),
  row("Photo Frame", "12×8 Inch", 600),
  row("Photo Frame", "12×10 Inch", 650),
  row("Photo Frame", "12×12 Inch", 750),
  row("Photo Frame", "10×15 Inch", 850),
  row("Photo Frame", "12×15 Inch", 950),
  row("Photo Frame", "12×18 Inch", 1100),
  row("Photo Frame", "14×20 Inch", 1350),
  row("Photo Frame", "16×20 Inch", 1550),
  row("Photo Frame", "16×24 Inch", 1800),
  row("Photo Frame", "18×24 Inch", 2000),
  row("Photo Frame", "20×24 Inch", 2200),
  row("Photo Frame", "20×30 Inch", 2500),
  row("Calendar", "A3 Calendar – 3 Sheets", 500),
  row("Calendar", "A3 Calendar – 6 Sheets", 700),
  row("Video Editing", "Video Editing – Up to 2 Hours", 4000),
  row("Video Editing", "Video Editing – Up to 3 Hours", 5500),
  row("Video Editing", "Highlight Video", 2000),
  row("LED Lighting", "6×4 LED Screen", 10000),
  row("LED Lighting", "8×6 LED Screen", 14000),
  row("Drone", "Drone", 6000, "Half day"),
  row("Drone", "Drone", 12000, "Full day"),
  row("Outdoor", "Outdoor Photoshoot", 4500),
  row("Additional Products", "Album Bag", 500),
].map((p, i, all) => {
  // make ids unique when name repeats within a category (half/full day)
  const n = all.slice(0, i).filter((q) => q.id === p.id).length;
  return n ? { ...p, id: `${p.id}-${(p.unit || String(n + 1)).toLowerCase().replace(/[^a-z0-9]+/g, "-")}` } : p;
});

export const itemLabel = (p: Pick<ItemPrice, "category" | "name" | "unit">) =>
  `${p.category === "Photo Frame" || p.category.includes("Album") ? `${p.category} – ` : ""}${p.name}${p.unit ? ` (${p.unit})` : ""}`;
