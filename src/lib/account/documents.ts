import QRCode from "qrcode";
import { site } from "../../data/catalog";
import { PORTAL, upiLink, fmtDateTime, type Order } from "./api";

// The built-in PDF fonts have no ₹ glyph, so documents use "Rs.".
const rs = (n: number) => { const v = Number(n || 0); return `Rs. ${v.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`; };
const today = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const ACCENT: [number, number, number] = [226, 94, 36];
const INK: [number, number, number] = [17, 17, 17];
const MUTE: [number, number, number] = [105, 105, 105];

export type DocKind = "quotation" | "invoice";
export const docNumber = (kind: DocKind, reference: string) => `${kind === "invoice" ? "INV" : "QTN"}-${reference}`;
export const docFileName = (kind: DocKind, reference: string) => `BCP-${kind === "invoice" ? "Invoice" : "Quotation"}-${reference}.pdf`;

async function dataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => ok(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** The package + extra items as printable lines. Older orders with no package details still get one line. */
export function orderLines(o: Order) {
  const pkgTotal = o.packageTotal ?? Math.max(0, o.total - (o.extrasTotal || 0));
  const discount = o.discount && o.discount.amount > 0 ? o.discount : null;
  const lines = [
    {
      name: o.packageName || `${o.eventType || "Photography"} package`,
      details: o.packageDetails || [],
      qty: 1,
      rate: pkgTotal,
      amount: pkgTotal,
    },
    ...(o.items || []).map((i) => ({ name: i.name, details: [] as string[], qty: i.qty, rate: i.price, amount: i.amount })),
  ];
  return { lines, pkgTotal, extras: o.extrasTotal || 0, discount };
}

/** Builds a quotation or invoice PDF in the browser (jsPDF is loaded on demand) and returns it as a Blob. */
export async function buildOrderPdf(o: Order, kind: DocKind, contact?: { phone?: string; email?: string }): Promise<Blob> {
  const [{ jsPDF }, autoTable] = await Promise.all([import("jspdf"), import("jspdf-autotable").then((m) => m.default)]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const last = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const isInvoice = kind === "invoice";
  const { lines, pkgTotal, extras, discount } = orderLines(o);
  const ms = o.milestones || [];

  // ── Letterhead ────────────────────────────────────────────
  const logo = await dataUrl("/brand/bcp-logo-256.png");
  let y = 44;
  if (logo) doc.addImage(logo, "PNG", M, y - 8, 52, 52);
  const tx = logo ? M + 64 : M;
  doc.setTextColor(...INK).setFont("helvetica", "bold").setFontSize(17).text(site.artist, tx, y + 10);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTE).text(site.tagline, tx, y + 25);
  doc.text(`Serving ${site.serviceText}`, tx, y + 38);
  const right = [site.address, site.phone, site.email, site.instagramHandle, site.url.replace(/^https?:\/\//, ""), `MSME: ${site.msme}`].filter(Boolean);
  doc.setFontSize(8.5).text(right, W - M, y, { align: "right", lineHeightFactor: 1.5 });
  y += 62;
  doc.setDrawColor(...ACCENT).setLineWidth(1.6).line(M, y, W - M, y);

  // ── Title + document details ──────────────────────────────
  y += 34;
  doc.setTextColor(...INK).setFont("helvetica", "bold").setFontSize(22).text(isInvoice ? "INVOICE" : "QUOTATION", M, y);
  const meta: [string, string][] = [
    [isInvoice ? "Invoice no." : "Quotation no.", docNumber(kind, o.reference)],
    ["Date", today()],
    ["Booking ref.", o.reference],
  ];
  doc.setFontSize(9.5);
  meta.forEach(([k, v], i) => {
    doc.setFont("helvetica", "normal").setTextColor(...MUTE).text(k, W - M - 190, y - 14 + i * 14);
    doc.setFont("helvetica", "bold").setTextColor(...INK).text(v, W - M, y - 14 + i * 14, { align: "right" });
  });

  y += 26;
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTE).text(isInvoice ? "BILLED TO" : "PREPARED FOR", M, y);
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK).text(o.customerName || "-", M, y + 15);
  const billTo = [o.eventType ? `Event: ${o.eventType}${o.eventDate ? ` · ${o.eventDate}` : ""}` : "", contact?.phone ? `Mobile: ${contact.phone}` : "", contact?.email ? `Email: ${contact.email}` : ""].filter(Boolean);
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTE).text(billTo, M, y + 29, { lineHeightFactor: 1.45 });
  y += 36 + billTo.length * 14;

  // ── Items ─────────────────────────────────────────────────
  autoTable(doc, {
    startY: y,
    head: [["#", "Description", "Qty", "Rate", "Amount"]],
    body: lines.map((l, i) => [String(i + 1), l.details.length ? `${l.name}\n${l.details.map((d) => `• ${d}`).join("\n")}` : l.name, String(l.qty), rs(l.rate), rs(l.amount)]),
    styles: { fontSize: 9.5, cellPadding: 6, textColor: INK, lineColor: [225, 225, 225], lineWidth: 0.4 },
    headStyles: { fillColor: INK, textColor: 255 },
    columnStyles: { 0: { cellWidth: 26, halign: "center" }, 2: { cellWidth: 38, halign: "center" }, 3: { cellWidth: 80, halign: "right" }, 4: { cellWidth: 86, halign: "right" } },
    didParseCell: (d) => {
      if (d.section === "head") d.cell.styles.halign = ({ 0: "center", 2: "center", 3: "right", 4: "right" } as Record<number, "center" | "right">)[d.column.index] || "left";
      if (d.section === "body" && d.column.index === 1 && String(d.cell.raw).includes("\n")) d.cell.styles.fontSize = 9;
    },
    margin: { left: M, right: M },
  });
  y = last() + 12;

  // ── Totals ────────────────────────────────────────────────
  const totals: [string, string, boolean?][] = [["Package", rs(pkgTotal)]];
  if (discount) totals.push([`${discount.label}${discount.type === "percent" ? ` (${discount.value}%)` : ""}`, `- ${rs(discount.amount)}`]);
  if (extras > 0) totals.push(["Additional items", rs(extras)]);
  totals.push(["Total", rs(o.total), true]);
  if (isInvoice) {
    totals.push(["Paid", rs(o.paid)]);
    totals.push([o.balance > 0 ? "Balance due" : "Balance", o.balance > 0 ? rs(o.balance) : "Rs. 0 - PAID IN FULL", true]);
  }
  autoTable(doc, {
    startY: y,
    body: totals.map(([k, v]) => [k, v]),
    styles: { fontSize: 10, cellPadding: 5, lineColor: [225, 225, 225], lineWidth: 0.4 },
    columnStyles: { 0: { cellWidth: 140 }, 1: { halign: "right" } },
    tableWidth: 290,
    margin: { left: W - M - 290, right: M },
    didParseCell: (d) => {
      if (totals[d.row.index]?.[2]) d.cell.styles.fontStyle = "bold";
    },
  });
  y = last() + 20;

  // ── Payment schedule ──────────────────────────────────────
  if (ms.length) {
    const label: Record<string, string> = { paid: "Paid", proof_pending: "Under review", due: "Due now", upcoming: "Upcoming" };
    if (y > H - 220) { doc.addPage(); y = 48; }
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK).text("Payment schedule", M, y);
    autoTable(doc, {
      startY: y + 6,
      head: [["Stage", "Share", "Amount", isInvoice ? "Status" : "When"]],
      body: ms.map((m) => [
        `${m.key === "album" && extras > 0 ? `${m.label} (incl. additional items)` : m.label}${m.delivers ? `\nDelivers: ${m.delivers}` : ""}`,
        `${m.pct}%`,
        rs(m.amount),
        isInvoice ? label[m.status] || "" : m.due,
      ]),
      styles: { fontSize: 9, cellPadding: 5, lineColor: [225, 225, 225], lineWidth: 0.4 },
      headStyles: { fillColor: [245, 245, 245], textColor: INK },
      columnStyles: { 1: { halign: "center", cellWidth: 44 }, 2: { halign: "right", cellWidth: 86 } },
      didParseCell: (d) => {
        if (d.section === "head") d.cell.styles.halign = ({ 1: "center", 2: "right" } as Record<number, "center" | "right">)[d.column.index] || "left";
      },
      margin: { left: M, right: M },
    });
    y = last() + 16;
  }

  // ── Payments received (invoice) ───────────────────────────
  const received = (o.history || []).filter((h) => h.kind === "verified" || h.kind === "earlier" || h.kind === "cash");
  if (isInvoice && received.length) {
    if (y > H - 200) { doc.addPage(); y = 48; }
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK).text("Payments received", M, y);
    autoTable(doc, {
      startY: y + 6,
      head: [["Date & time", "Mode", "Reference", "% of total", "Amount"]],
      body: received.map((h) => [
        h.at ? fmtDateTime(h.at) : "Earlier payments",
        h.kind === "cash" ? "Cash" : h.kind === "earlier" ? "-" : h.mode || "UPI",
        h.utr ? `UTR ${h.utr}` : h.note || "-",
        `${h.pct ?? (o.total > 0 ? Math.round((h.amount / o.total) * 1000) / 10 : 0)}%`,
        rs(h.amount),
      ]),
      styles: { fontSize: 9, cellPadding: 5, lineColor: [225, 225, 225], lineWidth: 0.4 },
      headStyles: { fillColor: [245, 245, 245], textColor: INK },
      columnStyles: { 3: { halign: "right", cellWidth: 62 }, 4: { halign: "right", cellWidth: 84 } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index >= 3) d.cell.styles.halign = "right";
      },
      margin: { left: M, right: M },
    });
    y = last() + 16;
  }

  // ── How to pay ────────────────────────────────────────────
  const dueNow = isInvoice ? o.balance : ms[0]?.amount ?? o.total;
  const showPay = dueNow > 0;
  const qr = showPay ? await QRCode.toDataURL(upiLink({ reference: o.reference, balance: dueNow }, dueNow), { errorCorrectionLevel: "M", margin: 1, width: 300 }).catch(() => null) : null;
  const blockH = 104;
  if (y > H - blockH - 80) { doc.addPage(); y = 48; }
  if (showPay) {
    doc.setDrawColor(225).setLineWidth(0.6).roundedRect(M, y, W - M * 2, blockH, 4, 4);
    if (qr) doc.addImage(qr, "PNG", M + 10, y + 10, 84, 84);
    const px = M + (qr ? 108 : 14);
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK).text(isInvoice ? "Pay the balance by UPI" : "Pay the booking advance by UPI", px, y + 24);
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...MUTE);
    doc.text([`Amount: ${rs(dueNow)}`, `UPI ID: ${PORTAL.upiId}`, `Payee: ${PORTAL.payee}`, `Then share the payment proof at ${site.url.replace(/^https?:\/\//, "")}/account/ (booking ref. ${o.reference}).`], px, y + 40, { lineHeightFactor: 1.5, maxWidth: W - M - px - 10 });
    y += blockH + 16;
  }

  if (o.customerNote) {
    const noteLines = doc.splitTextToSize(`Note: ${o.customerNote}`, W - M * 2 - 16);
    if (y + noteLines.length * 12 + 20 > H - 60) { doc.addPage(); y = 48; }
    doc.setFillColor(245, 245, 245).roundedRect(M, y - 10, W - M * 2, noteLines.length * 12 + 14, 3, 3, "F");
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...INK).text(noteLines, M + 8, y + 4, { lineHeightFactor: 1.3 });
    y += noteLines.length * 12 + 22;
  }

  // ── Terms + thank-you ─────────────────────────────────────
  const pc = (i: number) => `${o.milestones?.[i]?.pct ?? [10, 50, 30, 10][i]}%`;
  const terms = [
    `Payments are made in four stages (${pc(0)} booking, ${pc(1)} photos, ${pc(2)} video and album layout, ${pc(3)} album and frame delivery) and each delivery is released once its stage is paid.`,
    "Additional items added after booking are collected with the final stage.",
    "Dates are confirmed once availability is checked. Edited photos are delivered through a private online gallery.",
  ];
  const wrapped = doc.splitTextToSize(terms.map((t) => `• ${t}`).join("\n"), W - M * 2);
  if (y + wrapped.length * 11 + 60 > H - 40) { doc.addPage(); y = 48; }
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("Terms", M, y);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTE).text(wrapped, M, y + 14, { lineHeightFactor: 1.4 });
  y += 24 + wrapped.length * 11;
  doc.setFont("helvetica", "italic").setFontSize(10).setTextColor(...INK).text("Thank you for choosing Balloon Connect Photography.", M, y);

  // ── Footer on every page ──────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225).setLineWidth(0.5).line(M, H - 34, W - M, H - 34);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTE);
    doc.text(`${site.artist}  |  ${site.phone}  |  ${site.email}  |  MSME: ${site.msme}`, M, H - 20);
    doc.text(`${docNumber(kind, o.reference)}  ·  Page ${p} of ${pages}`, W - M, H - 20, { align: "right" });
  }
  return doc.output("blob");
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** A ready-to-send WhatsApp message (one tap from the admin panel). The customer downloads the PDFs from the portal link. */
const SIGN = () => `\n\n--------------\n*${site.artist}*\n_${site.tagline}_\nPhone: ${site.phone}\nWhatsApp: wa.me/${site.whatsapp}\nEmail: ${site.email}\nInstagram: ${site.instagramHandle}\nWeb: ${site.url.replace(/^https?:\/\//, "")}\nMSME: ${site.msme}`;

