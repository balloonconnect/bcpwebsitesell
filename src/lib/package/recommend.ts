/**
 * Rule-based package recommender. Uses ONLY the catalogue prices, never exceeds a stated budget
 * silently, and explains every suggestion. Everything it returns is editable by the customer.
 */
import { catalogue, eventLabel, serviceById, type Catalogue, type Service } from "../../data/pricing";
import { computeQuote, durationHours, eventName, formatINR } from "./engine";
import type { Requirements } from "./parse";
import { emptyState, newEvent, type EventEntry, type PackageState } from "./types";

export interface RecItem {
  id: string;
  eventId?: string; // present for per-event services
  serviceId: string;
  qty: number;
  reason: string;
}

export interface Upgrade {
  id: string;
  title: string;
  why: string;
  delta: number;
  withinBudget: boolean | null;
  apply: { eventId?: string; remove?: string[]; add: string; qty?: number };
}

export interface Recommendation {
  events: EventEntry[];
  items: RecItem[];
  notes: string[];
  upgrades: Upgrade[];
  budget?: number;
  /** negative = under budget, positive = over */
  overBudget: boolean;
}

const svc = (id: string, cat: Catalogue) => serviceById(id, cat) as Service;
const sizeLabel = (s: string) => (s === "12x18" ? "12×18" : "12×8");

export const stateFromRecommendation = (rec: Recommendation, accepted: RecItem[], notes: string[]): PackageState => {
  const st = emptyState();
  st.events = rec.events;
  for (const it of accepted) {
    if (it.eventId) st.eventServices[it.eventId] = { ...(st.eventServices[it.eventId] ?? {}), [it.serviceId]: it.qty };
    else st.extras[it.serviceId] = it.qty;
  }
  st.source = "assistant";
  st.sourceLabel = "Smart Package Assistant";
  st.assistantNotes = notes;
  return st;
};

