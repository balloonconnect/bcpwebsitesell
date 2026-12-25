"use client";

import { useState } from "react";
import { expensesByCategory, monthlySummary } from "@/lib/studio/features/finance";
import { allowed } from "@/lib/studio/features/roles";
import { Empty, Err, Field, Locked, btnSolid, inr, input, todayIST, useLoad, type Ctx } from "./ui";

export default function Money({ ctx }: { ctx: Ctx }) {
  const can = allowed(ctx.me.role, "finance.view");
  const { data: exp, error } = useLoad(() => (can ? ctx.api.expenses() : Promise.resolve([])), [ctx.v, can]);
  const { data: pay } = useLoad(() => (can ? ctx.api.payments() : Promise.resolve([])), [ctx.v, can]);
  const [f, setF] = useState({ date: todayIST(), amount: "", category: "Travel", note: "" });
  if (!can) return <Locked what="Income and expenses" />;

  const rows = monthlySummary((pay || []).filter((p) => p.status === "verified").map((p) => ({ date: p.paidOn, amount: p.amount })), (exp || []).map((e) => ({ date: e.date, amount: e.amount })));
  const cats = expensesByCategory((exp || []).map((e) => ({ date: e.date, amount: e.amount, category: e.category })));
  const total = rows.reduce((t, r) => ({ income: t.income + r.income, expenses: t.expenses + r.expenses }), { income: 0, expenses: 0 });

  return (
    <div className="space-y-10">
      <Err text={error} />
      <section aria-label="Month by month">
        <h3 className="font-display text-xl">Income against expenses</h3>
        <p className="mt-1 text-[14px] text-mute">Income counts verified payments by the day received.</p>
        {rows.length === 0 ? <Empty text="Nothing to show yet." /> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-[14px]">
              <thead><tr className="border-b border-line text-[12px] uppercase tracking-label text-mute"><th className="py-2">Month</th><th>Income</th><th>Expenses</th><th>Profit</th><th>Margin</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month} className="border-b border-line" data-month={r.month}><td className="py-2">{r.month}</td><td>{inr(r.income)}</td><td>{inr(r.expenses)}</td><td className={r.profit < 0 ? "text-flame-strong" : ""}>{inr(r.profit)}</td><td>{r.margin === null ? "–" : r.margin + "%"}</td></tr>
                ))}
                <tr className="font-medium"><td className="py-2">All</td><td>{inr(total.income)}</td><td>{inr(total.expenses)}</td><td>{inr(total.income - total.expenses)}</td><td /></tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Expenses by category">
        <h3 className="font-display text-xl">Where the money went</h3>
        <ul className="mt-3 divide-y divide-line border-y border-line text-[14px]">{cats.map((c) => <li key={c.category} className="flex justify-between py-2"><span>{c.category}</span><span>{inr(c.amount)}</span></li>)}</ul>
      </section>

      <section aria-label="Add an expense">
        <h3 className="font-display text-xl">Add an expense</h3>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await ctx.act(() => ctx.api.addExpense({ date: f.date, amount: Number(f.amount), category: f.category, note: f.note }), "Expense added");
            if (ok) setF({ ...f, amount: "", note: "" });
          }}
        >
          <Field label="Date"><input className={input} type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Amount (₹)"><input className={input} type="number" min="1" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Category">
            <select className={input} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{["Travel", "Equipment", "Printing", "Staff", "Marketing", "Rent", "Other"].map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Note"><input className={input} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <div className="sm:col-span-4"><button className={btnSolid}>Add expense</button></div>
        </form>
      </section>
    </div>
  );
}
