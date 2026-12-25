"use client";

import { useState } from "react";
import { studio } from "@/lib/studio/config";
import { buildInvoice } from "@/lib/studio/features/invoice";
import { invoicePdf } from "@/lib/studio/features/invoicePdf";
import { allowed } from "@/lib/studio/features/roles";
import { Empty, Err, Field, Locked, btnSolid, download, inr, input, todayIST, useLoad, type Ctx } from "./ui";

export default function Invoices({ ctx }: { ctx: Ctx }) {
  const can = allowed(ctx.me.role, "payments.approve");
  const { data: orders, error } = useLoad(() => ctx.api.orders(), [ctx.v]);
  const [id, setId] = useState("");
  const [kind, setKind] = useState<"Invoice" | "Receipt">("Invoice");
  const [gstin, setGstin] = useState("");
  const [state, setState] = useState(studio.invoice.stateCode);
  const [inclusive, setInclusive] = useState(false);
  const [discount, setDiscount] = useState("");
  if (!can) return <Locked what="Invoices" />;
  const o = (orders || []).find((x) => x.id === id);
  const number = o ? Number(o.reference.replace(/\D/g, "").slice(-6)) || 1 : 1;
  const inv = o ? buildInvoice({ invoice: studio.invoice }, {
    number, date: todayIST(), customerName: o.customerName, customerGstin: gstin.trim().toUpperCase(), customerStateCode: state,
    lines: [{ description: `${o.packageName || o.eventType}${o.eventDate ? ` (${o.eventDate})` : ""}`, qty: 1, rate: o.total }],
    discount: Number(discount) || 0, gstInclusive: inclusive, paid: o.paid,
  }) : null;

  return (
    <div className="space-y-6">
      <Err text={error} />
      {(orders || []).length === 0 && <Empty text="Add a booking first." />}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Booking">
          <select className={input} value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose…</option>
            {(orders || []).map((x) => <option key={x.id} value={x.id}>{x.reference} · {x.customerName}</option>)}
          </select>
        </Field>
        <Field label="Document"><select className={input} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option>Invoice</option><option>Receipt</option></select></Field>
        <Field label="Discount (₹)"><input className={input} type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
        <Field label="Customer GSTIN (optional)"><input className={input} value={gstin} onChange={(e) => setGstin(e.target.value)} /></Field>
        <Field label="Customer state code"><input className={input} maxLength={2} value={state} onChange={(e) => setState(e.target.value.replace(/\D/g, ""))} /></Field>
        {studio.invoice.gstRate > 0 && <label className="flex items-end gap-2 pb-2 text-[14px]"><input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} /> Prices include GST</label>}
      </div>
      {studio.invoice.gstRate === 0 && <p className="text-[14px] text-mute">GST is off for this studio. Set a GST rate and GSTIN in the setup wizard to add tax.</p>}
      {inv && o && (
        <div className="border border-line p-4 text-[15px]" aria-label="Invoice preview">
          <p className="font-medium">{kind} {inv.invoiceNo}</p>
          <p className="text-mute">{inv.customerName} · {inv.date}</p>
          <dl className="mt-3 grid max-w-sm grid-cols-2 gap-y-1">
            <dt>Subtotal</dt><dd className="text-right">{inr(inv.subtotal)}</dd>
            {inv.discount > 0 && <><dt>Discount</dt><dd className="text-right">- {inr(inv.discount)}</dd></>}
            {inv.gstRate > 0 && (inv.interState
              ? <><dt>IGST {inv.gstRate}%</dt><dd className="text-right">{inr(inv.igst)}</dd></>
              : <><dt>CGST {inv.gstRate / 2}%</dt><dd className="text-right">{inr(inv.cgst)}</dd><dt>SGST {inv.gstRate / 2}%</dt><dd className="text-right">{inr(inv.sgst)}</dd></>)}
            <dt className="font-medium">Total</dt><dd className="text-right font-medium">{inr(inv.total)}</dd>
            <dt>Paid</dt><dd className="text-right">{inr(inv.paid)}</dd>
            <dt>Balance</dt><dd className="text-right">{inr(inv.balance)}</dd>
          </dl>
          <button className={btnSolid + " mt-4"} onClick={() => download(`${inv.invoiceNo.replace(/\//g, "-")}.pdf`, invoicePdf({ name: ctx.me.studio.name, address: studio.address, gstin: studio.gstin, msme: studio.msme, phone: studio.phone, email: studio.email }, inv, kind) as BlobPart, "application/pdf")}>Download PDF</button>
        </div>
      )}
    </div>
  );
}
