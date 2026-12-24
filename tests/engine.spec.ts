import { test, expect } from "@playwright/test";
import { catalogue } from "../src/data/pricing";
import { computeQuote, setExtraQty, toggleEventService, toggleExtra, formatINR } from "../src/lib/package/engine";
import { emptyState, newEvent } from "../src/lib/package/types";
import { emptyRequirements, mergeRequirements, parseMessage } from "../src/lib/package/parse";
import { recommend, stateFromRecommendation } from "../src/lib/package/recommend";
import { normalizeWhatsApp, validateCustomer, validateEvent } from "../src/lib/package/validate";
import { answer, wantsPlanning } from "../src/lib/chat/knowledge";
import { buildSummaryText, whatsappUrl } from "../src/lib/package/message";

// Pure logic — run once, not per viewport.
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop-1440", "logic tests run once"));

const T = (b: number) => b + Math.round((b * 15) / 100);
const base = () => {
  const s = emptyState();
  const ev = newEvent("wedding", { date: "2026-12-22", start: "06:00", end: "11:00", venue: "Hall", location: "Coimbatore", setting: "Indoor" });
  s.events = [ev];
  return { s, ev };
};

test("rate card prices match BCP's published rates", () => {
  const p = (id: string) => catalogue.services.find((x) => x.id === id)?.price;
  expect([p("ph-traditional-half"), p("ph-traditional-full"), p("ph-candid-half"), p("ph-candid-full")]).toEqual([4500, 9000, 6000, 12000]);
  expect([p("vd-traditional-half"), p("vd-traditional-full"), p("vd-candid-half"), p("vd-candid-full")]).toEqual([4500, 9000, 6000, 12000]);
  expect([p("alb-12x18-20"), p("alb-12x18-30"), p("alb-12x18-40"), p("alb-12x18-50"), p("alb-12x18-extra")]).toEqual([3000, 4000, 5000, 6000, 450]);
  expect([p("alb-12x8-20"), p("alb-12x8-30"), p("alb-12x8-40"), p("alb-12x8-50"), p("alb-12x8-extra")]).toEqual([2000, 2700, 3400, 4200, 350]);
  expect([p("alb-combo"), p("alb-a4"), p("alb-a3")]).toEqual([3000, 3499, 4999]);
  expect([p("frame-12x8"), p("frame-12x10"), p("frame-12x18"), p("calendar"), p("pendrive"), p("pendrive-premium"), p("outdoor")]).toEqual([600, 650, 600, 500, 1000, 1500, 5000]);
  expect(catalogue.services.filter((x) => x.group === "digital").every((x) => x.price === null)).toBe(true);
  expect(catalogue.packages).toHaveLength(5);
  const price = (id: string) => catalogue.packages.find((x) => x.id === id)?.startingPrice;
  expect([price("wedding-essential"), price("wedding-signature"), price("wedding-grand"), price("baby-shower-memories"), price("baby-kids-memories")]).toEqual([33000, 45000, 85000, 7499, 5499]);
  expect(catalogue.packages.every((x) => x.startingPrice !== null)).toBe(true);
  expect(catalogue.rules.markupPercent).toBe(15);
  // Grand Wedding Package: complimentary-gifts section removed
  const grand = JSON.stringify(catalogue.packages.find((x) => x.id === "wedding-grand")).toLowerCase();
  expect(grand).not.toMatch(/complimentary|honeymoon|wonderla|amusement|invitation poster/);
  expect(grand).toContain("exclusive choice");
});

