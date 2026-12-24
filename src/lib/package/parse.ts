/**
 * Rule-based understanding of a customer's free-text description (no AI model involved).
 * Handles several events with their own dates and times, budget, style, medium, albums and add-ons.
 */

export interface ParsedEvent {
  type: string;
  date?: string; // yyyy-mm-dd
  start?: string; // HH:MM
  end?: string;
}

export interface Requirements {
  events: ParsedEvent[];
  venue?: string;
  budget?: number;
  style?: "traditional" | "candid" | "both";
  medium?: "photo" | "video" | "both";
  /** undefined = not answered yet */
  albums?: boolean;
  albumSize?: "12x18" | "12x8";
  sheets?: number;
  /** rate-card ids; `addonsAnswered` marks that the question was dealt with (even with "none"). */
  addons: string[];
  addonsAnswered?: boolean;
  notes?: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const EVENT_RE = new RegExp(
  [
    "(pre[-\\s]?wedding)",
    "(post[-\\s]?wedding)",
    "(baby\\s*shower|seemantham|valaikappu|valaikaapu|godh\\s*bharai)",
    "(reception)",
    "(engagement|betrothal|nichayathartham|nischayathartham)",
    "(wedding|marriage|muhurtham|muhurtam)",
    "(maternity)",
    "(birthday|b'day|bday)",
    "(baby\\s*(?:shoot|photoshoot|photo\\s*shoot)|newborn|new\\s*born|kids?\\s*(?:shoot|photoshoot))",
    "(puberty|ritu\\s*kala|half\\s*saree|coming\\s*of\\s*age)",
    "(house[-\\s]?warming|gruhapravesam|griha\\s*pravesh)",
  ].join("|"),
  "gi",
);
const EVENT_TYPES = ["pre-wedding", "post-wedding", "baby-shower", "reception", "engagement", "wedding", "maternity", "birthday", "baby-shoot", "puberty", "housewarming"];

const monthNum = (s: string) => MONTHS[s] ?? MONTHS[s.slice(0, 3)];
const isoDate = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Resolve a day/month to the next occurrence on or after today. */
function resolveDate(day: number, month: number, today: Date, year?: number) {
  if (day < 1 || day > 31 || month < 1 || month > 12) return undefined;
  if (year) return isoDate(year, month, day);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  let y = today.getFullYear();
  if (new Date(y, month - 1, day).getTime() < t) y += 1;
  return isoDate(y, month, day);
}

export function parseDate(seg: string, today: Date): string | undefined {
  const lower = seg.toLowerCase();
  const mdy = new RegExp(`${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\s*(?::|am|pm))(?:,?\\s*(20\\d{2}))?`, "i").exec(lower);
  const dmy = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s*(20\\d{2}))?`, "i").exec(lower);
  // whichever form starts first wins ("5 March 6 AM" is 5 March, not March 6)
  if (dmy && (!mdy || dmy.index <= mdy.index)) return resolveDate(Number(dmy[1]), monthNum(dmy[2]), today, dmy[3] ? Number(dmy[3]) : undefined);
  if (mdy) return resolveDate(Number(mdy[2]), monthNum(mdy[1]), today, mdy[3] ? Number(mdy[3]) : undefined);
  const m = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}|\d{2}))?\b/.exec(lower);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : undefined;
    return resolveDate(Number(m[1]), Number(m[2]), today, y);
  }
  return undefined;
}

const to24 = (h: number, min: number, mer: string) => {
  let hh = h % 12;
  if (mer === "pm") hh += 12;
  return `${String(hh).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
};

export function parseTimes(seg: string): { start?: string; end?: string } {
  const s = seg.toLowerCase().replace(/\./g, "");
  const range = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–|—|till|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/.exec(s);
  if (range) {
    const h1 = Number(range[1]);
    const h2 = Number(range[4]);
    const m2 = range[6];
    let m1 = range[3] ?? m2;
    // "11 to 2 pm" → 11 am to 2 pm
    if (!range[3] && m1 === "pm" && h1 !== 12 && h1 > h2 && h2 !== 12) m1 = "am";
    if (h1 > 12 || h2 > 12) return {};
    return { start: to24(h1, Number(range[2] ?? 0), m1), end: to24(h2, Number(range[5] ?? 0), m2) };
  }
  const at = /(?:at|from|starts?(?:\s+at)?)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/.exec(s);
  if (at && Number(at[1]) <= 12) return { start: to24(Number(at[1]), Number(at[2] ?? 0), at[3]) };
  return {};
}

export function parseAmount(raw: string): number | undefined {
  const m = /(?:₹|rs\.?\s*|inr\s*)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l)?\b/i.exec(raw);
  if (!m) return undefined;
  let n = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] ?? "").toLowerCase();
  if (unit === "k" || unit === "thousand") n *= 1000;
  else if (unit.startsWith("l")) n *= 100000;
  return n > 0 && Number.isFinite(n) ? Math.round(n) : undefined;
}

