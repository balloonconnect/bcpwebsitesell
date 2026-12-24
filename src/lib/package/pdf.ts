import { site } from "../../data/catalog";
import { computeQuote, eventName, formatDate, formatTime } from "./engine";
import { DISCLAIMER } from "./message";
import type { PackageState } from "./types";

// The built-in PDF fonts have no ₹ glyph, so the quotation uses "Rs.".
const rs = (n: number) => `Rs. ${Math.round(n).toLocaleString("en-IN")}`;

/** Builds the quotation PDF in the browser and returns it as a Blob (jsPDF is loaded on demand). */
export async function buildQuotationPdf(state: PackageState): Promise<Blob> {
  const [{ jsPDF }, autoTable] = await Promise.all([import("jspdf"), import("jspdf-autotable").then((m) => m.default)]);
  const q = computeQuote(state);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  let y = 48;

  doc.setFont("helvetica", "bold").setFontSize(18).text(site.artist, M, y);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(110);
  doc.text(`${site.phone}  |  ${site.email}  |  ${site.instagramHandle}`, M, (y += 16));
  doc.setTextColor(0).setFont("helvetica", "bold").setFontSize(13).text("Estimated Photography Package Quotation", M, (y += 30));
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(110).text(`Prepared ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`, W - M, y, { align: "right" });
  doc.setTextColor(0);

  const c = state.customer;
  doc.setFontSize(10).setFont("helvetica", "bold").text("Customer", M, (y += 26));
  doc.setFont("helvetica", "normal");
  doc.text([`${c.name || "-"}`, `WhatsApp: ${c.whatsapp || "-"}${c.email ? `   Email: ${c.email}` : ""}`, `City: ${c.city || "-"}   Preferred contact: ${c.contact}`], M, (y += 14), { lineHeightFactor: 1.4 });
  y += 40;

  if (state.events.length) {
    autoTable(doc, {
      startY: y,
      head: [["Event", "Date", "Time", "Venue"]],
      body: state.events.map((ev) => [eventName(state.events, ev), formatDate(ev.date) || "-", ev.start && ev.end ? `${formatTime(ev.start)} - ${formatTime(ev.end)}` : "-", [ev.venue, ev.location].filter(Boolean).join(", ") || "-"]),
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [17, 17, 17] },
      margin: { left: M, right: M },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  }

  const body: (string | number)[][] = q.lines.map((l) => [l.group, l.label, l.qty]);
  for (const l of q.quoteLines) body.push(["Quote", l.label, l.qty]);
  autoTable(doc, {
    startY: y,
    head: [["Category", "Item", "Qty"]],
    body: body.length ? body : [["-", "No services selected", "-"]],
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [17, 17, 17] },
    columnStyles: { 2: { halign: "center" } },
    margin: { left: M, right: M },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;

  autoTable(doc, {
    startY: y,
    body: [
      ["Estimated Total", rs(q.total)],
      ...q.schedule.map((s) => [`${s.label} (${s.pct}%) - ${s.when}`, rs(s.amount)]),
    ],
    styles: { fontSize: 10, cellPadding: 5 },
    columnStyles: { 1: { halign: "right" } },
    tableWidth: 300,
    margin: { left: W - M - 300 },
    didParseCell: (d) => {
      if (d.row.index === 0) d.cell.styles.fontStyle = "bold";
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;

  doc.setFontSize(8.5).setTextColor(90);
  const notes = [...q.notes, DISCLAIMER];
  const wrapped = doc.splitTextToSize(notes.join("\n"), W - M * 2);
  if (y + wrapped.length * 11 > doc.internal.pageSize.getHeight() - 30) {
    doc.addPage();
    y = 48;
  }
  doc.text(wrapped, M, y);
  return doc.output("blob");
}
