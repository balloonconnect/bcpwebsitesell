import { describe, expect, it } from "vitest";
import { dueReminders, daysBetween } from "@/lib/studio/features/balance";
import { buildInvoice, financialYear, invoiceNumber } from "@/lib/studio/features/invoice";
import { invoicePdf } from "@/lib/studio/features/invoicePdf";
import { canMove, groupByStage, stageValue } from "@/lib/studio/features/board";
import { monthlySummary, expensesByCategory } from "@/lib/studio/features/finance";
import { allowed, canRemoveMember } from "@/lib/studio/features/roles";
import { referralCode, resolveReferral, isReferralCode } from "@/lib/studio/features/referral";
import { reviewRequestsDue } from "@/lib/studio/features/reviews";
import { selectionFromFavourites, toggleFavourite } from "@/lib/studio/features/favourites";
import { makeBackup, validateBackup, restorePlan } from "@/lib/studio/features/backup";
import { DEFAULT_STUDIO } from "@/lib/studio/defaults";

const S = DEFAULT_STUDIO;

describe("balance reminders", () => {
  const orders = [
    { reference: "A1", customerName: "Priya", phone: "98765 43210", eventDate: "2027-02-10", total: 50000, paid: 30000 },
    { reference: "A2", customerName: "Ravi", phone: "9000000000", eventDate: "2027-02-05", total: 20000, paid: 20000 },
    { reference: "A3", customerName: "Meena", phone: "", eventDate: "2027-02-03", total: 10000, paid: 1000 },
    { reference: "A4", customerName: "Karthik", phone: "9111111111", eventDate: "2027-02-20", total: 10000, paid: 0 },
  ];
  it("counts calendar days", () => { expect(daysBetween("2027-02-03", "2027-02-10")).toBe(7); expect(daysBetween("2027-02-10", "2027-02-03")).toBe(-7); });
  it("finds balances due at 7, 2 and 0 days, and overdue; skips paid and far-off orders", () => {
    const r = dueReminders(orders, "2027-02-03", S);
    expect(r.map((x) => x.reference)).toEqual(["A3", "A1"]);
    expect(r[0].kind).toBe("today"); expect(r[0].balance).toBe(9000); expect(r[0].whatsappUrl).toBe("");
    expect(r[1].whatsappUrl).toContain("https://wa.me/919876543210?text=");
    expect(r[1].text).toContain("₹20,000");
  });
  it("marks past events overdue and does not repeat a sent reminder", () => {
    const r = dueReminders(orders, "2027-02-12", S);
    expect(r.find((x) => x.reference === "A1")?.kind).toBe("overdue");
    const sent = new Set(["A1:overdue-2027-02-12"]);
    expect(dueReminders(orders, "2027-02-12", S, sent).some((x) => x.reference === "A1")).toBe(false);
  });
});