/** "• 20 Nov 2026, 5:30 pm · Cash · 10% · ₹2,000" for each payment received. */
export function paymentLines(o: Order): string {
  return (o.history || [])
    .filter((h) => h.kind === "verified" || h.kind === "cash" || h.kind === "earlier")
    .map((h) => `• ${h.at ? fmtDateTime(h.at) : "Earlier payment"} · ${h.kind === "cash" ? "Cash" : h.kind === "earlier" ? "Payment" : h.mode || "UPI"} · ${h.pct ?? (o.total > 0 ? Math.round((h.amount / o.total) * 1000) / 10 : 0)}% · ${rs(h.amount)}`)
    .join("\n");
}

export function whatsappMessage(o: Order, kind: DocKind | "reminder"): string {
  const link = `${site.url}/account/?ref=${encodeURIComponent(o.reference)}`;
  const name = (o.customerName || "").split(" ")[0] || "there";
  const { lines, discount } = orderLines(o);
  const itemsTxt = lines.map((l) => `• ${l.name}${l.qty > 1 ? ` × ${l.qty}` : ""} — ${rs(l.amount)}`).join("\n");
  const head = `🌟 *${site.artist}*\n\nHi ${name}, thank you for choosing us!${o.customerNote ? `\n\n${o.customerNote}` : ""}`;
  const disc = discount ? `${discount.label}: -${rs(discount.amount)}\n` : "";
  if (kind === "quotation") {
    return `${head}\n\n*Quotation ${docNumber("quotation", o.reference)}*\n${itemsTxt}\n\n${disc}*Total: ${rs(o.total)}*\nBooking advance (${o.milestones?.[0]?.pct ?? 10}%): ${rs(o.milestones?.[0]?.amount ?? 0)}\n\nSee your package, payment schedule and download the quotation PDF:\n${link}${SIGN()}`;
  }
  if (kind === "invoice") {
    const pays = paymentLines(o);
    return `${head}\n\n*Invoice ${docNumber("invoice", o.reference)}*\n${itemsTxt}\n\n${disc}*Total: ${rs(o.total)}*\n${pays ? `\n*Payments received*\n${pays}\n\n` : ""}Paid: ${rs(o.paid)}\nBalance: ${rs(o.balance)}\n\nDownload the invoice PDF${o.balance > 0 ? " and pay by UPI" : ""}:\n${link}${SIGN()}`;
  }
  const next = (o.milestones || []).find((m) => m.status === "due");
  const pays = paymentLines(o);
  return `${head}\n\nA friendly reminder for booking ${o.reference}: ${next ? `${next.label} of ${rs(Math.max(0, next.amount - next.paid))} is due.` : `balance ${rs(o.balance)} is due.`}${pays ? `\n\n*Payments received so far*\n${pays}` : ""}\n\nPay by UPI and share the proof here:\n${link}${SIGN()}`;
}