test("total, 10/50/30/10 schedule and the ₹28,500 example", () => {
  let { s, ev } = base();
  s = toggleEventService(s, ev.id, "ph-candid-full");
  s = toggleEventService(s, ev.id, "ph-traditional-full");
  s = toggleExtra(s, "alb-12x18-30");
  s = toggleExtra(s, "alb-combo");
  s = toggleExtra(s, "calendar");
  const q = computeQuote(s);
  expect(q.subtotal).toBe(28500);
  expect(q.markupPercent).toBe(15);
  expect(q.markup).toBe(4275);
  expect(q.total).toBe(32775); // subtotal + 15%
  expect(q.schedule.map((x) => x.amount)).toEqual([3278, 16388, 9833, 3276]);
  expect(q.schedule.reduce((a, b) => a + b.amount, 0)).toBe(q.total);
  expect(q.count).toBe(5);
});

test("half and full day cannot be selected together for the same service and event", () => {
  let { s, ev } = base();
  s = toggleEventService(s, ev.id, "ph-traditional-half");
  s = toggleEventService(s, ev.id, "ph-traditional-full");
  expect(Object.keys(s.eventServices[ev.id])).toEqual(["ph-traditional-full"]);
  s = toggleEventService(s, ev.id, "ph-candid-half"); // different service: allowed together
  expect(Object.keys(s.eventServices[ev.id]).sort()).toEqual(["ph-candid-half", "ph-traditional-full"]);
  const ev2 = newEvent("reception");
  s.events.push(ev2);
  s = toggleEventService(s, ev2.id, "ph-traditional-half"); // other event is independent
  expect(computeQuote(s).subtotal).toBe(9000 + 6000 + 4500);
  expect(computeQuote(s).total).toBe(T(19500));
});

test("album sheets, extra sheets and quantities", () => {
  let { s } = base();
  s = toggleExtra(s, "alb-12x18-40");
  s = toggleExtra(s, "alb-12x18-extra");
  s = setExtraQty(s, "alb-12x18-extra", 5);
  expect(computeQuote(s).subtotal).toBe(5000 + 5 * 450);
  s = toggleExtra(s, "alb-12x8-30");
  s = toggleExtra(s, "alb-12x8-extra");
  s = setExtraQty(s, "alb-12x8-extra", 4);
  s = setExtraQty(s, "alb-12x8-30", 2);
  expect(computeQuote(s).subtotal).toBe(5000 + 2250 + 2 * 2700 + 4 * 350);
  const lone = toggleExtra(toggleExtra(emptyState(), "alb-12x18-extra"), "frame-12x8");
  expect(computeQuote(lone).warnings.join(" ")).toContain("without a matching album");
});

test("unconfigured prices are never invented", () => {
  let s = toggleExtra(emptyState(), "dg-highlight");
  s = toggleExtra(s, "dg-cinematic");
  const q = computeQuote(s);
  expect(q.total).toBe(0);
  expect(q.lines).toHaveLength(0);
  expect(q.quoteLines.map((x) => x.label)).toEqual(["Highlight Video", "Cinematic Reel"]);
  expect(computeQuote(toggleExtra(s, "outdoor")).subtotal).toBe(5000);
});

test("configured discount applies; invalid code is flagged; rounding always adds up", () => {
  const cat = { ...catalogue, discounts: [{ code: "TEST10", label: "Test 10%", type: "percent" as const, value: 10, minSubtotal: 5000, enabled: true }] };
  let { s, ev } = base();
  s = toggleEventService(s, ev.id, "ph-traditional-full", cat);
  s = { ...s, promo: "test10" };
  const q = computeQuote(s, cat);
  expect(q.discount).toBe(900);
  expect(q.total).toBe(T(8100)); // markup applies after the discount
  expect(q.schedule.reduce((a, b) => a + b.amount, 0)).toBe(T(8100));
  expect(computeQuote({ ...s, promo: "NOPE" }, cat).warnings.join(" ")).toContain("isn't valid");
  expect(computeQuote({ ...s, promo: "TEST10" }).discount).toBe(0); // no discounts in the real catalogue
  let odd = toggleExtra(emptyState(), "calendar");
  odd = toggleExtra(odd, "frame-12x10"); // 1,150
  const qo = computeQuote(odd);
  expect(qo.schedule.reduce((a, b) => a + b.amount, 0)).toBe(T(1150));
});

