import type { StudioSettings } from "../types";

export type InvoiceLine = { description: string; qty: number; rate: number };
export type InvoiceInput = { number: number; date: string; customerName: string; customerGstin?: string; customerStateCode?: string; lines: InvoiceLine[]; discount?: number; gstInclusive?: boolean; paid?: number };
export type Invoice = {
  invoiceNo: string; date: string; customerName: string; customerGstin: string;
  lines: (InvoiceLine & { amount: number })[];
  subtotal: number; discount: number; taxable: number;
  gstRate: number; cgst: number; sgst: number; igst: number; tax: number; total: number; paid: number; balance: number;
  interState: boolean;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Indian financial year label for a yyyy-mm-dd date: April to March, for example 2026-27. */
export function financialYear(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const invoiceNumber = (prefix: string, date: string, n: number) => `${prefix}/${financialYear(date)}/${String(n).padStart(4, "0")}`;

/** Build an invoice. GST is split into CGST + SGST inside the studio's state and IGST across states.
 *  With `gstInclusive`, entered rates already contain GST. A GST rate of 0 produces a plain bill of supply style invoice. */
export function buildInvoice(s: Pick<StudioSettings, "invoice">, i: InvoiceInput): Invoice {
  const lines = i.lines.map((l) => ({ ...l, amount: r2(l.qty * l.rate) }));
  const subtotal = r2(lines.reduce((t, l) => t + l.amount, 0));
  const discount = r2(Math.min(Math.max(i.discount || 0, 0), subtotal));
  const rate = s.invoice.gstRate;
  const gross = r2(subtotal - discount);
  const taxable = rate > 0 && i.gstInclusive ? r2(gross / (1 + rate / 100)) : gross;
  const tax = rate > 0 ? r2(taxable * rate / 100) : 0;
  const interState = !!i.customerStateCode && i.customerStateCode !== s.invoice.stateCode;
  const igst = interState ? tax : 0;
  const cgst = interState ? 0 : r2(tax / 2);
  const sgst = interState ? 0 : r2(tax - cgst);
  const total = r2(taxable + tax);
  const paid = r2(Math.min(Math.max(i.paid || 0, 0), total));
  return {
    invoiceNo: invoiceNumber(s.invoice.prefix, i.date, i.number), date: i.date, customerName: i.customerName, customerGstin: i.customerGstin || "",
    lines, subtotal, discount, taxable, gstRate: rate, cgst, sgst, igst, tax, total, paid, balance: r2(total - paid), interState,
  };
}
