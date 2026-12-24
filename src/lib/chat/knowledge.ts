/**
 * Rule-based business answers for the floating BCP assistant.
 * Every answer comes from details BCP has published (site contact info, package posters, payment terms).
 * Anything not covered falls back to "ask BCP on WhatsApp" — nothing is invented.
 */
import { catalogue, eventLabel, type PackageConcept } from "../../data/pricing";
import { site } from "../../data/catalog";
import { parseMessage } from "../package/parse";
import { formatINR } from "../package/engine";

export interface ChatAction {
  label: string;
  href?: string;
  external?: boolean;
  /** Start the package planner inside the chat with the user's last message. */
  plan?: boolean;
}
export interface Reply {
  text: string;
  actions?: ChatAction[];
  chips?: string[];
}

export const GREETING = "Hi! I'm the BCP assistant. Ask me about our packages, services, booking, payments or contact details — or tell me about your celebration and I'll start a package for you.";
export const STARTER_CHIPS = ["Wedding packages", "Baby packages", "How do I book?", "Payment terms", "Build my package"];

export const PHONES = ["70942 95307", "70942 95334"];
const waHref = `https://wa.me/${site.whatsapp}`;
const WA: ChatAction = { label: "Chat on WhatsApp", href: waHref, external: true };
const BUILD: ChatAction = { label: "Plan my package", plan: true };
const PACKAGES: ChatAction = { label: "See all packages", href: "/build-your-package/#packages" };

const priced = () => catalogue.packages.filter((p) => p.startingPrice !== null);
const pkgLine = (p: PackageConcept) => `${p.name} — ${formatINR(p.startingPrice as number)}`;

function packageDetail(p: PackageConcept): Reply {
  const parts = (p.groups ?? []).map((g) => `${g.title}: ${g.items.join("; ")}.`);
  return {
    text: `${p.name} is ${formatINR(p.startingPrice as number)} only.\n\n${parts.join("\n")}\n\nAvailability is confirmed by BCP after you enquire.`,
    actions: [{ label: "View package", href: "/build-your-package/#packages" }, WA],
  };
}

const FALLBACK: Reply = {
  text: `I don't have that detail, and I'd rather not guess. The BCP team can answer it directly — WhatsApp ${site.phone} or call ${PHONES.join(" / ")}.`,
  actions: [WA],
  chips: ["Wedding packages", "How do I book?"],
};

export function wantsPlanning(text: string, today = new Date()): boolean {
  if (/\b(build|plan|customi[sz]e|custom package|estimate|suggest|recommend|my budget|within (my )?budget)\b/i.test(text)) return true;
  const p = parseMessage(text, today);
  return !!(p.budget || p.events?.some((e) => e.date));
}