const TODAY = new Date(2026, 10, 28);
const EXAMPLE =
  "I have engagement on December 20th from 6 PM to 9 PM, wedding on December 22nd from 6 AM to 11 AM and reception on December 22nd from 6 PM to 10 PM. My budget is ₹35,000. I need traditional and candid photography with an album.";

test("parser understands several events, dates, times, budget, style and album", () => {
  const p = parseMessage(EXAMPLE, TODAY);
  expect(p.events).toEqual([
    { type: "engagement", date: "2026-12-20", start: "18:00", end: "21:00" },
    { type: "wedding", date: "2026-12-22", start: "06:00", end: "11:00" },
    { type: "reception", date: "2026-12-22", start: "18:00", end: "22:00" },
  ]);
  expect(p.budget).toBe(35000);
  expect(p.style).toBe("both");
  expect(p.medium).toBe("photo");
  expect(p.albums).toBe(true);
});

test("parser: amounts, past dates roll to next year, 'wedding and reception' share details", () => {
  expect(parseMessage("budget around 35k", TODAY).budget).toBe(35000);
  expect(parseMessage("my budget is 1.5 lakh", TODAY).budget).toBe(150000);
  expect(parseMessage("wedding on 5 March 6 AM to 10 AM", TODAY).events?.[0].date).toBe("2027-03-05");
  const shared = parseMessage("wedding and reception on 22 December, 6 PM to 10 PM", TODAY);
  expect(shared.events?.map((e) => [e.type, e.date, e.start])).toEqual([["wedding", "2026-12-22", "18:00"], ["reception", "2026-12-22", "18:00"]]);
  expect(parseMessage("pre-wedding shoot", TODAY).events?.[0].type).toBe("pre-wedding");
  expect(parseMessage("both", TODAY, "style").style).toBe("both");
});

test("recommendation: example fits ₹35,000 with the rate card only", () => {
  const req = mergeRequirements(emptyRequirements(), parseMessage(EXAMPLE, TODAY));
  const rec = recommend(req);
  const st = stateFromRecommendation(rec, rec.items, rec.notes);
  const q = computeQuote(st);
  expect(q.markup).toBe(Math.round(q.subtotal * 0.15));
  expect(q.total).toBeLessThanOrEqual(35000);
  expect(rec.overBudget).toBe(false);
  expect(rec.items.every((i) => i.reason.length > 10)).toBe(true);
  expect(rec.upgrades.length).toBeGreaterThan(0);
  expect(rec.upgrades.every((u) => u.delta >= 0)).toBe(true);
  // no conflicting half/full for the same service and event
  for (const ev of rec.events) {
    const ids = rec.items.filter((i) => i.eventId === ev.id).map((i) => i.serviceId);
    expect(new Set(ids.map((i) => i.replace(/-(half|full)$/, ""))).size).toBe(ids.length);
  }
});

test("recommendation: smaller budget → smaller package, never silently over budget", () => {
  const req = mergeRequirements(emptyRequirements(), parseMessage(EXAMPLE.replace("₹35,000", "₹20,000"), TODAY));
  const rec = recommend(req);
  const q = computeQuote(stateFromRecommendation(rec, rec.items, rec.notes));
  expect(q.total).toBeLessThanOrEqual(20000);
  expect(rec.notes.join(" ")).toMatch(/budget/i);
  const tiny = recommend(mergeRequirements(emptyRequirements(), parseMessage(EXAMPLE.replace("₹35,000", "₹3,000"), TODAY)));
  expect(tiny.overBudget).toBe(true);
  expect(tiny.notes.join(" ")).toContain("without your permission");
});

