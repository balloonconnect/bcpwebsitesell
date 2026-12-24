import { catalogue, eventLabel, serviceById, type Catalogue, type Discount, type Service } from "../../data/pricing";
import type { EventEntry, PackageState } from "./types";

/* ───────────── helpers ───────────── */

export const formatINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export const toMinutes = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

/** Duration in hours (null when either time is missing or the range is invalid). */
export const durationHours = (start: string, end: string) => {
  const a = toMinutes(start);
  const b = toMinutes(end);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  return (b - a) / 60;
};

export const formatTime = (t: string) => {
  const m = toMinutes(t);
  if (Number.isNaN(m)) return "";
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return `${((h + 11) % 12) + 1}:${mm} ${h < 12 ? "AM" : "PM"}`;
};

export const formatDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
};

/** "Wedding", or "Wedding 2" when the same event type appears more than once. */
export function eventName(events: EventEntry[], ev: EventEntry, cat: Catalogue = catalogue) {
  const same = events.filter((e) => e.type === ev.type);
  const base = eventLabel(ev.type, cat);
  return same.length > 1 ? `${base} ${same.indexOf(ev) + 1}` : base;
}

/* ───────────── state transitions (pure) ───────────── */

/** Toggle a per-event service. Selecting one half/full option removes its conflicting twin for that event. */
export function toggleEventService(state: PackageState, eventId: string, serviceId: string, cat: Catalogue = catalogue): PackageState {
  const svc = serviceById(serviceId, cat);
  if (!svc || !svc.enabled) return state;
  const current = { ...(state.eventServices[eventId] ?? {}) };
  if (current[serviceId]) {
    delete current[serviceId];
  } else {
    if (svc.conflictKey) {
      for (const other of cat.services) {
        if (other.id !== svc.id && other.conflictKey === svc.conflictKey) delete current[other.id];
      }
    }
    current[serviceId] = 1;
  }
  return { ...state, eventServices: { ...state.eventServices, [eventId]: current } };
}

export function setEventServiceQty(state: PackageState, eventId: string, serviceId: string, qty: number): PackageState {
  const current = { ...(state.eventServices[eventId] ?? {}) };
  if (!current[serviceId]) return state;
  current[serviceId] = Math.min(20, Math.max(1, Math.floor(qty) || 1));
  return { ...state, eventServices: { ...state.eventServices, [eventId]: current } };
}

export function toggleExtra(state: PackageState, serviceId: string): PackageState {
  const extras = { ...state.extras };
  if (extras[serviceId]) delete extras[serviceId];
  else extras[serviceId] = 1;
  return { ...state, extras };
}

export function setExtraQty(state: PackageState, serviceId: string, qty: number): PackageState {
  if (!state.extras[serviceId]) return state;
  return { ...state, extras: { ...state.extras, [serviceId]: Math.min(500, Math.max(1, Math.floor(qty) || 1)) } };
}

/* ───────────── pricing engine ───────────── */

export type LineGroup = "Photography" | "Videography" | "Albums" | "Frames" | "Add-ons";

export interface QuoteLine {
  key: string;
  group: LineGroup;
  serviceId: string;
  eventId?: string;
  label: string;
  detail?: string;
  unitPrice: number;
  qty: number;
  total: number;
}

export interface QuoteRequestLine {
  key: string;
  label: string;
  qty: number;
}

export interface Quote {
  lines: QuoteLine[];
  /** Selected items with no configured rate — listed, never priced. */
  quoteLines: QuoteRequestLine[];
  subtotal: number;
  discount: number;
  discountLabel: string;
  /** Added to the discounted subtotal (rules.markupPercent). Not shown per item. */
  markup: number;
  markupPercent: number;
  total: number;
  schedule: { id: string; label: string; pct: number; when: string; amount: number }[];
  count: number;
  warnings: string[];
  notes: string[];
}

const GROUP_BY: Record<string, LineGroup> = { photography: "Photography", videography: "Videography", album: "Albums", frame: "Frames", addon: "Add-ons" };
export const LINE_GROUPS: LineGroup[] = ["Photography", "Videography", "Albums", "Frames", "Add-ons"];

export function findDiscount(code: string, cat: Catalogue = catalogue): Discount | undefined {
  const c = code.trim().toLowerCase();
  if (!c) return undefined;
  return cat.discounts.find((d) => d.enabled && d.code.toLowerCase() === c);
}

