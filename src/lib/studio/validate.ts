import type { StudioSettings } from "./types";

export type Problem = { field: string; message: string };

const digits = (s: string) => s.replace(/\D/g, "");

/** Check the setup wizard's answers. Returns every problem at once, in the order the form shows them. */
export function validateStudio(s: StudioSettings): Problem[] {
  const p: Problem[] = [];
  const bad = (field: string, message: string) => p.push({ field, message });
  if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(s.slug)) bad("slug", "Use 2 to 39 lowercase letters, numbers or hyphens, for example lens-house.");
  if (s.name.trim().length < 2) bad("name", "Enter the studio name.");
  if (digits(s.phone).length < 10) bad("phone", "Enter a phone number with at least 10 digits.");
  const wa = digits(s.whatsapp);
  if (wa.length < 11 || wa.length > 13) bad("whatsapp", "WhatsApp number needs the country code, for example 917094295334.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email)) bad("email", "Enter a valid email address.");
  if (!/^[\w.\-]{2,}@[a-z][a-z0-9]{1,}$/i.test(s.upi.id)) bad("upi.id", "UPI ID looks like name@bank.");
  if (s.upi.payee.trim().length < 2) bad("upi.payee", "Enter the name shown to customers when they pay.");
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(s.url)) bad("url", "Enter the site address starting with https://.");
  if (s.instagram && !/^https:\/\/(www\.)?instagram\.com\/[\w.]+\/?$/.test(s.instagram)) bad("instagram", "Use the full Instagram profile link.");
  if (s.reviewUrl && !/^https:\/\/\S+$/.test(s.reviewUrl)) bad("reviewUrl", "Use the full link starting with https://.");
  if (s.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s.gstin.toUpperCase())) bad("gstin", "GSTIN has 15 characters, for example 33ABCDE1234F1Z5.");
  if (![0, 5, 12, 18, 28].includes(s.invoice.gstRate)) bad("invoice.gstRate", "GST rate must be 0, 5, 12, 18 or 28.");
  if (s.invoice.gstRate > 0 && !s.gstin) bad("gstin", "Enter the GSTIN to charge GST, or set the GST rate to 0.");
  if (!/^\d{2}$/.test(s.invoice.stateCode)) bad("invoice.stateCode", "State code is two digits, for example 33 for Tamil Nadu.");
  if (s.payPlan.length !== 4 || s.payPlan.some((n) => !Number.isFinite(n) || n < 0) || s.payPlan.reduce((a, b) => a + b, 0) !== 100) bad("payPlan", "The four payment stages must add up to 100 percent.");
  if (s.serviceAreas.length === 0) bad("serviceAreas", "Add at least one place you shoot in.");
  return p;
}

export const slugify = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 39);

/** The JSON a studio pastes into NEXT_PUBLIC_STUDIO_CONFIG. Only values that differ from the defaults are kept, so it stays short. */
export function diffFromDefaults(s: StudioSettings, base: StudioSettings): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    const b = (base as Record<string, unknown>)[k];
    if (JSON.stringify(v) !== JSON.stringify(b)) out[k] = v;
  }
  return out;
}