test("recommendation: long events get full day; videography follows the medium", () => {
  const rec = recommend(mergeRequirements(emptyRequirements(), parseMessage("wedding on 22 December 6 AM to 2 PM, traditional photography and videography", TODAY)));
  expect(rec.items.map((i) => i.serviceId).sort()).toEqual(["ph-traditional-full", "vd-traditional-full"]);
});

test("validation", () => {
  expect(normalizeWhatsApp("+91 70942 95334")).toBe("7094295334");
  expect(normalizeWhatsApp("12345")).toBeNull();
  expect(validateCustomer({ name: "", whatsapp: "x", email: "bad", city: "", contact: "WhatsApp", notes: "" })).toMatchObject({ name: expect.any(String), whatsapp: expect.any(String), email: expect.any(String), city: expect.any(String) });
  expect(validateCustomer({ name: "Asha K", whatsapp: "9876543210", email: "", city: "Coimbatore", contact: "WhatsApp", notes: "" })).toEqual({});
  const ev = newEvent("wedding", { date: "2026-12-22", start: "11:00", end: "10:00", venue: "x", location: "y", setting: "Indoor" });
  expect(validateEvent(ev, TODAY).end).toContain("after");
  expect(validateEvent({ ...ev, date: "2026-01-01", end: "12:00" }, TODAY).date).toContain("past");
});

test("WhatsApp message: encoded, itemised, estimate-only", () => {
  let { s, ev } = base();
  s = toggleEventService(s, ev.id, "ph-candid-half");
  s = toggleExtra(s, "dg-highlight");
  s.customer = { name: "Asha K", whatsapp: "9876543210", email: "", city: "Coimbatore", contact: "WhatsApp", notes: "Need bridal makeup shots & 'details'" };
  const text = buildSummaryText(s);
  expect(text).toContain("Hello Balloon Connect Photography!");
  expect(text).toContain("- Candid Photography – Half Day — Wedding");
  expect(text).not.toMatch(/@ ₹|Subtotal|Discount/);
  expect(text).toContain("Highlight Video × 1 — Request a Quote");
  expect(text).toContain(`Estimated Total: ${formatINR(T(6000))}`);
  expect(text).toContain("not a confirmed booking");
  const url = whatsappUrl(s);
  expect(url.startsWith("https://wa.me/917094295334?text=")).toBe(true);
  expect(decodeURIComponent(url.split("text=")[1])).toBe(text);
  expect(formatINR(1234567)).toBe("₹12,34,567");
});

test("floating chat: answers only from published details, hands planning to the planner, never invents", () => {
  const t = (q: string) => answer(q, TODAY).text;
  expect(t("what is the budget wedding package price")).toContain("₹33,000");
  expect(t("grand wedding package")).not.toMatch(/honeymoon|complimentary|wonderla/i);
  expect(t("grand wedding package")).toContain("Receiving video");
  expect(t("wedding packages")).toMatch(/₹33,000[\s\S]*₹45,000[\s\S]*₹85,000/);
  expect(t("baby shower")).toContain("₹7,499");
  expect(t("baby packages")).toContain("₹5,499");
  expect(t("how can I contact you")).toContain("70942 95307");
  expect(t("which areas do you cover?")).toContain("Tamil Nadu");
  expect(t("what are the payment terms")).toMatch(/10%.*50%.*30%.*10%/);
  expect(t("is 5 march available")).not.toMatch(/\bis available\b|confirmed for/i);
  expect(answer("do you offer drone shots and a helicopter entry?", TODAY).text).toContain("don't have that detail");
  // planning requests are handed over, details are not answered from thin air
  expect(wantsPlanning("I want to build a custom package", TODAY)).toBe(true);
  expect(wantsPlanning("wedding on 5 December 6 AM to 10 AM budget 40000", TODAY)).toBe(true);
  expect(wantsPlanning("what are your packages", TODAY)).toBe(false);
  expect(answer("budget 35000 wedding 22 december", TODAY).actions?.some((a) => a.plan)).toBe(true);
});