/** Where a delivery (the photos folder, an album review link, a reel…) stands against what the customer has paid. */
export function deliveryState(o: Order, level: number) {
  const ms = o.milestones || [];
  const lv = Math.min(4, Math.max(0, Number.isFinite(Math.round(level)) ? Math.round(level) : 2));
  const needAmount = ms.slice(0, lv).reduce((n, m) => n + m.amount, 0);
  const needPct = o.total > 0 ? Math.round((needAmount / o.total) * 1000) / 10 : 0;
  const unlocked = o.paid >= needAmount - 1e-9;
  return { unlocked, needAmount, needPct, short: Math.max(0, Math.round((needAmount - o.paid) * 100) / 100) };
}

/** WhatsApp text for one delivery: the link itself when the customer has paid enough, otherwise what is still needed to unlock it. */
export function deliveryMessage(o: Order, item: { label: string; url: string; level: number; kind?: "photos" | "link" }): string {
  const name = (o.customerName || "").split(" ")[0] || "there";
  const link = `${site.url}/account/?ref=${encodeURIComponent(o.reference)}`;
  const st = deliveryState(o, item.level);
  if (st.unlocked) {
    const tap = item.kind === "photos" ? "*Open your photo gallery*" : `*${item.label}* under "Your links"`;
    return `🌟 *${site.artist}*\n\nHi ${name}, your *${item.label}* for booking ${o.reference} is ready! 🎉\n\n*How to open it*\n1️⃣ Tap this link to open your portal:\n${link}\n2️⃣ Sign in with your booking reference *${o.reference}* (or the mobile number you booked with).\n3️⃣ On your status page, tap ${tap}.\n${item.kind === "photos" ? "4️⃣ Browse your photos (tap a photo to zoom). 📸 *Photo selection is now available:* tap the ♥ on the photos you want in your album, open *Album selection*, then tap *Send to studio*. You can also download any photo in original or social size, and share the gallery with family and friends using *Share*.\n" : ""}\nNeed help? Just reply here and we will guide you.\n\nThank you for choosing us!${SIGN()}`;
  }
  return `🌟 *${site.artist}*\n\nHi ${name}, your *${item.label}* for booking ${o.reference} is almost ready.\n\nIt opens in your portal once ${st.needPct}% of the package (${rs(st.needAmount)}) is paid. Received so far: ${rs(o.paid)} — ${rs(st.short)} more to go.\n\nPay by UPI and share the proof here:\n${link}\n\nWe will send the ${item.label} as soon as the payment is verified.${SIGN()}`;
}

