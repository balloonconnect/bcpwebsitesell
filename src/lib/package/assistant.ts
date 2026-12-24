import { formatDate, formatTime } from "@/lib/package/engine";
import { mergeRequirements, parseDate, parseMessage, parseTimes, type Requirements } from "@/lib/package/parse";
import { recommend } from "@/lib/package/recommend";
import { initialAssistant, type AssistantState, type Slot } from "@/lib/package/store";
import { eventLabel } from "@/data/pricing";

/* ───────────── conversation logic (pure) ───────────── */

const GREETING = "Hi! I'm the BCP Smart Package Assistant. I'll ask a few questions and build a package from the BCP rate card. You can answer one at a time — or describe everything in one message.";

const skipLike = (t: string) => /^\s*(skip|not sure|don'?t know|later|tbd|n\/?a|no idea|no\b|none|nothing|nope)|not (yet )?(decided|fixed|sure|finalised|finalized)/i.test(t);

function missing(req: Requirements, key: "date" | "time") {
  return req.events.filter((e) => (key === "date" ? !e.date : !e.start || !e.end));
}

export function nextSlot(req: Requirements, done: Slot[]): Slot | null {
  const d = (s: Slot) => done.includes(s);
  if (!req.events.length) return "events";
  if (missing(req, "date").length && !d("dates")) return "dates";
  if (missing(req, "time").length && !d("times")) return "times";
  if (!req.venue && !d("venue")) return "venue";
  if (req.budget === undefined && !d("budget")) return "budget";
  if (!req.style && !d("style")) return "style";
  if (!req.medium && !d("medium")) return "medium";
  if (req.albums === undefined && !d("albums")) return "albums";
  if (!req.addonsAnswered && !req.addons.length && !d("addons")) return "addons";
  if (!d("notes")) return "notes";
  return null;
}

const names = (req: Requirements, list: Requirements["events"]) => list.map((e) => eventLabel(e.type)).join(", ");

function question(slot: Slot, req: Requirements): string {
  switch (slot) {
    case "events": return "What event are you planning? Is it an Engagement, Wedding, Reception — or multiple events?";
    case "dates": return `What are your event dates?${req.events.length > 1 ? ` I still need the date for: ${names(req, missing(req, "date"))}.` : ""}`;
    case "times": return `What are the start and end times for each event? For example “6 PM to 9 PM”.${missing(req, "time").length > 1 ? ` Still needed: ${names(req, missing(req, "time"))}.` : ""}`;
    case "venue": return "Where is the venue?";
    case "budget": return "What is your approximate budget? (Say “skip” if you'd rather see options first.)";
    case "style": return "Do you prefer Traditional, Candid or Both?";
    case "medium": return "Do you need photography, videography or both?";
    case "albums": return "Do you need an album?";
    case "addons": return "Do you need frames, a calendar, a pendrive or other add-ons? (Say “no” to skip.)";
    case "notes": return "Any special requirements? (Say “no” to skip.)";
  }
}

let mid = 0;
const msg = (from: "bot" | "user", text: string) => ({ id: ++mid, from, text });

export function startConversation(): AssistantState {
  const a = initialAssistant();
  const slot = nextSlot(a.req, a.done)!;
  return { ...a, messages: [msg("bot", GREETING), msg("bot", question(slot, a.req))], expecting: slot };
}

export function generate(a: AssistantState): AssistantState {
  const rec = recommend(a.req);
  return { ...a, rec, items: rec.items, removed: [], applied: [], expecting: null };
}

export function respond(a: AssistantState, text: string, today = new Date()): AssistantState {
  const messages = [...a.messages, msg("user", text)];
  const exp = a.expecting;
  const parsed = parseMessage(text, today, exp ?? undefined);
  let req = mergeRequirements(a.req, parsed);
  const done = [...a.done];
  const mark = (s: Slot) => !done.includes(s) && done.push(s);
  let stuck = false;

  if (exp === "dates" || exp === "times") {
    if (skipLike(text)) mark(exp);
    else if (!parsed.events?.length) {
      // answer without an event name → apply to the first event that is missing it
      const target = missing(req, exp === "dates" ? "date" : "time")[0];
      const date = exp === "dates" ? parseDate(text, today) : undefined;
      const t = exp === "times" ? parseTimes(text) : {};
      if (target && (date || t.start)) {
        req = { ...req, events: req.events.map((e) => (e === target ? { ...e, date: date ?? e.date, start: t.start ?? e.start, end: t.end ?? e.end } : e)) };
      } else stuck = true;
    }
  } else if (exp === "events" && !parsed.events?.length) stuck = true;
  else if (exp === "venue") {
    if (!skipLike(text)) req = { ...req, venue: text.trim().slice(0, 120) };
    mark("venue");
  } else if (exp === "budget") {
    if (req.budget === undefined) {
      if (skipLike(text) || /flexible|open/i.test(text)) mark("budget");
      else stuck = true;
    }
  } else if (exp === "style") {
    if (!req.style) {
      if (skipLike(text)) mark("style");
      else stuck = true;
    }
  } else if (exp === "medium") {
    if (!req.medium) {
      if (skipLike(text)) mark("medium");
      else stuck = true;
    }
  } else if (exp === "albums") {
    if (parsed.albumSize || parsed.sheets) req = { ...req, albums: true };
    if (req.albums === undefined) stuck = true;
  } else if (exp === "addons") {
    req = { ...req, addonsAnswered: true };
    mark("addons");
  } else if (exp === "notes") {
    if (!skipLike(text)) req = { ...req, notes: text.trim().slice(0, 300) };
    mark("notes");
  }

  const slot = nextSlot(req, done);
  const base: AssistantState = { ...a, messages, req, done };
  if (stuck && exp) {
    return { ...base, messages: [...messages, msg("bot", `Sorry, I couldn't pick that up. ${question(exp, req)}`)], expecting: exp };
  }
  if (!slot) {
    return generate({ ...base, messages: [...messages, msg("bot", "Thanks — I have what I need. Here's a package built only from the BCP rate card. Everything is editable.")] });
  }
  return { ...base, messages: [...messages, msg("bot", question(slot, req))], expecting: slot };
}

export const CHIPS: Partial<Record<Slot, string[]>> = {
  events: ["Engagement", "Wedding", "Reception", "Wedding and reception", "Baby shower", "Maternity", "Birthday"],
  style: ["Traditional", "Candid", "Both"],
  medium: ["Photography", "Videography", "Both"],
  albums: ["Yes, I need an album", "No album"],
  addons: ["Calendar", "Frames", "Pendrive", "No add-ons"],
  venue: ["Skip"],
  budget: ["Skip"],
  dates: ["Not decided yet"],
  times: ["Not decided yet"],
  notes: ["No, that's all"],
};