describe("gst invoice", () => {
  const set = { invoice: { prefix: "BCP", gstRate: 18, stateCode: "33", nextNumber: 1 } };
  it("uses the Indian financial year in the number", () => {
    expect(financialYear("2027-03-31")).toBe("2026-27"); expect(financialYear("2027-04-01")).toBe("2027-28");
    expect(invoiceNumber("BCP", "2027-02-01", 7)).toBe("BCP/2026-27/0007");
  });
  it("adds CGST and SGST inside the state and IGST across states", () => {
    const a = buildInvoice(set, { number: 1, date: "2027-02-01", customerName: "A", lines: [{ description: "Wedding", qty: 1, rate: 50000 }, { description: "Album", qty: 2, rate: 5000 }], discount: 5000, customerStateCode: "33" });
    expect(a.subtotal).toBe(60000); expect(a.taxable).toBe(55000); expect(a.tax).toBe(9900);
    expect([a.cgst, a.sgst, a.igst]).toEqual([4950, 4950, 0]); expect(a.total).toBe(64900);
    const b = buildInvoice(set, { number: 2, date: "2027-02-01", customerName: "B", lines: [{ description: "x", qty: 1, rate: 1000 }], customerStateCode: "29", paid: 500 });
    expect([b.cgst, b.sgst, b.igst]).toEqual([0, 0, 180]); expect(b.balance).toBe(680);
  });
  it("handles GST-inclusive rates and a zero rate", () => {
    const inc = buildInvoice(set, { number: 1, date: "2027-02-01", customerName: "A", lines: [{ description: "x", qty: 1, rate: 11800 }], gstInclusive: true });
    expect(inc.taxable).toBe(10000); expect(inc.total).toBe(11800);
    const none = buildInvoice({ invoice: { ...set.invoice, gstRate: 0 } }, { number: 1, date: "2027-02-01", customerName: "A", lines: [{ description: "x", qty: 3, rate: 1000 }] });
    expect(none.tax).toBe(0); expect(none.total).toBe(3000);
  });
  it("never lets discount or paid exceed the amount", () => {
    const i = buildInvoice(set, { number: 1, date: "2027-02-01", customerName: "A", lines: [{ description: "x", qty: 1, rate: 100 }], discount: 999, paid: 999 });
    expect(i.discount).toBe(100); expect(i.total).toBe(0); expect(i.paid).toBe(0);
  });
  it("renders a PDF", () => {
    const inv = buildInvoice(set, { number: 1, date: "2027-02-01", customerName: "Priya", lines: [{ description: "Wedding", qty: 1, rate: 50000 }] });
    const bytes = invoicePdf({ ...S, gstin: "33ABCDE1234F1Z5" }, inv);
    expect(bytes.length).toBeGreaterThan(1500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });
});

describe("booking board", () => {
  it("allows one step forward and any step back", () => {
    expect(canMove("enquiry", "quote")).toBe(true); expect(canMove("enquiry", "advance")).toBe(false);
    expect(canMove("album", "quote")).toBe(true); expect(canMove("delivered", "delivered")).toBe(true);
  });
  it("groups and totals", () => {
    const jobs = [{ reference: "1", customerName: "a", stage: "quote" as const, total: 100 }, { reference: "2", customerName: "b", stage: "quote" as const, total: 50 }, { reference: "3", customerName: "c", stage: "shoot" as const }];
    expect(groupByStage(jobs).quote).toHaveLength(2); expect(stageValue(jobs).quote).toBe(150); expect(stageValue(jobs).shoot).toBe(0);
  });
});

describe("income and expenses", () => {
  it("summarises by month with margin", () => {
    const r = monthlySummary([{ date: "2027-01-05", amount: 50000 }, { date: "2027-01-20", amount: 10000 }, { date: "2027-02-01", amount: 0 }], [{ date: "2027-01-09", amount: 15000, category: "Travel" }, { date: "2026-12-30", amount: 500 }, { date: "bad", amount: 9 }]);
    expect(r.map((x) => x.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(r[1]).toMatchObject({ income: 60000, expenses: 15000, profit: 45000, margin: 75 });
    expect(r[0].margin).toBeNull();
  });
  it("totals expenses by category", () => {
    expect(expensesByCategory([{ date: "2027-01-01", amount: 5, category: "Travel" }, { date: "2027-01-01", amount: 20 }, { date: "2027-01-01", amount: 7, category: "Travel" }])).toEqual([{ category: "Other", amount: 20 }, { category: "Travel", amount: 12 }]);
  });
});

describe("roles", () => {
  it("limits each role", () => {
    expect(allowed("owner", "backup.restore")).toBe(true); expect(allowed("editor", "payments.approve")).toBe(false);
    expect(allowed("frontdesk", "payments.approve")).toBe(true); expect(allowed("frontdesk", "finance.view")).toBe(false); expect(allowed(undefined, "orders.view")).toBe(false);
  });
  it("keeps at least one owner", () => {
    const one = [{ email: "a", role: "owner" as const }, { email: "b", role: "editor" as const }];
    expect(canRemoveMember(one, "a")).toBe(false); expect(canRemoveMember(one, "b")).toBe(true);
    expect(canRemoveMember([...one, { email: "c", role: "owner" as const }], "a")).toBe(true);
  });
});

describe("referral", () => {
  it("gives a stable, valid code and rejects self-referral and unknown codes", () => {
    const c = referralCode("lens-house");
    expect(c).toBe(referralCode("Lens-House")); expect(isReferralCode(c)).toBe(true);
    expect(resolveReferral(c, "other", ["lens-house", "other"])).toBe("lens-house");
    expect(resolveReferral(c, "lens-house", ["lens-house"])).toBeNull();
    expect(resolveReferral("STU-AAAA", "x", ["lens-house"])).toBeNull(); expect(resolveReferral("nonsense", "x", [])).toBeNull();
  });
  it("gives different studios different codes", () => {
    expect(new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map(referralCode)).size).toBeGreaterThan(6);
  });
});

describe("review requests and favourites", () => {
  it("asks after 3 days, once", () => {
    const jobs = [{ reference: "1", customerName: "a", phone: "", deliveredAt: "2027-02-01" }, { reference: "2", customerName: "b", phone: "", deliveredAt: "2027-02-03" }, { reference: "3", customerName: "c", phone: "", deliveredAt: "2027-01-01", reviewSentAt: "2027-01-05" }];
    expect(reviewRequestsDue(jobs, "2027-02-04").map((j) => j.reference)).toEqual(["1"]);
  });
  it("caps favourites at the album size and keeps order", () => {
    expect(selectionFromFavourites(["a", "b", "a", "c", "d"], 3)).toEqual({ picks: ["a", "b", "c"], overflow: ["d"] });
    expect(toggleFavourite(["a"], "b")).toEqual(["a", "b"]); expect(toggleFavourite(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("backup", () => {
  const data = { orders: [{ id: "1", name: "A", api_key: "SECRET" }, { id: "2", name: "B" }], expenses: [] };
  it("leaves secrets out and validates", () => {
    const b = makeBackup("bcp", data, new Date("2027-01-01T00:00:00Z"));
    expect(JSON.stringify(b)).not.toContain("SECRET"); expect(b.counts).toEqual({ orders: 2, expenses: 0 });
    expect(validateBackup(b, "bcp")).toEqual({ ok: true, problems: [] });
  });
  it("catches the wrong studio, edits and non-backups", () => {
    const b = makeBackup("bcp", data);
    expect(validateBackup(b, "other").ok).toBe(false);
    const edited = JSON.parse(JSON.stringify(b)); edited.data.orders[0].name = "Changed";
    expect(validateBackup(edited, "bcp").problems.join(" ")).toContain("changed or damaged");
    expect(validateBackup({ hello: 1 }, "bcp").ok).toBe(false); expect(validateBackup(null, "bcp").ok).toBe(false);
  });
  it("plans a restore", () => {
    const b = makeBackup("bcp", data);
    expect(restorePlan({ orders: [{ id: "1" }] }, b)).toEqual({ orders: { add: 1, existing: 1 }, expenses: { add: 0, existing: 0 } });
  });
});