export function answer(input: string, today = new Date()): Reply {
  const t = input.toLowerCase().trim();
  if (!t) return FALLBACK;

  if (/^(hi|hello|hey|hii+|vanakkam|namaste|good (morning|afternoon|evening))\b/.test(t) && t.length < 30)
    return { text: "Hello! How can I help — packages, booking, payments or contact details?", chips: STARTER_CHIPS };
  if (/\b(thanks|thank you|thx|ok thanks|great)\b/.test(t) && t.length < 40) return { text: "You're welcome! Message us on WhatsApp whenever you're ready to check a date.", actions: [WA] };

  // Planning a custom package → hand over to the package planner
  if (wantsPlanning(input, today)) {
    return {
      text: "Happy to help. I can plan a package right here from your details — the estimate uses only BCP's rate card, and you can download the quotation or send it to BCP on WhatsApp to book.",
      actions: [{ label: "Plan my package here", plan: true }],
    };
  }

  if (/\b(contact|phone|call|number|whatsapp|reach|email|mail|instagram|insta)\b/.test(t))
    return {
      text: `You can reach Balloon Connect Photography on WhatsApp ${site.phone}, call ${PHONES.join(" / ")}, email ${site.email}, or follow @balloon_connect_photography on Instagram. MSME: ${site.msme}.`,
      actions: [WA, { label: "Instagram", href: site.instagram, external: true }, { label: "Contact page", href: "/contact/" }],
    };

  if (/\b(where|location|locations|area|areas|travel|bangalore|bengaluru|tamil nadu|coimbatore|city|cities|outstation)\b/.test(t))
    return { text: "BCP serves Tamil Nadu and Bangalore. For a venue outside these areas, or for travel charges, please check with the team on WhatsApp.", actions: [WA] };

  if (/\b(payments?|pay|paying|advance|instal+ments?|deposit|balance|upi)\b/.test(t))
    return {
      text: `Payments are split in three: ${catalogue.payment.map((s) => `${s.pct}% ${s.when.toLowerCase()}`).join(", ")}. Your date is confirmed by BCP after availability is checked — an enquiry alone does not confirm a booking.`,
      chips: ["How do I book?"],
    };

  if (/\b(book|booking|reserve|available|availability|date|slot|slots)\b/.test(t))
    return {
      text: "To book: tell me about your event and I'll build your quotation right here, then you can send it to BCP on WhatsApp. BCP checks availability and confirms — a date is never held until BCP confirms it, and slots are limited.",
      actions: [BUILD, WA],
    };

  // specific packages
  const byName: [RegExp, string][] = [
    [/\bbudget\b/, "wedding-essential"],
    [/\bspecial\b/, "wedding-signature"],
    [/\bgrand\b/, "wedding-grand"],
    [/baby\s*shower|seemantham|valaikaapu/, "baby-shower-memories"],
    [/baby\s*shoot|kids?|newborn/, "baby-kids-memories"],
  ];
  for (const [re, id] of byName) {
    if (re.test(t)) {
      const p = catalogue.packages.find((x) => x.id === id);
      if (p?.startingPrice != null) return packageDetail(p);
    }
  }

  if (/\bwedding\b/.test(t) && /\b(package|packages|price|cost|rate|rates|how much|charge)\b|packages?/.test(t)) {
    const w = priced().filter((p) => p.category === "Wedding");
    return { text: `Our wedding packages:\n${w.map((p) => `• ${pkgLine(p)}`).join("\n")}\n\nAsk about any of them for the full inclusions.`, chips: ["Budget wedding package", "Special wedding package", "Grand wedding package"], actions: [PACKAGES] };
  }
  if (/\b(baby|kids?|shower|maternity|child)\b/.test(t) && /\b(package|packages|price|cost|rate|how much)\b|packages?/.test(t)) {
    const b = priced().filter((p) => p.category !== "Wedding");
    return { text: `Baby & family packages:\n${b.map((p) => `• ${pkgLine(p)}`).join("\n")}\n\nMaternity, engagement, reception and other events are quoted individually.`, actions: [PACKAGES, BUILD] };
  }
  if (/\b(package|packages|price|prices|pricing|cost|rates?|how much|charges|quote|quotation|sale)\b/.test(t))
    return {
      text: `Published packages:\n${priced().map((p) => `• ${pkgLine(p)}`).join("\n")}\n\nFor other events, or a mix of services, build a custom package and you'll get an estimate you can send to BCP.`,
      actions: [PACKAGES, BUILD],
    };

  if (/\b(services?|what (do|can) you (do|cover|shoot)|which events|events? (do )?you)\b/.test(t))
    return {
      text: `BCP covers ${catalogue.events.filter((e) => e.id !== "other").map((e) => eventLabel(e.id)).join(", ")} and more — with photography, videography, albums, frames and digital deliverables.`,
      actions: [BUILD],
      chips: ["Wedding packages", "Baby packages"],
    };

  if (/\b(album|albums|sheets|frame|frames|calendar|pendrive)\b/.test(t))
    return {
      text: "Albums come in 12×18, 12×8, A4, A3 and combo sheets, with frames, calendars and branded pendrives as add-ons. Pricing depends on size and sheets — add what you want in the package builder for an estimate, or ask the team.",
      actions: [BUILD, WA],
    };

  if (/\b(candid|traditional|video|videography|cinematic|reel)\b/.test(t))
    return { text: "BCP offers traditional and candid photography and videography, half day or full day. Mix and match them per event in the package builder.", actions: [BUILD] };

  if (/\b(portfolio|work|samples?|gallery|photos?|films?|collections?)\b/.test(t))
    return { text: "You can see our photographs in the Work section.", actions: [{ label: "View our work", href: "/collections/" }] };

  if (/\b(about|who|vignesh|owner|team|studio)\b/.test(t))
    return { text: "Balloon Connect Photography is a studio for weddings, maternity, baby and celebration photography, serving Tamil Nadu and Bangalore.", actions: [{ label: "About", href: "/about/" }] };

  return FALLBACK;
}
