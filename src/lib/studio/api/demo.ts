import { makeBackup } from "../features/backup";
import { canMove, STAGES, type BoardStage } from "../features/board";
import { canRemoveMember, type Role } from "../features/roles";
import { PLANS } from "../plans";
import type { ExpenseRow, MemberRow, Me, NewOrder, OrderRow, PaymentRow, StudioApi } from "./types";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const addDays = (n: number) => { const d = new Date(today() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

type Db = { orders: Omit<OrderRow, "paid">[]; payments: PaymentRow[]; expenses: ExpenseRow[]; members: MemberRow[]; sent: Set<string>; seq: number; id: number };

/** Sample data for the sales demo and for tests. Dates are relative to today so reminders always have something to show. */
function seed(): Db {
  const o = (n: number, name: string, phone: string, type: string, days: number, pkg: string, total: number, stage: BoardStage, delivered = ""): Omit<OrderRow, "paid"> =>
    ({ id: "o" + n, reference: "DEMO-" + String(n).padStart(4, "0"), customerName: name, phone, eventType: type, eventDate: addDays(days), packageName: pkg, total, stage, deliveredAt: delivered, reviewSentAt: "" });
  const pay = (id: string, orderId: string, ref: string, name: string, amount: number, utr: string, status: PaymentRow["status"], daysAgo: number): PaymentRow =>
    ({ id, orderId, reference: ref, customerName: name, amount, utr, mode: "UPI", status, paidOn: addDays(-daysAgo) });
  return {
    orders: [
      o(1, "Priya Raman", "9876543210", "Wedding", 7, "Gold wedding", 80000, "advance"),
      o(2, "Karthik S", "9812345678", "Maternity", 20, "Maternity shoot", 12000, "quote"),
      o(3, "Meena Devi", "9000011111", "Baby shower", 2, "Baby shower", 15000, "advance"),
      o(4, "Arun Kumar", "9000022222", "Engagement", -10, "Engagement", 30000, "album"),
      o(5, "Divya L", "9000033333", "Birthday", -20, "Birthday", 8000, "delivered", addDays(-8)),
      o(6, "Suresh B", "9000044444", "Housewarming", 40, "Housewarming", 10000, "enquiry"),
    ],
    payments: [
      pay("p1", "o1", "DEMO-0001", "Priya Raman", 20000, "UTR1001001", "verified", 30),
      pay("p2", "o3", "DEMO-0003", "Meena Devi", 5000, "UTR1001002", "verified", 12),
      pay("p3", "o4", "DEMO-0004", "Arun Kumar", 30000, "UTR1001003", "verified", 25),
      pay("p4", "o5", "DEMO-0005", "Divya L", 8000, "UTR1001004", "verified", 22),
      pay("p5", "o1", "DEMO-0001", "Priya Raman", 30000, "UTR1001005", "pending", 0),
    ],
    expenses: [
      { id: "e1", date: addDays(-12), amount: 4500, category: "Travel", note: "Wedding recce" },
      { id: "e2", date: addDays(-5), amount: 12000, category: "Equipment", note: "Lens repair" },
      { id: "e3", date: addDays(-3), amount: 2500, category: "Printing", note: "Album proofs" },
    ],
    members: [{ email: "owner@demo.studio", role: "owner", pending: false }, { email: "desk@demo.studio", role: "frontdesk", pending: false }],
    sent: new Set(), seq: 6, id: 100,
  };
}

const paidOf = (db: Db, orderId: string) => db.payments.filter((p) => p.orderId === orderId && p.status === "verified").reduce((t, p) => t + p.amount, 0);

/** In-memory version of the studio API. It follows the same rules as the database (see supabase/migrations/0002). */
export function createDemoApi(role: Role = "owner"): StudioApi {
  const db = seed();
  const view = (o: Omit<OrderRow, "paid">): OrderRow => ({ ...o, paid: paidOf(db, o.id) });
  const need = (ok: boolean) => { if (!ok) throw new Error("forbidden"); };
  const staff = () => need(role === "owner" || role === "frontdesk");
  let signedIn = true;
  const me: Me = { email: "owner@demo.studio", role, studio: { id: "demo", slug: "demo", name: "Demo Studio", plan: "pro", planEndsAt: "" } };

  const decide = (id: string, decision: "verified" | "rejected", amount?: number) => {
    staff();
    const p = db.payments.find((x) => x.id === id);
    if (!p || p.status !== "pending") throw new Error("not_pending_or_forbidden");
    const next = { ...p, status: decision, amount: amount ?? p.amount };
    if (decision === "verified") {
      if (db.payments.some((x) => x.id !== id && x.status === "verified" && x.utr && x.utr === next.utr)) throw new Error("payments_utr_once");
      const order = db.orders.find((o) => o.id === p.orderId)!;
      if (paidOf(db, order.id) + next.amount > order.total) throw new Error("overpaid");
      if (order.stage === "enquiry" || order.stage === "quote") order.stage = "advance";
    }
    db.payments[db.payments.indexOf(p)] = next;
  };

  return {
    mode: "demo",
    async me() { return signedIn ? me : null; },
    async sendCode() {},
    async verifyCode() { signedIn = true; },
    async signOut() { signedIn = false; },
    async orders() { return db.orders.map(view); },
    async createOrder(n: NewOrder) {
      staff();
      const limit = PLANS[me.studio.plan].ordersPerMonth;
      if (db.orders.length >= limit) throw new Error("plan_limit_orders");
      if (n.phone.replace(/\D/g, "").length < 10) throw new Error("bad_phone");
      db.seq += 1;
      const o = { id: "o" + db.seq, reference: "DEMO-" + String(db.seq).padStart(4, "0"), customerName: n.customerName, phone: n.phone.replace(/\D/g, "").slice(-10), eventType: n.eventType, eventDate: n.eventDate, packageName: n.packageName, total: n.total, stage: "enquiry" as BoardStage, deliveredAt: "", reviewSentAt: "" };
      db.orders.unshift(o);
      return view(o);
    },
    async setStage(id, stage) {
      staff();
      const o = db.orders.find((x) => x.id === id);
      if (!o) throw new Error("not_found");
      if (!STAGES.includes(stage)) throw new Error("bad_stage");
      if (!canMove(o.stage, stage)) throw new Error("skipped_stage");
      o.stage = stage; o.deliveredAt = stage === "delivered" ? today() : "";
    },
    async payments() { staff(); return [...db.payments].reverse(); },
    async recordPayment(orderId, amount, mode, utr) {
      staff();
      const o = db.orders.find((x) => x.id === orderId);
      if (!o) throw new Error("not_found");
      db.id += 1;
      const p: PaymentRow = { id: "p" + db.id, orderId, reference: o.reference, customerName: o.customerName, amount, utr: utr.trim().toUpperCase(), mode, status: "pending", paidOn: today() };
      db.payments.push(p);
      try { decide(p.id, "verified"); } catch (e) { db.payments.pop(); throw e; }
    },
    async decidePayment(id, decision, amount) { decide(id, decision, amount); },
    async expenses() { need(role === "owner"); return [...db.expenses].reverse(); },
    async addExpense(e) { need(role === "owner"); db.id += 1; db.expenses.push({ ...e, id: "e" + db.id }); },
    async members() { return [...db.members]; },
    async invite(email, r) {
      need(role === "owner");
      const em = email.trim().toLowerCase();
      if (db.members.length >= PLANS[me.studio.plan].adminLogins) throw new Error("plan_limit_admins");
      if (!db.members.some((m) => m.email === em)) db.members.push({ email: em, role: r, pending: true });
    },
    async removeMember(email) {
      need(role === "owner");
      if (!canRemoveMember(db.members, email)) throw new Error("last_owner");
      db.members = db.members.filter((m) => m.email !== email);
    },
    async usage() { return { ordersThisMonth: db.orders.length, adminLogins: db.members.length }; },
    async backup() {
      need(role === "owner");
      return makeBackup(me.studio.slug, { orders: db.orders.map((o) => ({ ...view(o) })), payments: db.payments.map((p) => ({ ...p })), expenses: db.expenses.map((e) => ({ ...e })) });
    },
    async sentReminders() { return new Set(db.sent); },
    async markReminderSent(orderId, key) { db.sent.add(`${db.orders.find((o) => o.id === orderId)?.reference}:${key}`); },
    async markReviewSent(orderId) { const o = db.orders.find((x) => x.id === orderId); if (o) o.reviewSentAt = today(); },
  };
}
