import { site } from "../../data/catalog";
import { catalogue } from "../../data/pricing";
import { computeQuote, eventName, formatDate, formatINR, formatTime } from "./engine";
import type { PackageState } from "./types";

export const DISCLAIMER =
  "This is an estimate only. Your package, price and date are confirmed by Balloon Connect Photography after availability is checked — sending this enquiry does not confirm a booking.";

const inr = (n: number) => formatINR(n);

export function buildSummaryText(state: PackageState): string {
  const q = computeQuote(state);
  const c = state.customer;
  const L: string[] = [];
  L.push("Hello Balloon Connect Photography!", "", "I would like to enquire about a customized photography package.", "");
  L.push("CUSTOMER DETAILS:", `Name: ${c.name || "-"}`, `WhatsApp: ${c.whatsapp || "-"}`, `Location: ${c.city || "-"}`);
  if (c.email) L.push(`Email: ${c.email}`);
  L.push("");
  L.push("EVENT DETAILS:");
  if (!state.events.length) L.push("No events added yet");
  state.events.forEach((ev, i) => {
    L.push(`Event ${i + 1}: ${eventName(state.events, ev)}`);
    L.push(`Date: ${formatDate(ev.date) || "-"}`);
    L.push(`Time: ${ev.start && ev.end ? `${formatTime(ev.start)} – ${formatTime(ev.end)}` : "-"}`);
    L.push(`Venue: ${[ev.venue, ev.location].filter(Boolean).join(", ") || "-"}`);
    if (ev.guests) L.push(`Guests: ${ev.guests}`);
    if (ev.locations > 1) L.push(`Locations: ${ev.locations}`);
    if (ev.notes) L.push(`Requirements: ${ev.notes}`);
    L.push("");
  });
  L.push("SELECTED SERVICES:");
  if (!q.lines.length && !q.quoteLines.length) L.push("None selected yet");
  for (const l of q.lines) L.push(`- ${l.label}${l.qty > 1 ? ` × ${l.qty}` : ""}`);
  for (const l of q.quoteLines) L.push(`- ${l.label} × ${l.qty} — Request a Quote`);
  L.push("", "PACKAGE SUMMARY:", `Estimated Total: ${inr(q.total)}`);
  L.push(`Advance Amount: ${inr(q.schedule[0]?.amount ?? 0)}`);
  L.push(`Payment Schedule: ${q.schedule.map((s) => `${s.pct}% ${s.when.toLowerCase()} ${inr(s.amount)}`).join("; ")}`);
  if (q.notes.length) L.push("", ...q.notes.map((n) => `Note: ${n}`));
  L.push("", `Smart Assistant Recommendations: ${state.source === "assistant" && state.assistantNotes.length ? state.assistantNotes.join(" ") : state.source === "assistant" ? "Built with the Smart Package Assistant" : "None"}`);
  L.push(`Additional Requirements: ${c.notes || "None"}`, "", "Please check availability and confirm my package.", "(Estimate only — not a confirmed booking.)");
  return L.join("\n");
}

export const whatsappUrl = (state: PackageState) => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(buildSummaryText(state))}`;

export const payment = catalogue.payment;
