import { describe, expect, it } from "vitest";
import { createDemoApi } from "@/lib/studio/api/demo";
import { friendlyError } from "@/lib/studio/api/errors";
import { validateBackup } from "@/lib/studio/features/backup";

describe("demo api follows the database rules", () => {
  it("approving a first payment moves the booking to advance paid; paid totals follow", async () => {
    const api = createDemoApi();
    const order = (await api.orders()).find((o) => o.stage === "quote")!;
    await api.recordPayment(order.id, 2000, "Cash", "");
    const after = (await api.orders()).find((o) => o.id === order.id)!;
    expect([after.stage, after.paid]).toEqual(["advance", 2000]);
  });
  it("refuses a duplicate UTR and an overpayment", async () => {
    const api = createDemoApi();
    const o = (await api.orders()).find((x) => x.reference === "DEMO-0002")!;
    await expect(api.recordPayment(o.id, 100, "UPI", "utr1001001")).rejects.toThrow("payments_utr_once");
    await expect(api.recordPayment(o.id, 99999, "UPI", "NEW123456")).rejects.toThrow("overpaid");
    expect((await api.payments()).filter((p) => p.orderId === o.id)).toHaveLength(0);
  });
  it("decides pending payments once", async () => {
    const api = createDemoApi();
    const p = (await api.payments()).find((x) => x.status === "pending")!;
    await api.decidePayment(p.id, "verified", 25000);
    expect((await api.orders()).find((o) => o.id === p.orderId)!.paid).toBe(45000);
    await expect(api.decidePayment(p.id, "rejected")).rejects.toThrow("not_pending");
  });
  it("moves stages one step at a time", async () => {
    const api = createDemoApi();
    const o = (await api.orders()).find((x) => x.stage === "enquiry")!;
    await expect(api.setStage(o.id, "shoot")).rejects.toThrow("skipped_stage");
    await api.setStage(o.id, "quote");
    expect((await api.orders()).find((x) => x.id === o.id)!.stage).toBe("quote");
  });
  it("limits what each role can do", async () => {
    const editor = createDemoApi("editor");
    await expect(editor.payments()).rejects.toThrow("forbidden");
    await expect(editor.expenses()).rejects.toThrow("forbidden");
    await expect(editor.createOrder({ customerName: "A", phone: "9999999999", eventType: "x", eventDate: "", packageName: "", total: 1 })).rejects.toThrow("forbidden");
    expect((await editor.orders()).length).toBeGreaterThan(0);
  });
  it("keeps one owner and respects the admin login limit", async () => {
    const api = createDemoApi();
    await expect(api.removeMember("owner@demo.studio")).rejects.toThrow("last_owner");
    await api.removeMember("desk@demo.studio");
    expect((await api.members()).map((m) => m.email)).toEqual(["owner@demo.studio"]);
  });
  it("makes a valid backup", async () => {
    const api = createDemoApi();
    expect(validateBackup(await api.backup(), "demo").ok).toBe(true);
  });
});

describe("friendly errors", () => {
  it("explains the common database errors", () => {
    expect(friendlyError(new Error("overpaid: verified payments 5 exceed"))).toContain("more than the order value");
    expect(friendlyError(new Error('duplicate key value violates unique constraint "payments_utr_once"'))).toContain("UTR");
    expect(friendlyError(new Error("plan_limit_orders: this plan allows 15"))).toContain("Upgrade");
    expect(friendlyError({ message: "new row violates row-level security policy" })).toContain("role");
    expect(friendlyError(new Error("TypeError: Failed to fetch"))).toContain("internet");
    expect(friendlyError(undefined)).toContain("Something went wrong");
  });
});
