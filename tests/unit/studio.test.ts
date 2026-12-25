import { describe, expect, it } from "vitest";
import { readStudio, mergeStudio } from "@/lib/studio/config";
import { DEFAULT_STUDIO } from "@/lib/studio/defaults";
import { can, planStatus, usageMeters, nextPlan, PLANS } from "@/lib/studio/plans";

describe("studio config", () => {
  it("uses the defaults when nothing is set or the value is broken", () => {
    expect(readStudio(undefined)).toBe(DEFAULT_STUDIO);
    expect(readStudio("{not json")).toBe(DEFAULT_STUDIO);
    expect(readStudio("[1,2]")).toBe(DEFAULT_STUDIO);
  });
  it("merges nested objects and replaces arrays", () => {
    const s = readStudio(JSON.stringify({ name: "Lens House", upi: { id: "lens@upi" }, serviceAreas: ["Madurai"] }));
    expect(s.name).toBe("Lens House");
    expect(s.upi.id).toBe("lens@upi");
    expect(s.upi.payee).toBe(DEFAULT_STUDIO.upi.payee);
    expect(s.serviceAreas).toEqual(["Madurai"]);
    expect(mergeStudio(DEFAULT_STUDIO, {}).name).toBe(DEFAULT_STUDIO.name);
  });
});

describe("plans", () => {
  const d = (s: string) => new Date(s);
  it("reports active, grace and expired around the end date", () => {
    expect(planStatus({ planEndsAt: "2027-01-10" }, d("2027-01-10T10:00:00+05:30")).status).toBe("active");
    expect(planStatus({ planEndsAt: "2027-01-10" }, d("2027-01-12T10:00:00+05:30")).status).toBe("grace");
    expect(planStatus({ planEndsAt: "2027-01-10" }, d("2027-01-20T10:00:00+05:30")).status).toBe("expired");
    expect(planStatus({ planEndsAt: "" }).status).toBe("active");
  });
  it("gates features by plan and drops to the basics when expired", () => {
    const now = d("2027-01-01T00:00:00Z");
    expect(can({ plan: "starter", planEndsAt: "" }, "alerts", now)).toBe(false);
    expect(can({ plan: "studio", planEndsAt: "" }, "alerts", now)).toBe(true);
    expect(can({ plan: "studio", planEndsAt: "" }, "customDomain", now)).toBe(false);
    expect(can({ plan: "pro", planEndsAt: "" }, "customDomain", now)).toBe(true);
    expect(can({ plan: "pro", planEndsAt: "2026-01-01" }, "alerts", now)).toBe(false);
    expect(can({ plan: "pro", planEndsAt: "2026-01-01" }, "portal", now)).toBe(true);
  });
  it("shows a usage meter that turns near at 80 percent and full at 100", () => {
    const m = (orders: number) => usageMeters({ plan: "starter" }, { ordersThisMonth: orders, adminLogins: 1 })[0];
    expect(m(5).state).toBe("ok");
    expect(m(12).state).toBe("near");
    expect(m(12).upgradeTo).toBe("studio");
    expect(m(15).state).toBe("full");
    expect(usageMeters({ plan: "pro" }, { ordersThisMonth: 999, adminLogins: 20 }).every((x) => x.state === "ok")).toBe(true);
  });
  it("suggests the next plan", () => {
    expect(nextPlan("starter")).toBe("studio");
    expect(nextPlan("trial")).toBe("studio");
    expect(nextPlan("pro")).toBeUndefined();
    expect(PLANS.own.features).toEqual(PLANS.pro.features);
  });
});

import { validateStudio, slugify, diffFromDefaults } from "@/lib/studio/validate";

describe("setup validation", () => {
  const ok = { ...DEFAULT_STUDIO };
  it("accepts the default studio", () => { expect(validateStudio(ok)).toEqual([]); });
  it("lists every problem at once", () => {
    const fields = validateStudio({ ...ok, slug: "A b", name: "", phone: "12", whatsapp: "123", email: "x", url: "http://x", payPlan: [10, 10, 10, 10], serviceAreas: [] }).map((p) => p.field);
    expect(fields).toEqual(["slug", "name", "phone", "whatsapp", "email", "url", "payPlan", "serviceAreas"]);
  });
  it("needs a GSTIN to charge GST and checks its shape", () => {
    expect(validateStudio({ ...ok, invoice: { ...ok.invoice, gstRate: 18 } }).map((p) => p.field)).toEqual(["gstin"]);
    expect(validateStudio({ ...ok, gstin: "33ABCDE1234F1Z5", invoice: { ...ok.invoice, gstRate: 18 } })).toEqual([]);
    expect(validateStudio({ ...ok, gstin: "BAD" }).map((p) => p.field)).toEqual(["gstin"]);
  });
  it("makes a slug from a name and keeps only changed values", () => {
    expect(slugify("Lens House & Co.")).toBe("lens-house-co");
    expect(diffFromDefaults({ ...ok, name: "X", upi: { ...ok.upi, id: "x@upi" } }, ok)).toEqual({ name: "X", upi: { ...ok.upi, id: "x@upi" } });
  });
});
