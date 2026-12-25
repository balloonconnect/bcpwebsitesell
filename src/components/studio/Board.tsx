"use client";

import { useState } from "react";
import { canMove, STAGES, STAGE_LABEL, groupByStage, stageValue } from "@/lib/studio/features/board";
import { allowed } from "@/lib/studio/features/roles";
import { Empty, Err, Field, btn, btnSolid, inr, input, useLoad, type Ctx } from "./ui";

const BLANK = { customerName: "", phone: "", eventType: "Wedding", eventDate: "", packageName: "", total: "" };

export default function Board({ ctx }: { ctx: Ctx }) {
  const { data, error } = useLoad(() => ctx.api.orders(), [ctx.v]);
  const [f, setF] = useState(BLANK);
  const canEdit = allowed(ctx.me.role, "orders.edit");
  const groups = groupByStage(data || []);
  const value = stageValue(data || []);
  const orderOf = (ref: string) => (data || []).find((o) => o.reference === ref)!;

  return (
    <div>
      <Err text={error} />
      {canEdit && (
        <form
          className="mb-8 grid gap-3 border border-line p-4 sm:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await ctx.act(() => ctx.api.createOrder({ ...f, total: Number(f.total) }), "Booking added");
            if (ok) setF(BLANK);
          }}
        >
          <Field label="Customer name"><input className={input} required value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value })} /></Field>
          <Field label="Mobile number"><input className={input} required inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Event"><input className={input} required value={f.eventType} onChange={(e) => setF({ ...f, eventType: e.target.value })} /></Field>
          <Field label="Event date"><input className={input} type="date" value={f.eventDate} onChange={(e) => setF({ ...f, eventDate: e.target.value })} /></Field>
          <Field label="Package"><input className={input} value={f.packageName} onChange={(e) => setF({ ...f, packageName: e.target.value })} /></Field>
          <Field label="Total (₹)"><input className={input} required type="number" min="1" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /></Field>
          <div className="sm:col-span-3"><button className={btnSolid}>Add booking</button></div>
        </form>
      )}
      {data && data.length === 0 && <Empty text="No bookings yet." />}
      <div className="-mx-1 flex gap-3 overflow-x-auto pb-4" aria-label="Booking board">
        {STAGES.map((st) => (
          <section key={st} className="min-w-[230px] flex-1 border border-line bg-bone p-3" aria-label={STAGE_LABEL[st]}>
            <h3 className="flex items-baseline justify-between text-[13px] font-medium uppercase tracking-label">
              <span>{STAGE_LABEL[st]}</span><span className="text-mute">{groups[st].length}</span>
            </h3>
            <p className="text-[12px] text-mute">{inr(value[st])}</p>
            <ul className="mt-3 space-y-2">
              {groups[st].map((j) => {
                const o = orderOf(j.reference);
                const i = STAGES.indexOf(st);
                return (
                  <li key={o.id} className="border border-line bg-paper p-3 text-[14px]" data-ref={o.reference}>
                    <p className="font-medium">{o.customerName}</p>
                    <p className="text-[12px] text-mute">{o.reference} · {o.eventType}{o.eventDate ? ` · ${o.eventDate}` : ""}</p>
                    <p className="mt-1">{inr(o.total)} <span className="text-mute">· paid {inr(o.paid)}</span></p>
                    {canEdit && (
                      <div className="mt-2 flex gap-2">
                        <button className={btn} disabled={i === 0} aria-label={`Move ${o.reference} back`} onClick={() => ctx.act(() => ctx.api.setStage(o.id, STAGES[i - 1]), "Moved")}>←</button>
                        <button className={btn} disabled={i === STAGES.length - 1 || !canMove(st, STAGES[i + 1])} aria-label={`Move ${o.reference} forward`} onClick={() => ctx.act(() => ctx.api.setStage(o.id, STAGES[i + 1]), "Moved")}>→</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
