import type { StudioSettings } from "../types";

export type DueOrder = { reference: string; customerName: string; phone: string; eventDate: string; total: number; paid: number; stage?: string };
export type Reminder = { reference: string; customerName: string; phone: string; balance: number; daysLeft: number; kind: "upcoming" | "today" | "overdue"; text: string; whatsappUrl: string };

const DAY = 86_400_000;

/** Whole days from `today` to `isoDate` (both yyyy-mm-dd, India calendar days; negative when past). */
export function daysBetween(today: string, isoDate: string): number {
  const a = Date.parse(today.slice(0, 10) + "T00:00:00Z");
  const b = Date.parse(isoDate.slice(0, 10) + "T00:00:00Z");
  return Math.round((b - a) / DAY);
}

export const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export function reminderText(s: Pick<StudioSettings, "name" | "upi" | "phone">, o: DueOrder, balance: number, daysLeft: number): string {
  const when = daysLeft > 1 ? `in ${daysLeft} days` : daysLeft === 1 ? "tomorrow" : daysLeft === 0 ? "today" : `${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago`;
  const pay = `UPI: ${s.upi.id} (${s.upi.payee})`;
  return [
    `Hi ${o.customerName || "there"}, this is ${s.name}.`,
    `A balance of ${rupees(balance)} is pending for booking ${o.reference} (event ${when}).`,
    `${pay}. Please send the payment screenshot or UTR once paid.`,
    `Questions? Call ${s.phone}. Thank you!`,
  ].join("\n");
}

/** Orders that need a balance reminder today.
 *  A reminder is due when the balance is above zero and the event is exactly `reminderDays` days away
 *  (for example 7, 2 and 0), or already past. `sent` lists "reference:day" keys already sent, to avoid repeats. */
export function dueReminders(orders: DueOrder[], today: string, s: Pick<StudioSettings, "name" | "upi" | "phone" | "reminderDays">, sent: Set<string> = new Set()): Reminder[] {
  const out: Reminder[] = [];
  for (const o of orders) {
    const balance = Math.max(0, Math.round((o.total - o.paid) * 100) / 100);
    if (balance <= 0 || !o.eventDate || !/^\d{4}-\d{2}-\d{2}/.test(o.eventDate)) continue;
    const daysLeft = daysBetween(today, o.eventDate);
    const hit = s.reminderDays.includes(daysLeft) || daysLeft < 0;
    if (!hit) continue;
    const key = `${o.reference}:${daysLeft < 0 ? "overdue-" + today : daysLeft}`;
    if (sent.has(key)) continue;
    const text = reminderText(s, o, balance, daysLeft);
    const digits = (o.phone || "").replace(/\D/g, "");
    const to = digits.length === 10 ? "91" + digits : digits;
    out.push({
      reference: o.reference, customerName: o.customerName, phone: o.phone, balance, daysLeft,
      kind: daysLeft < 0 ? "overdue" : daysLeft === 0 ? "today" : "upcoming",
      text, whatsappUrl: to ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : "",
    });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
