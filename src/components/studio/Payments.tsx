"use client";

import { useState } from "react";
import { allowed } from "@/lib/studio/features/roles";
import { Empty, Err, Field, Locked, btn, btnSolid, inr, input, useLoad, type Ctx } from "./ui";

export default function Payments({ ctx }: { ctx: Ctx }) {
  const can = allowed(ctx.me.role, "payments.approve");
  const { data: pay, error } = useLoad(() => (can ? ctx.api.payments() : Promise.resolve([])), [ctx.v, can]);
  const { data: orders } = useLoad(() => ctx.api.orders(), [ctx.v]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [f, setF] = useState({ orderId: "", amount: "", mode: "Cash" as "UPI" | "Cash" | "Bank", utr: "" });
  if (!can) return <Locked what="Payments" />;
  const pending = (pay || []).filter((p) => p.status === "pending");
  const done = (pay || []).filter((p) => p.status !== "pending").slice(0, 12);

  return (
    <div className="space-y-10">
      <Err text={error} />
      <section aria-label="Waiting for review">
        <h3 className="font-display text-xl">Waiting for review ({pending.length})</h3>
        {pending.length === 0 && <Empty text="Nothing waiting. New proofs from customers appear here." />}
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {pending.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-[15px]" data-payment={p.id}>
              <div className="min-w-[200px] flex-1">
                <p className="font-medium">{p.customerName} <span className="text-mute">· {p.reference}</span></p>
                <p className="text-[13px] text-mute">UTR {p.utr || "none"} · {p.mode} · claimed {inr(p.amount)}</p>
              </div>
              <input className={input + " !w-28"} aria-label={`Verified amount for ${p.reference}`} type="number" min="1" value={amounts[p.id] ?? String(p.amount)} onChange={(e) => setAmounts({ ...amounts, [p.id]: e.target.value })} />
              <button className={btnSolid} onClick={() => ctx.act(() => ctx.api.decidePayment(p.id, "verified", Number(amounts[p.id] ?? p.amount)), "Payment approved")}>Approve</button>
              <button className={btn} onClick={() => ctx.act(() => ctx.api.decidePayment(p.id, "rejected"), "Payment rejected")}>Reject</button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Record a payment">
        <h3 className="font-display text-xl">Record a payment you received</h3>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await ctx.act(() => ctx.api.recordPayment(f.orderId, Number(f.amount), f.mode, f.utr), "Payment recorded");
            if (ok) setF({ ...f, amount: "", utr: "" });
          }}
        >
          <Field label="Booking">
            <select className={input} required value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })}>
              <option value="">Choose…</option>
              {(orders || []).map((o) => <option key={o.id} value={o.id}>{o.reference} · {o.customerName} · due {inr(o.total - o.paid)}</option>)}
            </select>
          </Field>
          <Field label="Amount (₹)"><input className={input} required type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="How paid">
            <select className={input} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as typeof f.mode })}><option>Cash</option><option>UPI</option><option>Bank</option></select>
          </Field>
          <Field label="UTR (UPI or bank)"><input className={input} value={f.utr} onChange={(e) => setF({ ...f, utr: e.target.value })} /></Field>
          <div className="sm:col-span-4"><button className={btnSolid}>Record payment</button></div>
        </form>
      </section>

      <section aria-label="Recent decisions">
        <h3 className="font-display text-xl">Recent</h3>
        {done.length === 0 && <Empty text="No decisions yet." />}
        <ul className="mt-3 divide-y divide-line border-y border-line text-[14px]">
          {done.map((p) => (
            <li key={p.id} className="flex justify-between gap-3 py-2"><span>{p.customerName} · {p.reference} · {p.mode}</span><span className={p.status === "verified" ? "" : "text-mute"}>{inr(p.amount)} {p.status}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