export function parseMessage(text: string, today = new Date(), expecting?: string): Partial<Requirements> {
  const out: Partial<Requirements> = {};
  const lower = text.toLowerCase();

  // events (each with its own date + time window)
  const hits: { type: string; index: number; end: number }[] = [];
  EVENT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EVENT_RE.exec(text))) {
    const g = m.slice(1).findIndex((x) => x !== undefined);
    hits.push({ type: EVENT_TYPES[g], index: m.index, end: m.index + m[0].length });
  }
  if (hits.length) {
    const events: ParsedEvent[] = [];
    hits.forEach((h, i) => {
      const next = hits[i + 1];
      const after = text.slice(h.end, next ? next.index : undefined);
      const before = text.slice(i === 0 ? 0 : hits[i - 1].end, h.index);
      const joiner = /^[\s,&+]*(?:and|&|\+)?[\s,]*$/i.test(after);
      let date = parseDate(after, today);
      let times = parseTimes(after);
      if (!date && !times.start && !joiner) {
        date = parseDate(before, today);
        times = parseTimes(before);
      }
      events.push({ type: h.type, date, ...times });
    });
    // "wedding and reception on 22 Dec, 6 PM to 10 PM": a bare event name shares the next event's details
    for (let i = events.length - 2; i >= 0; i--) {
      const gap = text.slice(hits[i].end, hits[i + 1].index);
      if (!events[i].date && !events[i].start && /^[\s,&+]*(?:and|&|\+)?[\s,]*$/i.test(gap)) {
        events[i].date = events[i + 1].date;
        events[i].start = events[i + 1].start;
        events[i].end = events[i + 1].end;
      }
    }
    out.events = events;
  }

  // budget
  const bw = /budget/i.exec(text);
  if (bw) {
    const amt = parseAmount(text.slice(bw.index + 6, bw.index + 60).replace(/^[^\d₹]*?(?=(₹|rs|inr|\d))/i, ""));
    if (amt) out.budget = amt;
  }
  if (!out.budget && expecting === "budget") out.budget = parseAmount(text);
  if (!out.budget && /₹\s*\d/.test(text)) out.budget = parseAmount(text.slice(text.indexOf("₹")));

  // style
  const trad = /traditional/.test(lower);
  const cand = /candid/.test(lower);
  if (/\bboth\b/.test(lower) && expecting === "style") out.style = "both";
  else if (trad && cand) out.style = "both";
  else if (trad) out.style = "traditional";
  else if (cand) out.style = "candid";

  // medium
  const photo = /photograph|photo\b|photos\b/.test(lower);
  const video = /video|film|reel|cinemat/.test(lower);
  if (expecting === "medium" && /\bboth\b/.test(lower)) out.medium = "both";
  else if (photo && video) out.medium = "both";
  else if (video && !photo) out.medium = "video";
  else if (photo && !video) out.medium = "photo";

  // albums
  if (/\balbum/.test(lower)) {
    out.albums = !/(no|without|don'?t need|not need)\s+(an?\s+)?album/.test(lower);
  } else if (expecting === "albums") {
    if (/^\s*(no|nope|not now|skip|none|don'?t)/.test(lower)) out.albums = false;
    else if (/^\s*(yes|yeah|yep|sure|ok|okay|need|please)/.test(lower)) out.albums = true;
  }
  const size = /12\s*[x×]\s*18/.test(lower) ? "12x18" : /12\s*[x×]\s*8/.test(lower) ? "12x8" : undefined;
  if (size) out.albumSize = size;
  const sheets = /(\d{2})\s*sheets?/.exec(lower);
  if (sheets) out.sheets = Number(sheets[1]);

  // add-ons
  const addons: string[] = [];
  if (/calendar/.test(lower)) addons.push("calendar");
  if (/premium\s*pen\s*drive|premium\s*pendrive/.test(lower)) addons.push("pendrive-premium");
  else if (/pen\s*drive|pendrive/.test(lower)) addons.push("pendrive");
  if (/12\s*[x×]\s*8\s*frame/.test(lower)) addons.push("frame-12x8");
  if (/12\s*[x×]\s*10\s*frame/.test(lower)) addons.push("frame-12x10");
  if (/12\s*[x×]\s*18\s*frame/.test(lower)) addons.push("frame-12x18");
  if (/outdoor/.test(lower)) addons.push("outdoor");
  if (/\bframes?\b/.test(lower) && !addons.some((a) => a.startsWith("frame"))) addons.push("frame-12x8");
  if (addons.length) out.addons = [...new Set(addons)];

  return out;
}

export function mergeRequirements(a: Requirements, b: Partial<Requirements>): Requirements {
  const events = [...a.events];
  for (const e of b.events ?? []) {
    // fill the first matching event that lacks details, otherwise add a new one
    const same = events.filter((x) => x.type === e.type);
    const slot = same.find((x) => !x.date) ?? same.find((x) => x.date === e.date && x.date);
    if (slot) {
      slot.date = e.date ?? slot.date;
      slot.start = e.start ?? slot.start;
      slot.end = e.end ?? slot.end;
    } else events.push({ ...e });
  }
  return {
    ...a,
    ...Object.fromEntries(Object.entries(b).filter(([k, v]) => k !== "events" && k !== "addons" && v !== undefined)),
    events,
    addons: [...new Set([...a.addons, ...(b.addons ?? [])])],
  };
}

export const emptyRequirements = (): Requirements => ({ events: [], addons: [] });
