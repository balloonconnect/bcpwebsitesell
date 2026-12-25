import type { SupabaseClient } from "@supabase/supabase-js";
import { makeBackup } from "../features/backup";
import type { BoardStage } from "../features/board";
import type { Role } from "../features/roles";
import type { ExpenseRow, MemberRow, Me, NewOrder, OrderRow, PaymentRow, StudioApi } from "./types";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => Number(v || 0);

/** Throw the database's own message so `friendlyError` can read it. */
async function ok<T = unknown>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

const toOrder = (r: Row): OrderRow => ({
  id: s(r.id), reference: s(r.reference), customerName: s(r.customer_name), phone: s(r.phone), eventType: s(r.event_type), eventDate: s(r.event_date),
  packageName: s(r.package_name), total: n(r.total), paid: n(r.paid), stage: s(r.stage) as BoardStage, deliveredAt: s(r.delivered_at), reviewSentAt: s(r.review_sent_at).slice(0, 10),
});

/** The studio API on a real Supabase project. Rules live in the database (supabase/migrations); this file only calls them. */
export function createLiveApi(sb: SupabaseClient): StudioApi {
  let me: Me | null = null;
  const sid = () => { if (!me) throw new Error("Not signed in"); return me.studio.id; };

  return {
    mode: "live",
    async me() {
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (!user) return (me = null);
      await sb.rpc("claim_invites");
      const rows = await ok<Row[]>(sb.from("studio_members").select("role, studio:studios(id, slug, name, plan, plan_ends_at)").eq("user_id", user.id).limit(1));
      const m = rows[0];
      const st = m?.studio as Row | undefined;
      if (!m || !st) return (me = null);
      return (me = { email: user.email || "", role: s(m.role) as Role, studio: { id: s(st.id), slug: s(st.slug), name: s(st.name), plan: s(st.plan) as Me["studio"]["plan"], planEndsAt: s(st.plan_ends_at) } });
    },
    async sendCode(email) { await ok(sb.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } }).then((r) => ({ data: r.data, error: r.error }))); },
    async verifyCode(email, code) { await ok(sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" }).then((r) => ({ data: r.data, error: r.error }))); },
    async signOut() { await sb.auth.signOut(); me = null; },
    async orders() { return (await ok<Row[]>(sb.from("order_summaries").select("*").order("created_at", { ascending: false }))).map(toOrder); },
    async createOrder(o: NewOrder) {
      const row = await ok<Row>(sb.rpc("create_order", { sid: sid(), cust_name: o.customerName, cust_phone: o.phone, ev_type: o.eventType, ev_date: o.eventDate || null, pkg: o.packageName, amount: o.total, prefix: (me?.studio.slug || "ord").toUpperCase().slice(0, 4) }));
      const full = await ok<Row[]>(sb.from("order_summaries").select("*").eq("id", s(row.id)).limit(1));
      return toOrder(full[0]);
    },
    async setStage(orderId, stage) { await ok(sb.rpc("set_stage", { oid: orderId, to_stage: stage })); },
    async payments() {
      const rows = await ok<Row[]>(sb.from("payments").select("id, order_id, amount, utr, mode, status, paid_on, order:orders(reference, customer:customers(name))").order("created_at", { ascending: false }));
      return rows.map((r): PaymentRow => {
        const order = r.order as Row | undefined; const cust = order?.customer as Row | undefined;
        return { id: s(r.id), orderId: s(r.order_id), reference: s(order?.reference), customerName: s(cust?.name), amount: n(r.amount), utr: s(r.utr), mode: s(r.mode) as PaymentRow["mode"], status: s(r.status) as PaymentRow["status"], paidOn: s(r.paid_on) };
      });
    },
    async recordPayment(orderId, amount, mode, utr) {
      const row = await ok<Row>(sb.from("payments").insert({ studio_id: sid(), order_id: orderId, amount, mode, utr: utr.trim() ? utr.trim().toUpperCase() : null, status: "pending" }).select("id").single());
      try { await ok(sb.rpc("decide_payment", { pid: s(row.id), decision: "verified" })); }
      catch (e) { await sb.from("payments").delete().eq("id", s(row.id)); throw e; }
    },
    async decidePayment(id, decision, amount) { await ok(sb.rpc("decide_payment", { pid: id, decision, verified_amount: amount ?? null })); },
    async expenses() {
      const rows = await ok<Row[]>(sb.from("expenses").select("*").order("spent_on", { ascending: false }));
      return rows.map((r): ExpenseRow => ({ id: s(r.id), date: s(r.spent_on), amount: n(r.amount), category: s(r.category), note: s(r.note) }));
    },
    async addExpense(e) { await ok(sb.from("expenses").insert({ studio_id: sid(), spent_on: e.date, amount: e.amount, category: e.category, note: e.note })); },
    async members() {
      const [m, i] = await Promise.all([ok<Row[]>(sb.from("studio_members").select("email, role")), ok<Row[]>(sb.from("studio_invites").select("email, role"))]);
      return [...m.map((r): MemberRow => ({ email: s(r.email), role: s(r.role) as Role, pending: false })), ...i.map((r): MemberRow => ({ email: s(r.email), role: s(r.role) as Role, pending: true }))];
    },
    async invite(email, role) { await ok(sb.from("studio_invites").upsert({ studio_id: sid(), email: email.trim().toLowerCase(), role })); },
    async removeMember(email) {
      await ok(sb.from("studio_invites").delete().eq("studio_id", sid()).eq("email", email));
      await ok(sb.from("studio_members").delete().eq("studio_id", sid()).eq("email", email));
    },
    async usage() { return ok<{ ordersThisMonth: number; adminLogins: number }>(sb.rpc("studio_usage", { sid: sid() })); },
    async backup() {
      const get = (t: string) => ok<Row[]>(sb.from(t).select("*"));
      const [customers, orders, payments, expenses] = await Promise.all([get("customers"), get("orders"), get("payments"), get("expenses")]);
      return makeBackup(me?.studio.slug || "studio", { customers, orders, payments, expenses });
    },
    async sentReminders() {
      const rows = await ok<Row[]>(sb.from("reminders_sent").select("key, order:orders(reference)"));
      return new Set(rows.map((r) => `${s((r.order as Row | undefined)?.reference)}:${s(r.key)}`));
    },
    async markReminderSent(orderId, key) { await ok(sb.from("reminders_sent").upsert({ studio_id: sid(), order_id: orderId, key })); },
    async markReviewSent(orderId) { await ok(sb.from("orders").update({ review_sent_at: new Date().toISOString() }).eq("id", orderId)); },
  };
}
