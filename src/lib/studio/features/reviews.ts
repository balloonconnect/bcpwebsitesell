import type { StudioSettings } from "../types";

export type DeliveredJob = { reference: string; customerName: string; phone: string; deliveredAt: string; reviewSentAt?: string };

/** Customers to ask for a review: delivered at least `afterDays` ago (default 3) and not asked before. */
export function reviewRequestsDue(jobs: DeliveredJob[], today: string, afterDays = 3): DeliveredJob[] {
  const t = Date.parse(today.slice(0, 10) + "T00:00:00Z");
  return jobs.filter((j) => !j.reviewSentAt && j.deliveredAt && (t - Date.parse(j.deliveredAt.slice(0, 10) + "T00:00:00Z")) / 86_400_000 >= afterDays);
}

export function reviewText(s: Pick<StudioSettings, "name">, j: Pick<DeliveredJob, "customerName">, reviewUrl: string): string {
  return `Hi ${j.customerName || "there"}, thank you for choosing ${s.name}! If you enjoyed your photos, a short review helps us a lot: ${reviewUrl}`;
}