/** THE single price calculation used by the builder, assistant, live panel, summary, WhatsApp text and PDF. */
export function computeQuote(state: PackageState, cat: Catalogue = catalogue): Quote {
  const lines: QuoteLine[] = [];
  const quoteLines: QuoteRequestLine[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];

  const push = (svc: Service, qty: number, eventId?: string, evLabel?: string) => {
    if (!svc.enabled || qty < 1) return;
    if (svc.price === null) {
      quoteLines.push({ key: `${eventId ?? "pkg"}:${svc.id}`, label: svc.name, qty });
      return;
    }
    lines.push({
      key: `${eventId ?? "pkg"}:${svc.id}`,
      group: GROUP_BY[svc.group] ?? "Add-ons",
      serviceId: svc.id,
      eventId,
      label: evLabel ? `${svc.name} — ${evLabel}` : svc.name,
      detail: svc.detail,
      unitPrice: svc.price,
      qty,
      total: svc.price * qty,
    });
  };

  for (const ev of state.events) {
    const sel = state.eventServices[ev.id] ?? {};
    for (const [sid, qty] of Object.entries(sel)) {
      const svc = serviceById(sid, cat);
      if (svc) push(svc, qty, ev.id, eventName(state.events, ev, cat));
    }
  }
  for (const [sid, qty] of Object.entries(state.extras)) {
    const svc = serviceById(sid, cat);
    if (svc) push(svc, qty);
  }

  // order by group, then insertion
  lines.sort((a, b) => LINE_GROUPS.indexOf(a.group) - LINE_GROUPS.indexOf(b.group));

  const subtotal = lines.reduce((s, l) => s + l.total, 0);

  let discount = 0;
  let discountLabel = "";
  const d = findDiscount(state.promo, cat);
  if (d && subtotal > 0 && subtotal >= (d.minSubtotal ?? 0)) {
    discount = d.type === "percent" ? Math.round((subtotal * d.value) / 100) : Math.min(subtotal, d.value);
    discountLabel = d.label;
  } else if (d && d.minSubtotal && subtotal < d.minSubtotal) {
    warnings.push(`Code ${d.code} needs a subtotal of at least ${formatINR(d.minSubtotal)}.`);
  } else if (state.promo.trim() && !d) {
    warnings.push("That discount code isn't valid.");
  }

  const markupPercent = cat.rules.markupPercent ?? 0;
  const base = Math.max(0, subtotal - discount);
  const markup = Math.round((base * markupPercent) / 100);
  const total = base + markup;

  // 10 / 50 / 30 / 10 — last instalment takes the rounding remainder so the parts always add up to the total.
  let allocated = 0;
  const schedule = cat.payment.map((p, i) => {
    const amount = i === cat.payment.length - 1 ? total - allocated : Math.round((total * p.pct) / 100);
    allocated += amount;
    return { ...p, amount };
  });

  // soft warnings
  for (const size of ["12x18", "12x8"] as const) {
    const extra = Object.keys(state.extras).some((id) => serviceById(id, cat)?.size === size && serviceById(id, cat)?.extraSheet);
    const base = Object.keys(state.extras).some((id) => serviceById(id, cat)?.size === size && !serviceById(id, cat)?.extraSheet);
    if (extra && !base) warnings.push(`Extra ${size === "12x18" ? "12×18" : "12×8"} sheets are selected without a matching album.`);
  }
  if (state.extras["frame-12x18"]) notes.push("12×18 frame rate will be verified by BCP before confirmation.");
  if (state.extras["outdoor"]) notes.push("Outdoor photoshoot: travel charges are extra and will be quoted by BCP.");
  if (quoteLines.length) notes.push("Items marked “Request a Quote” are not included in the estimated total.");

  return {
    lines,
    quoteLines,
    subtotal,
    discount,
    discountLabel,
    markup,
    markupPercent,
    total,
    schedule,
    count: lines.length + quoteLines.length,
    warnings,
    notes,
  };
}

export const isEmptyPackage = (s: PackageState) =>
  s.events.length === 0 && Object.keys(s.extras).length === 0 && Object.values(s.eventServices).every((v) => Object.keys(v).length === 0);
