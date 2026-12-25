import type { FeatureId, PlanId, StudioSettings } from "./types";

/** What each plan switches on. Prices are proposals (excluding GST) and are meant to be changed here, not in code elsewhere. */
export type PlanDef = {
  id: PlanId;
  name: string;
  /** Rupees per year; 0 for the trial (a one-off fee) and for "own" (quoted per studio). */
  yearly: number;
  trialFee?: number;
  trialDays?: number;
  adminLogins: number; // Infinity = unlimited
  ordersPerMonth: number; // Infinity = unlimited
  features: FeatureId[];
};

const BASE: FeatureId[] = ["portal"];
const STUDIO: FeatureId[] = [...BASE, "brandColours", "alerts", "whatsappTemplates", "albums", "backup", "gstInvoice", "balanceReminders", "bookingBoard", "expenses"];
const PRO: FeatureId[] = [...STUDIO, "logo", "customDomain", "guestList", "clientFavourites", "reviewRequests", "staffRoles", "referrals"];

export const PLANS: Record<PlanId, PlanDef> = {
  trial: { id: "trial", name: "Trial", yearly: 0, trialFee: 499, trialDays: 14, adminLogins: 3, ordersPerMonth: 30, features: STUDIO },
  starter: { id: "starter", name: "Starter", yearly: 2999, adminLogins: 1, ordersPerMonth: 15, features: BASE },
  studio: { id: "studio", name: "Studio", yearly: 5999, adminLogins: 3, ordersPerMonth: 60, features: STUDIO },
  pro: { id: "pro", name: "Pro", yearly: 7999, adminLogins: Infinity, ordersPerMonth: Infinity, features: PRO },
  own: { id: "own", name: "Own accounts", yearly: 0, adminLogins: Infinity, ordersPerMonth: Infinity, features: PRO },
};

export const PLAN_ORDER: PlanId[] = ["starter", "studio", "pro"];

export type PlanStatus = "active" | "grace" | "expired";

/** Days of grace after a plan ends, during which the studio keeps working and sees a renewal prompt. */
export const GRACE_DAYS = 3;
const DAY = 86_400_000;

export function planStatus(s: Pick<StudioSettings, "planEndsAt">, now = new Date()): { status: PlanStatus; daysLeft: number } {
  if (!s.planEndsAt) return { status: "active", daysLeft: Infinity };
  const end = new Date(s.planEndsAt + (s.planEndsAt.length <= 10 ? "T23:59:59+05:30" : "")).getTime();
  if (Number.isNaN(end)) return { status: "active", daysLeft: Infinity };
  const left = Math.ceil((end - now.getTime()) / DAY);
  if (now.getTime() <= end) return { status: "active", daysLeft: Math.max(left, 0) };
  if (now.getTime() <= end + GRACE_DAYS * DAY) return { status: "grace", daysLeft: left };
  return { status: "expired", daysLeft: left };
}

/** Whether a studio may use a feature. An expired plan keeps the basics (the customer portal must not break) but loses the rest. */
export function can(s: Pick<StudioSettings, "plan" | "planEndsAt">, feature: FeatureId, now = new Date()): boolean {
  const { status } = planStatus(s, now);
  const list = status === "expired" ? BASE : PLANS[s.plan].features;
  return list.includes(feature);
}

export type Usage = { ordersThisMonth: number; adminLogins: number };
export type UsageMeter = { key: keyof Usage; label: string; used: number; limit: number; ratio: number; state: "ok" | "near" | "full"; upgradeTo?: PlanId };

/** The usage meter and upgrade prompt: near at 80 percent, full at 100. */
export function usageMeters(s: Pick<StudioSettings, "plan">, u: Usage): UsageMeter[] {
  const p = PLANS[s.plan];
  const rows: [keyof Usage, string, number][] = [
    ["ordersThisMonth", "Orders this month", p.ordersPerMonth],
    ["adminLogins", "Admin logins", p.adminLogins],
  ];
  return rows.map(([key, label, limit]) => {
    const used = u[key];
    const ratio = Number.isFinite(limit) ? used / limit : 0;
    const state: UsageMeter["state"] = ratio >= 1 ? "full" : ratio >= 0.8 ? "near" : "ok";
    const upgradeTo = state === "ok" ? undefined : nextPlan(s.plan);
    return { key, label, used, limit, ratio, state, upgradeTo };
  });
}

export function nextPlan(id: PlanId): PlanId | undefined {
  const i = PLAN_ORDER.indexOf(id);
  if (id === "trial") return "studio";
  return i >= 0 && i < PLAN_ORDER.length - 1 ? PLAN_ORDER[i + 1] : undefined;
}

/** The cheapest yearly plan that includes a feature, for the "upgrade to unlock" message. */
export function cheapestPlanWith(feature: FeatureId): PlanId | undefined {
  return PLAN_ORDER.find((p) => PLANS[p].features.includes(feature));
}