/** Short WhatsApp message with one tap-through link that opens the customer's photo gallery to choose album photos. */
export function selectionMessage(o: Order): string {
  const name = (o.customerName || "").split(" ")[0] || "there";
  const link = `${site.url}/account/?ref=${encodeURIComponent(o.reference)}&gallery=1`;
  return `📸 *${site.artist}*\n\nHi ${name}, your photos are ready for *photo selection*! 🎉\n\n1️⃣ Tap this link to open your photo gallery:\n${link}\n2️⃣ Sign in with your booking reference *${o.reference}* (or the mobile number you booked with).\n3️⃣ Tap the ♥ on the photos you want in your album, open *Album selection* and tap *Send to studio*.\n\nNeed help? Just reply here and we will guide you.${SIGN()}`;
}

/** The customer's booking summary, written to the customer and sent to their own number. */
export function customerDetailsMessage(o: { reference: string; customerName: string; phone?: string; email?: string; eventType?: string; eventDate?: string; packageName?: string; packageDetails?: string[]; total: number; paid: number; balance: number; stage?: string }, withGallery = false): string {
  const name = (o.customerName || "").split(" ")[0] || "there";
  const line = (k: string, v?: string) => (v && v.trim() ? `${k}: ${v.trim()}\n` : "");
  const inc = (o.packageDetails || []).length ? `\nIncludes:\n${(o.packageDetails || []).map((l) => `- ${l}`).join("\n")}\n` : "";
  return `*${site.artist}*\n\nHi ${name}, here are your booking details.\n\n` +
    line("Booking reference", o.reference) + line("Event", [o.eventType, o.eventDate].filter(Boolean).join(" - ")) +
    line("Package", o.packageName) + inc +
    `\nTotal: ${rs(o.total)}\nPaid: ${rs(o.paid)}\nBalance: ${rs(o.balance)}\n` + line("Current stage", o.stage) +
    `\nTrack your booking and pay here:\n${site.url}/account/?ref=${encodeURIComponent(o.reference)}\n` +
    (withGallery ? `\nYour photo gallery (view, select album photos and download):\n${site.url}/account/?ref=${encodeURIComponent(o.reference)}&gallery=1\n` : "") +
    `(Sign in with your booking reference or the mobile number you booked with.)` + SIGN();
}

/** wa.me link to the customer's own number (10-digit Indian mobile). */
export function whatsappLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(plainWhatsApp(text))}`;
}

/** WhatsApp for Windows turns emoji sent through wa.me links into "�", so messages are sent as plain text. */
export function plainWhatsApp(text: string): string {
  return text
    .replace(/(\d)\uFE0F?\u20E3/g, "$1.")
    .replace(/[\u2665\u2764]\uFE0F?/g, "heart")
    .replace(/[\u2500-\u257F]+/g, "--------------")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/^[ \t]+/, "")
    .replace(/[ \t]{2,}/g, " ");
}