export function recommend(req: Requirements, cat: Catalogue = catalogue): Recommendation {
  const events: EventEntry[] = req.events.map((e) => newEvent(e.type, { date: e.date ?? "", start: e.start ?? "", end: e.end ?? "", venue: req.venue ?? "", location: "" }));
  const notes: string[] = [];
  const items: RecItem[] = [];
  const style = req.style ?? "traditional";
  const medium = req.medium ?? "photo";
  const wantPhoto = medium === "photo" || medium === "both";
  const wantVideo = medium === "video" || medium === "both";
  const styles: ("traditional" | "candid")[] = style === "both" ? ["traditional", "candid"] : [style];

  if (!req.style) notes.push("You didn't choose a style, so traditional coverage is suggested. Add candid in the upgrades if you'd like both.");

  const coverageFor = (ev: EventEntry): "half" | "full" => {
    const h = durationHours(ev.start, ev.end);
    return h !== null && h > cat.rules.halfDayMaxHours ? "full" : "half";
  };
  let n = 0;
  const add = (serviceId: string, qty: number, reason: string, eventId?: string) => items.push({ id: `r${n++}`, serviceId, qty, reason, eventId });

  for (const ev of events) {
    const h = durationHours(ev.start, ev.end);
    const cov = coverageFor(ev);
    const name = eventName(events, ev, cat);
    const span = h === null ? "time not given yet" : `${Number.isInteger(h) ? h : h.toFixed(1)}-hour ${name.toLowerCase()}`;
    const why = (kind: string, style: string) =>
      `${style === "traditional" ? "Traditional" : "Candid"} ${kind} for your ${span}; a ${cov === "half" ? "half" : "full"} day fits ${h === null ? "by default until you add timings" : `(up to ${cat.rules.halfDayMaxHours} hours = half day)`}.`;
    for (const st of styles) {
      if (wantPhoto) add(`ph-${st}-${cov}`, 1, why("photography", st), ev.id);
      if (wantVideo) add(`vd-${st}-${cov}`, 1, why("videography", st), ev.id);
    }
  }

  const albumSize = req.albumSize ?? cat.rules.defaultAlbumSize;
  if (req.albums) {
    const sheets = [20, 30, 40, 50].includes(req.sheets ?? 0) ? (req.sheets as number) : 20;
    add(`alb-${albumSize}-${sheets}`, 1, `${sizeLabel(albumSize)} album with ${sheets} sheets${req.sheets ? " as you asked" : " — the smallest option, so you can upgrade if you want more pages"}.`);
  }
  for (const a of req.addons) if (serviceById(a, cat)?.enabled) add(a, 1, "You asked for this add-on.");

  const toState = (list: RecItem[]) => stateFromRecommendation({ events, items: [], notes: [], upgrades: [], overBudget: false }, list, []);
  const totalOf = (list: RecItem[]) => computeQuote(toState(list), cat).total;

  // Budget fitting: step down one change at a time, never silently overspending.
  let overBudget = false;
  const budget = req.budget;
  let work = [...items];
  if (budget) {
    const log = (m: string) => notes.push(m);
    const steps: (() => boolean)[] = [
      // 1. smaller album format
      () => {
        const a = work.find((i) => svc(i.serviceId, cat).group === "album" && svc(i.serviceId, cat).size === "12x18" && !svc(i.serviceId, cat).extraSheet);
        const s = a && svc(a.serviceId, cat);
        const alt = s && serviceById(`alb-12x8-${s.sheets}`, cat);
        if (!a || !alt) return false;
        a.serviceId = alt.id;
        a.reason = `Changed to a ${alt.name} to stay within your budget.`;
        log(`To fit ${formatINR(budget)}, the album was reduced to ${alt.name}.`);
        return true;
      },
      // 2. fewer album sheets
      () => {
        const a = work.find((i) => svc(i.serviceId, cat).group === "album" && (svc(i.serviceId, cat).sheets ?? 0) > 20);
        const s = a && svc(a.serviceId, cat);
        const alt = s && serviceById(`alb-${s.size}-20`, cat);
        if (!a || !alt) return false;
        a.serviceId = alt.id;
        a.reason = "Reduced to 20 sheets to stay within your budget.";
        log("The album was reduced to 20 sheets to fit your budget.");
        return true;
      },
      // 3. full day → half day
      () => {
        const a = work.find((i) => i.eventId && svc(i.serviceId, cat).coverage === "full");
        const s = a && svc(a.serviceId, cat);
        const alt = s && serviceById(s.id.replace("-full", "-half"), cat);
        if (!a || !alt) return false;
        a.serviceId = alt.id;
        a.reason = `Changed to half day to stay within your budget.`;
        log(`A full-day service was changed to half day to fit your budget.`);
        return true;
      },
      // 4. drop videography (last event first)
      () => {
        const idx = [...work].reverse().findIndex((i) => svc(i.serviceId, cat).group === "videography");
        if (idx < 0) return false;
        const [removed] = work.splice(work.length - 1 - idx, 1);
        log(`${svc(removed.serviceId, cat).name} was left out to fit your budget — you can add it back from the upgrades.`);
        return true;
      },
      // 5. drop candid on non-primary events
      () => {
        const primary = events.find((e) => e.type === "wedding")?.id ?? events[0]?.id;
        const idx = [...work].reverse().findIndex((i) => i.eventId && i.eventId !== primary && svc(i.serviceId, cat).style === "candid" && svc(i.serviceId, cat).group === "photography");
        if (idx < 0) return false;
        const [removed] = work.splice(work.length - 1 - idx, 1);
        log(`Candid photography for one event was left out to fit your budget (${svc(removed.serviceId, cat).name}).`);
        return true;
      },
      // 6. drop add-ons
      () => {
        const idx = work.findIndex((i) => !i.eventId && ["frame", "addon"].includes(svc(i.serviceId, cat).group));
        if (idx < 0) return false;
        const [removed] = work.splice(idx, 1);
        log(`${svc(removed.serviceId, cat).name} was left out to fit your budget.`);
        return true;
      },
      // 7. drop the album
      () => {
        const idx = work.findIndex((i) => svc(i.serviceId, cat).group === "album");
        if (idx < 0) return false;
        work.splice(idx, 1);
        log("The album was left out to fit your budget. You can add one back from the upgrades.");
        return true;
      },
      // 8. last resort: drop remaining candid photography where traditional coverage is kept for the same event
      () => {
        const idx = [...work].reverse().findIndex((i) => i.eventId && svc(i.serviceId, cat).style === "candid" && svc(i.serviceId, cat).group === "photography" && work.some((o) => o.eventId === i.eventId && svc(o.serviceId, cat).style === "traditional" && svc(o.serviceId, cat).group === "photography"));
        if (idx < 0) return false;
        const [removed] = work.splice(work.length - 1 - idx, 1);
        log(`${svc(removed.serviceId, cat).name} was left out to fit your budget — traditional coverage is kept for that event.`);
        return true;
      },
    ];
    let guard = 0;
    for (const step of steps) {
      while (totalOf(work) > budget && guard++ < 40 && step());
      if (totalOf(work) <= budget) break;
    }
    if (totalOf(work) > budget) {
      overBudget = true;
      notes.push(`Even the smallest package from the rate card is above ${formatINR(budget)}. This is the smallest suggestion — we won't go over your budget without your permission.`);
    }
  }

  // Optional upgrades (never included in the total)
  const total = totalOf(work);
  const ups: Upgrade[] = [];
  const k = 1 + (cat.rules.markupPercent ?? 0) / 100;
  const fits = (delta: number) => (budget ? total + Math.round(delta * k) <= budget : null);
  for (const ev of events) {
    const name = eventName(events, ev, cat);
    const mine = work.filter((i) => i.eventId === ev.id);
    const phTrad = mine.find((i) => svc(i.serviceId, cat).group === "photography" && svc(i.serviceId, cat).style === "traditional");
    const phCand = mine.find((i) => svc(i.serviceId, cat).group === "photography" && svc(i.serviceId, cat).style === "candid");
    const hasVideo = mine.some((i) => svc(i.serviceId, cat).group === "videography");
    const cov = coverageFor(ev);
    if (wantPhoto && !phCand) {
      const s = svc(`ph-candid-${cov}`, cat);
      ups.push({ id: `u-cand-${ev.id}`, title: `Add candid photography — ${name}`, why: "Natural, unposed moments alongside the traditional coverage.", delta: s.price ?? 0, withinBudget: fits(s.price ?? 0), apply: { eventId: ev.id, add: s.id } });
    }
    if (wantPhoto && !phTrad) {
      const s = svc(`ph-traditional-${cov}`, cat);
      ups.push({ id: `u-trad-${ev.id}`, title: `Add traditional photography — ${name}`, why: "Rituals, family portraits and group photos.", delta: s.price ?? 0, withinBudget: fits(s.price ?? 0), apply: { eventId: ev.id, add: s.id } });
    }
    if (!hasVideo && medium === "photo") {
      const sid = `vd-traditional-${cov}`;
      const s = svc(sid, cat);
      ups.push({ id: `u-vid-${ev.id}`, title: `Add traditional videography — ${name}`, why: "Video coverage of the same event.", delta: s.price ?? 0, withinBudget: fits(s.price ?? 0), apply: { eventId: ev.id, add: sid } });
    }
    const p = phTrad ?? phCand;
    if (p && svc(p.serviceId, cat).coverage === "half") {
      const full = serviceById(p.serviceId.replace("-half", "-full"), cat);
      const half = svc(p.serviceId, cat);
      if (full?.price != null && half.price != null) {
        ups.push({ id: `u-full-${ev.id}`, title: `Upgrade to full day — ${name}`, why: "Longer coverage for events that run past the half-day window.", delta: full.price - half.price, withinBudget: fits(full.price - half.price), apply: { eventId: ev.id, remove: [half.id], add: full.id } });
      }
    }
  }
  const alb = work.find((i) => svc(i.serviceId, cat).group === "album" && svc(i.serviceId, cat).sheets);
  if (alb) {
    const cur = svc(alb.serviceId, cat);
    const next = serviceById(`alb-${cur.size}-${(cur.sheets ?? 0) + 10}`, cat);
    if (next?.price != null && cur.price != null)
      ups.push({ id: "u-album", title: `More pages: ${next.name}`, why: "Ten more sheets for more of your story.", delta: next.price - cur.price, withinBudget: fits(next.price - cur.price), apply: { remove: [cur.id], add: next.id } });
  } else if (req.albums !== false) {
    const a = svc(`alb-12x8-20`, cat);
    ups.push({ id: "u-album-add", title: `Add an album: ${a.name}`, why: "A printed album to keep.", delta: a.price ?? 0, withinBudget: fits(a.price ?? 0), apply: { add: a.id } });
  }
  for (const id of ["calendar", "pendrive-premium"]) {
    if (!work.some((i) => i.serviceId === id)) {
      const s = svc(id, cat);
      ups.push({ id: `u-${id}`, title: `Add ${s.name}`, why: id === "calendar" ? "Turn a favourite photo into a year-round keepsake." : "Premium storage for your digital copies.", delta: s.price ?? 0, withinBudget: fits(s.price ?? 0), apply: { add: id } });
    }
  }

  for (const u of ups) u.delta = Math.round(u.delta * k);
  return { events, items: work, notes, upgrades: ups.slice(0, 8), budget, overBudget };
}

/** Alternatives the customer can swap a recommended item for (same group / conflict key). */
export function alternativesFor(item: RecItem, cat: Catalogue = catalogue): Service[] {
  const s = serviceById(item.serviceId, cat);
  if (!s) return [];
  if (s.conflictKey) return cat.services.filter((x) => x.enabled && x.conflictKey === s.conflictKey);
  if (s.group === "album" && !s.extraSheet) return cat.services.filter((x) => x.enabled && x.group === "album" && !x.extraSheet);
  if (s.group === "frame") return cat.services.filter((x) => x.enabled && x.group === "frame");
  return [s];
}

export const eventTitle = (type: string) => eventLabel(type);
