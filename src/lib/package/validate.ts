import type { Customer, EventEntry } from "./types";
import { toMinutes } from "./engine";

export type Errors = Record<string, string>;

/** Accepts 10-digit Indian mobiles, optionally prefixed with +91 / 91 / 0 and separators. */
export const normalizeWhatsApp = (raw: string) => {
  let d = raw.replace(/[^\d]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};

export function validateEvent(ev: EventEntry, today = new Date()): Errors {
  const e: Errors = {};
  if (!ev.date) e.date = "Choose the event date.";
  else {
    const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const [y, m, d] = ev.date.split("-").map(Number);
    if (new Date(y, m - 1, d).getTime() < t) e.date = "This date is in the past.";
  }
  if (!ev.start) e.start = "Add a start time.";
  if (!ev.end) e.end = "Add an end time.";
  if (ev.start && ev.end && toMinutes(ev.end) <= toMinutes(ev.start)) e.end = "End time must be after the start time.";
  if (!ev.venue.trim()) e.venue = "Add the venue and city.";
  return e;
}

export function validateCustomer(c: Customer): Errors {
  const e: Errors = {};
  if (c.name.trim().length < 2) e.name = "Enter your full name.";
  if (!normalizeWhatsApp(c.whatsapp)) e.whatsapp = "Enter a valid 10-digit WhatsApp number.";
  if (c.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim())) e.email = "Enter a valid email or leave it empty.";
  if (c.city.trim().length < 2) e.city = "Enter your city.";
  return e;
}
