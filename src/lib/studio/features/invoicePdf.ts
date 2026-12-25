import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { StudioSettings } from "../types";
import type { Invoice } from "./invoice";

const money = (n: number) => "Rs " + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One-page invoice or receipt as a PDF (bytes). Runs in the browser and in Node. */
export function invoicePdf(s: Pick<StudioSettings, "name" | "address" | "gstin" | "msme" | "phone" | "email">, inv: Invoice, kind: "Invoice" | "Receipt" = "Invoice"): Uint8Array {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFontSize(18).text(s.name, 14, 18);
  doc.setFontSize(9).setTextColor(90);
  const head = [s.address, s.gstin && `GSTIN: ${s.gstin}`, s.msme, [s.phone, s.email].filter(Boolean).join("  ·  ")].filter(Boolean) as string[];
  head.forEach((t, i) => doc.text(t, 14, 24 + i * 5));
  doc.setTextColor(0).setFontSize(14).text(kind.toUpperCase(), 196, 18, { align: "right" });
  doc.setFontSize(9).text(`No: ${inv.invoiceNo}`, 196, 24, { align: "right" }).text(`Date: ${inv.date}`, 196, 29, { align: "right" });
  doc.setFontSize(10).text(`Billed to: ${inv.customerName}`, 14, 50);
  if (inv.customerGstin) doc.text(`GSTIN: ${inv.customerGstin}`, 14, 55);
  autoTable(doc, {
    startY: 62, head: [["Description", "Qty", "Rate", "Amount"]],
    body: inv.lines.map((l) => [l.description, String(l.qty), money(l.rate), money(l.amount)]),
    styles: { fontSize: 9 }, headStyles: { fillColor: [20, 17, 15] },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
  });
  const rows: [string, string][] = [["Subtotal", money(inv.subtotal)]];
  if (inv.discount) rows.push(["Discount", "- " + money(inv.discount)]);
  if (inv.gstRate > 0) {
    rows.push(["Taxable value", money(inv.taxable)]);
    if (inv.interState) rows.push([`IGST ${inv.gstRate}%`, money(inv.igst)]);
    else { rows.push([`CGST ${inv.gstRate / 2}%`, money(inv.cgst)]); rows.push([`SGST ${inv.gstRate / 2}%`, money(inv.sgst)]); }
  }
  rows.push(["Total", money(inv.total)], ["Paid", money(inv.paid)], ["Balance", money(inv.balance)]);
  // @ts-expect-error lastAutoTable is added by the plugin
  const y: number = (doc.lastAutoTable?.finalY ?? 100) + 8;
  autoTable(doc, { startY: y, body: rows, theme: "plain", styles: { fontSize: 10 }, tableWidth: 80, margin: { left: 116 }, columnStyles: { 1: { halign: "right" } } });
  if (inv.gstRate === 0) doc.setFontSize(8).setTextColor(110).text("GST not charged.", 14, 285);
  return new Uint8Array(doc.output("arraybuffer"));
}
