"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, ExternalLink, Loader2, Lock } from "lucide-react";
import { EASE, SplitText } from "../AnimationWrapper";
import { site, waLink } from "@/data/catalog";
import { ApiError, PORTAL, albumReview, isAlbumLink, isPhotoLink, fetchStatus, fmtDateTime, inr, lookupOrder, submitProof, upiLink, type Order } from "@/lib/account/api";
import UpiQr from "./UpiQr";
import Gallery from "./Gallery";
import { buildOrderPdf, docFileName, downloadBlob, type DocKind } from "@/lib/account/documents";
import { makeQrPng, qrFileName } from "@/lib/account/qrImage";
import { prepareImage } from "@/lib/account/image";
import { deriveProgress } from "@/lib/account/progress";
import { useLang } from "@/lib/i18n";

const TOKEN_KEY = "bcp-portal-token";
const REF_KEY = "bcp-portal-ref";
const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k: string) => { try { sessionStorage.removeItem(k); } catch { /* private mode */ } },
};

const STATUS_LABEL: Record<Order["status"], string> = {
  NOT_SUBMITTED: "Payment due",
  PENDING: "Payment under review",
  NEEDS_CORRECTION: "Payment needs correction",
  PARTIALLY_PAID: "Part payment received",
  APPROVED: "Fully paid",
};

export default function AccountPortal() {
  const { t: tr } = useLang();
  const [view, setView] = useState<"loading" | "login" | "order" | "error">("loading");
  const [order, setOrder] = useState<Order | null>(null);
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async (t: string) => {
    try {
      const d = await fetchStatus(t);
      setOrder(d.order);
      setView("order");
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "session_expired" || err.code === "not_found") {
        store.del(TOKEN_KEY);
        setToken("");
        setNotice("For your privacy, please sign in again.");
        setView("login");
      } else {
        setError(err.message);
        setView("error");
      }
    }
  }, []);

  useEffect(() => {
    const t = store.get(TOKEN_KEY);
    if (t) {
      setToken(t);
      refresh(t);
    } else setView("login");
  }, [refresh]);

  // Keep the page current while a payment is being verified.
  useEffect(() => {
    if (view !== "order" || order?.status !== "PENDING" || !token) return;
    const id = setInterval(() => !document.hidden && refresh(token), 30000);
    return () => clearInterval(id);
  }, [view, order?.status, token, refresh]);

  const logout = () => {
    store.del(TOKEN_KEY);
    setToken("");
    setOrder(null);
    setNotice("You have been signed out.");
    setView("login");
  };

  return (
    <div className="px-[var(--gutter)] pb-24 pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[1100px]">
        <p className="eyebrow">{tr("Your orders")}</p>
        <h1 className="display-l mt-3 font-display">
          <SplitText text={view === "order" && order ? `${tr("Hello,")} ${order.customerName.split(" ")[0] || tr("there")}` : tr("Customer login")} />
        </h1>

        <AnimatePresence mode="wait">
          <motion.div key={view} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} className="mt-10">
            {view === "loading" && (
              <div role="status" className="flex items-center gap-3 text-mute" data-testid="acct-loading">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr("Loading your order…")}
              </div>
            )}
            {view === "login" && (
              <Login
                notice={notice}
                onSuccess={(t, o) => {
                  store.set(TOKEN_KEY, t);
                  store.set(REF_KEY, o.reference);
                  setToken(t);
                  setOrder(o);
                  setNotice("");
                  setView("order");
                }}
              />
            )}
            {view === "error" && (
              <div className="max-w-[520px]" role="alert">
                <p className="text-[15px]">{tr(error)}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button type="button" className="btn-primary" onClick={() => { setView("loading"); refresh(token); }}>{tr("Try again")}</button>
                  <button type="button" className="btn-ghost" onClick={logout}>{tr("Sign in again")}</button>
                </div>
              </div>
            )}
            {view === "order" && order && <OrderView order={order} token={token} onRefresh={() => refresh(token)} onLogout={logout} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────────── login ───────────────────────────── */

function Login({ notice, onSuccess }: { notice: string; onSuccess: (token: string, order: Order) => void }) {
  const { t: tr } = useLang();
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ ref?: string; phone?: string }>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("ref");
    setRef(q?.trim() || "");
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const digits = phone.replace(/\D/g, "");
    const next: typeof errors = {};
    if (!ref.trim() && !digits) next.ref = tr("Enter your booking reference or mobile number.");
    else if (digits && digits.length < 10) next.phone = tr("Enter the 10-digit mobile number you booked with.");
    setErrors(next);
    if (next.ref || next.phone) return;
    setBusy(true);
    try {
      const d = await lookupOrder(ref.trim(), digits);
      onSuccess(d.token, d.order);
    } catch (err) {
      setFormError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="max-w-[520px]" data-testid="acct-login">
      <p className="lead text-mute">{tr("Sign in with your booking reference or the mobile number you booked with — either one is enough — to see your order progress, status and payment.")}</p>
      {notice && <p className="mt-6 text-[14px] text-mute" role="status">{tr(notice)}</p>}
      <div className="mt-8 space-y-6">
        <div>
          <label htmlFor="acct-ref" className="label">{tr("Booking reference")}</label>
          <input id="acct-ref" name="reference" className="field-box mt-2" placeholder="BCP-2026-0148" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={ref} onChange={(e) => setRef(e.target.value)} aria-invalid={!!errors.ref} aria-describedby={errors.ref ? "acct-ref-err" : undefined} />
          {errors.ref && <p id="acct-ref-err" className="mt-2 text-[13px] text-flame-strong">{errors.ref}</p>}
        </div>
        <p className="text-center text-[12px] uppercase tracking-label text-mute" aria-hidden>{tr("or")}</p>
        <div>
          <label htmlFor="acct-phone" className="label">{tr("Mobile number")}</label>
          <input id="acct-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" className="field-box mt-2" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "acct-phone-err" : undefined} />
          {errors.phone && <p id="acct-phone-err" className="mt-2 text-[13px] text-flame-strong">{errors.phone}</p>}
        </div>
      </div>
      {formError && <p role="alert" className="mt-6 text-[14px] text-flame-strong" data-testid="acct-form-error">{tr(formError)}</p>}
      <button type="submit" disabled={busy} className="btn-primary mt-8 w-full sm:w-auto" data-testid="acct-submit">
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr("Checking…")}</> : tr("View my order")}
      </button>
      <p className="mt-6 flex items-center gap-2 text-[13px] text-mute"><Lock className="h-3.5 w-3.5" aria-hidden /> {tr("Your details are only used to find your order.")}</p>
      <p className="mt-3 text-[13px] text-mute">
        {tr("Don't have a reference yet?")} <a className="link-underline text-ink" href={waLink("Hi, I'd like to check my booking.")} target="_blank" rel="noreferrer">{tr("WhatsApp us")}</a>.
      </p>
    </form>
  );
}

/* ───────────────────────────── order ───────────────────────────── */

function OrderView({ order, token, onRefresh, onLogout }: { order: Order; token: string; onRefresh: () => void; onLogout: () => void }) {
  const { t: tr } = useLang();
  const steps = deriveProgress(order);
  const due = order.balance > 0 && order.status !== "PENDING";
  const [checking, setChecking] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState<"" | "open" | "share">("");
  useEffect(() => {
    // the WhatsApp "photo selection" link (?gallery=1) opens the gallery straight after sign-in
    if (new URLSearchParams(window.location.search).get("gallery") && order.hasGallery && order.photosUnlocked !== false) setGalleryOpen("open");
  }, [order.hasGallery, order.photosUnlocked]);
  const otherLinks = (order.links || []).filter((l) => !l.inSite && !isAlbumLink(l.label) && !isPhotoLink(l));

  return (
    <div data-testid="acct-order">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6">
        <p className="text-[13px] uppercase tracking-label text-mute">
          {tr("Reference")} <strong className="ml-1 font-normal text-ink" data-testid="acct-ref">{order.reference}</strong>
        </p>
        <button type="button" className="link-line" onClick={onLogout} data-testid="acct-logout">{tr("Sign out")}</button>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          {/* status */}
          <section aria-labelledby="acct-status" className="rounded-[4px] border border-line p-6 sm:p-8">
            <p className="label">{tr("Status")}</p>
            <h2 id="acct-status" className="mt-2 font-display text-[1.75rem] leading-tight" data-testid="acct-status">{tr(STATUS_LABEL[order.status])}</h2>
            <StatusText order={order} />
            {order.status === "PENDING" && (
              <button
                type="button"
                className="btn-ghost mt-6"
                disabled={checking}
                onClick={async () => { setChecking(true); await onRefresh(); setChecking(false); }}
              >
                {checking ? tr("Checking…") : tr("Check status now")}
              </button>
            )}
            {order.hasGallery && order.photosUnlocked !== false && (
              <div className="mt-6">
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="btn-primary" onClick={() => setGalleryOpen("open")} data-testid="acct-gallery">{tr("Open your photo gallery")}</button>
                  <button type="button" className="btn-ghost" onClick={() => setGalleryOpen("share")} data-testid="acct-gallery-share">{tr("Share with friends & family")}</button>
                </div>
                <p className="mt-2 text-[13px] text-mute">{tr("View, choose your album photos and download your photos right here.")}{order.selectionSentAt ? ` ${tr("Your album selection was sent to the studio.")}` : ""}</p>
              </div>
            )}
            {!order.hasGallery && order.driveUrl && order.photosUnlocked !== false && (
              <a className="btn-primary mt-6" href={order.driveUrl} target="_blank" rel="noopener noreferrer" data-testid="acct-photos">
                {tr("View & download photos")} <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            )}
            {galleryOpen && <Gallery token={token} title={order.customerName} eventType={order.eventType} albumLinks={(order.links || []).filter((l) => isAlbumLink(l.label) && !l.inSite)} startDialog={galleryOpen === "share" ? "share" : ""} onClose={() => setGalleryOpen("")} />}
            {otherLinks.length > 0 && (
              <div className="mt-6" data-testid="acct-links">
                <p className="eyebrow">{tr("Your links")}</p>
                <ul className="mt-3 flex flex-wrap gap-3">
                  {otherLinks.map((l, i) => (
                    <li key={i}>{l.locked || !l.url ? <span className="btn-ghost !min-h-[44px] !px-4 opacity-60" data-testid="acct-link-locked">{l.label} · {tr("Unlocks after")} {l.unlockText}</span> : <a className="btn-ghost !min-h-[44px] !px-4" href={l.url} target="_blank" rel="noopener noreferrer">{l.label} <ExternalLink className="ml-1 inline h-4 w-4" aria-hidden /></a>}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {order.stage === "Customer review" && <AlbumReview order={order} token={token} onDone={onRefresh} />}

          {/* progress */}
          <section aria-labelledby="acct-progress" className="mt-10">
            <h2 id="acct-progress" className="eyebrow">{tr("My project")}</h2>
            <ol className="mt-6" data-testid="acct-steps">
              {steps.map((s, i) => (
                <li key={s.key} data-state={s.state} className="relative flex gap-5 pb-8 last:pb-0">
                  {i < steps.length - 1 && <span aria-hidden className={`absolute left-[13px] top-8 h-[calc(100%-2rem)] w-px ${s.state === "done" ? "bg-ink" : "bg-line"}`} />}
                  <span
                    aria-hidden
                    className={`relative z-[1] flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full border ${
                      s.state === "done" ? "border-ink bg-ink text-paper" : s.state === "current" ? "border-flame bg-paper" : "border-line bg-paper"
                    }`}
                  >
                    {s.state === "done" ? <Check className="h-3.5 w-3.5" /> : s.state === "current" ? <span className="diamond diamond-pulse" /> : null}
                  </span>
                  <div>
                    <p className={`font-display text-[1.25rem] leading-tight ${s.state === "upcoming" ? "text-mute" : ""}`}>
                      {tr(s.title)}
                      <span className="sr-only"> — {tr(s.state === "done" ? "completed" : s.state === "current" ? "in progress" : "upcoming")}</span>
                    </p>
                    <p className="mt-1 text-[14px] text-mute">{tr(s.note)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-10">
          {order.customerNote && (
            <section aria-labelledby="acct-note" className="rounded-[4px] bg-bone p-5" data-testid="acct-note">
              <h2 id="acct-note" className="eyebrow">{tr("Message from the studio")}</h2>
              <p className="mt-2 whitespace-pre-line text-[15px]">{order.customerNote}</p>
            </section>
          )}

          {order.checklist && order.checklist.length > 0 && (() => {
            const done = order.checklist.filter((c) => c.d).length;
            const pct = Math.round((done / order.checklist.length) * 100);
            return (
              <section aria-labelledby="acct-checklist" data-testid="acct-checklist">
                <h2 id="acct-checklist" className="eyebrow">{tr("Delivery checklist")}</h2>
                <p className="mt-3 text-[15px]" data-testid="acct-checklist-progress">{done} {tr("of")} {order.checklist.length} {tr("done")}</p>
                <div className="mt-2 h-1.5 w-full bg-bone" aria-hidden><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
                <ul className="mt-4 divide-y divide-line border-y border-line text-[15px]">
                  {order.checklist.map((c, i) => (
                    <li key={i} className="flex items-start gap-3 py-3" data-testid="acct-check-item" data-done={c.d ? "1" : "0"}>
                      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${c.d ? "border-ink bg-ink text-paper" : "border-line"}`} aria-hidden>{c.d && <Check className="h-3 w-3" />}</span>
                      <span className={c.d ? "" : "text-mute"}>{c.t}{c.d && c.at ? <span className="block text-[12px] text-mute">{tr("Done")} {fmtDateTime(c.at)}</span> : null}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })()}

          {(order.packageName || (order.packageDetails && order.packageDetails.length > 0) || (order.discount && order.discount.amount > 0)) && (
            <section aria-labelledby="acct-package" data-testid="acct-package">
              <h2 id="acct-package" className="eyebrow">{tr("Your package")}</h2>
              {order.packageName && <p className="mt-3 font-display text-[1.5rem] leading-tight" data-testid="acct-package-name">{order.packageName}</p>}
              {order.discount && order.discount.amount > 0 && (
                <p className="mt-3 inline-block rounded-full bg-bone px-3 py-1.5 text-[13px]" data-testid="acct-saving">
                  {tr(order.discount.label || "Discount")}{order.discount.type === "percent" ? ` · ${order.discount.value}% ${tr("off")}` : ""} — {tr("you save")} {inr(order.discount.amount)}
                </p>
              )}
              {order.packageDetails && order.packageDetails.length > 0 && (
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-mute">
                  {order.packageDetails.map((d) => <li key={d}>{d}</li>)}
                </ul>
              )}
            </section>
          )}

          {order.items && order.items.length > 0 && (
            <section aria-labelledby="acct-items" data-testid="acct-items">
              <h2 id="acct-items" className="eyebrow">{tr("Additional items")}</h2>
              <ul className="mt-4 divide-y divide-line border-y border-line text-[15px]">
                {order.items.map((it, i) => (
                  <li key={i} className="flex items-start justify-between gap-4 py-3" data-testid="acct-item">
                    <span>{it.name}<span className="block text-[13px] text-mute">{it.qty} × {inr(it.price)}</span></span>
                    <span className="shrink-0">{inr(it.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] text-mute">{tr("Additional items are added to your final payment.")}</p>
            </section>
          )}

          {/* summary */}
          <section aria-labelledby="acct-summary">
            <h2 id="acct-summary" className="eyebrow">{tr("Your booking")}</h2>
            <dl className="mt-4 divide-y divide-line border-y border-line text-[15px]">
              <Row k={tr("Event")} v={order.eventType} />
              <Row k={tr("Event date")} v={order.eventDate} />
              {order.extrasTotal || order.discount?.amount ? <Row k={tr("Package")} v={inr(order.packageTotal ?? order.total - (order.extrasTotal || 0))} /> : null}
              {order.discount && order.discount.amount > 0 ? <Row k={tr(order.discount.label || "Discount")} v={`− ${inr(order.discount.amount)}`} testId="acct-discount" /> : null}
              {order.extrasTotal ? <Row k={tr("Additional items")} v={inr(order.extrasTotal)} /> : null}
              <Row k={tr("Total")} v={inr(order.total)} />
              <Row k={tr("Paid")} v={inr(order.paid)} />
              <Row k={tr("Balance")} v={inr(order.balance)} strong testId="acct-balance" />
            </dl>
            {order.milestones && order.milestones.length > 0 && (
              <div className="mt-8" data-testid="acct-milestones">
                <h3 className="eyebrow">{tr("Payment plan")}</h3>
                <ul className="mt-3 divide-y divide-line border-y border-line text-[14px]">
                  {order.milestones.map((m) => (
                    <li key={m.key} data-status={m.status} className="flex items-start justify-between gap-4 py-3">
                      <span>
                        <span className="block text-ink">{m.pct}% · {tr(m.label)}</span>
                        {m.delivers && <span className="block text-mute" data-testid="acct-delivers">{tr("You receive:")} {tr(m.delivers)}</span>}
                        <span className="block text-mute">{tr(m.due)}{m.key === "album" && order.extrasTotal ? ` · ${tr("includes additional items")}` : ""}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-ink">{inr(m.amount)}</span>
                        <span className={`block text-[12px] uppercase tracking-label ${m.status === "due" ? "text-flame" : "text-mute"}`}>
                          {tr(m.status === "paid" ? "Paid" : m.status === "proof_pending" ? "Proof pending" : m.status === "due" ? "Due now" : "Upcoming")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {order.lockDelivery && !order.photosUnlocked && (
                  <p className="mt-3 flex items-start gap-2 text-[13px] text-mute"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {tr((order.milestones?.[1]?.pct ?? 50) === 50 ? "Your photo gallery unlocks once the 50% Photo delivery payment is verified." : "Your photo gallery unlocks once the Photo delivery payment is verified.")}</p>
                )}
              </div>
            )}
            {order.history.length > 0 && (
              <ul className="mt-5 space-y-2 text-[14px] text-mute" aria-label={tr("Payments on this order")}>
                {order.history.map((h, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <span data-testid={h.kind === "cash" ? "acct-cash" : undefined}>{tr(h.kind === "earlier" ? "Paid before online payments" : h.kind === "pending" ? "Under review" : h.kind === "correction" ? "Needs correction" : h.kind === "cash" ? "Cash received" : "Verified")}{h.at ? ` · ${fmtDateTime(h.at)}` : ""}{h.mode ? ` · ${h.mode}` : ""}{h.pct != null && h.kind !== "pending" ? ` · ${h.pct}%` : ""}{h.utr ? ` · UTR …${h.utr}` : ""}{h.kind === "cash" && h.note ? ` · ${h.note}` : ""}</span>
                    <span className="text-ink">{inr(h.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Documents order={order} />

          {due && <PayCard order={order} token={token} onDone={onRefresh} />}
        </div>
      </div>
    </div>
  );
}

function Documents({ order }: { order: Order }) {
  const { t: tr } = useLang();
  const [busy, setBusy] = useState<DocKind | "">("");
  const [err, setErr] = useState("");
  const get = async (kind: DocKind) => {
    setBusy(kind);
    setErr("");
    try { downloadBlob(await buildOrderPdf(order, kind), docFileName(kind, order.reference)); } catch { setErr("We couldn't prepare the PDF. Please try again."); } finally { setBusy(""); }
  };
  return (
    <section aria-labelledby="acct-docs" data-testid="acct-docs">
      <h2 id="acct-docs" className="eyebrow">{tr("Quotation & invoice")}</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn-ghost !min-h-[44px] !px-5" disabled={!!busy} onClick={() => get("quotation")} data-testid="acct-quotation">{busy === "quotation" ? tr("Preparing…") : tr("Download quotation")}</button>
        <button type="button" className="btn-ghost !min-h-[44px] !px-5" disabled={!!busy} onClick={() => get("invoice")} data-testid="acct-invoice">{busy === "invoice" ? tr("Preparing…") : tr("Download invoice")}</button>
      </div>
      {err && <p role="alert" className="mt-3 text-[14px] text-flame-strong">{tr(err)}</p>}
    </section>
  );
}

function AlbumReview({ order, token, onDone }: { order: Order; token: string; onDone: () => void }) {
  const { t: tr } = useLang();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async (decision: "approve" | "comment") => {
    setBusy(true); setErr("");
    try { await albumReview(token, decision, comment); setComment(""); await onDone(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : tr("Could not send. Please try again.")); }
    setBusy(false);
  };
  return (
    <section aria-labelledby="acct-album" className="mt-10 rounded-[4px] border border-line p-6 sm:p-8" data-testid="acct-album">
      <p className="label">{tr("Album review")}</p>
      <h2 id="acct-album" className="mt-2 font-display text-[1.5rem] leading-tight">{tr(order.albumApproved ? "You approved your album" : "Your album is ready for review")}</h2>
      {order.albumApproved ? (
        <p className="mt-3 text-[15px] text-mute">{tr("Thank you. We will move on to final delivery once everything is complete.")}</p>
      ) : (
        <>
          <p className="mt-3 text-[15px] text-mute">{tr("Approve it as it is, or tell us what to change.")}</p>
          {order.albumComment && <p className="mt-3 border-l border-flame pl-4 text-[14px]">{tr("Your last note:")} {order.albumComment}</p>}
          <label htmlFor="album-comment" className="label mt-5 block">{tr("Comments (optional for approval)")}</label>
          <textarea id="album-comment" className="field-box mt-2 min-h-[96px]" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} data-testid="acct-album-comment" />
          {err && <p role="alert" className="mt-3 text-[14px] text-flame" data-testid="acct-album-error">{err}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => send("approve")} data-testid="acct-album-approve">{tr("Approve album")}</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => send("comment")} data-testid="acct-album-send">{tr("Send changes")}</button>
          </div>
        </>
      )}
    </section>
  );
}

function StatusText({ order }: { order: Order }) {
  const { t: tr } = useLang();
  const fill = (en: string, v: Record<string, string>) => Object.entries(v).reduce((a, [k, x]) => a.replace(`{${k}}`, x), tr(en));
  const txt: Record<Order["status"], string> = {
    NOT_SUBMITTED: order.balance > 0 ? fill("Your balance of {amt} is due. Pay with the QR code and tell us on WhatsApp so we can verify it.", { amt: inr(order.balance) }) : tr("Nothing is due. Your photo link will appear here when it is ready."),
    PENDING: tr("We are checking the payment you submitted. This page updates by itself."),
    NEEDS_CORRECTION: tr("Please check your payment details and send your proof again."),
    PARTIALLY_PAID: (order.driveUrl || order.hasGallery) ? fill("We have verified {paid} of {total}. Your photos are unlocked.", { paid: inr(order.paid), total: inr(order.total) }) : fill("We have verified {paid} of {total}. Your photos unlock once the Photo delivery payment is verified.", { paid: inr(order.paid), total: inr(order.total) }),
    APPROVED: (order.driveUrl || order.hasGallery) ? tr(order.hasGallery ? "Thank you! Open your photo gallery to view, select and download all your photos." : "Thank you! Open the folder to view and download all your photos.") : tr("Thank you! Your photo link is being prepared and will appear here shortly."),
  };
  return (
    <>
      <p className="mt-3 text-[15px] text-mute">{txt[order.status]}</p>
      {order.reviewNote && (order.status === "NEEDS_CORRECTION" || order.status === "PARTIALLY_PAID") && (
        <blockquote className="mt-4 border-l border-flame pl-4 text-[14px]">
          <span className="label block">{tr("Note from the studio")}</span>
          {order.reviewNote}
        </blockquote>
      )}
    </>
  );
}

function Row({ k, v, strong, testId }: { k: string; v: string; strong?: boolean; testId?: string }) {
  return (
    <div className="flex justify-between gap-6 py-3">
      <dt className="text-mute">{k}</dt>
      <dd className={strong ? "text-[1.15rem] font-semibold" : ""} data-testid={testId}>{v || "—"}</dd>
    </div>
  );
}

/* ───────────────────────────── payment QR ───────────────────────────── */

function PayCard({ order, token, onDone }: { order: Order; token: string; onDone: () => void }) {
  const { t: tr } = useLang();
  const fill = (en: string, v: Record<string, string>) => Object.entries(v).reduce((a, [k, x]) => a.replace(`{${k}}`, x), tr(en));
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PORTAL.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked */ }
  };
  const [qrBusy, setQrBusy] = useState<"" | "save" | "share">("");
  const [qrMsg, setQrMsg] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"); }, []);
  const qrFile = async (amt: number) => {
    const blob = await makeQrPng({ link: upiLink(order, amt), amountText: inr(amt), payee: PORTAL.payee, upiId: PORTAL.upiId, reference: order.reference });
    return new File([blob], qrFileName(order.reference, amt), { type: "image/png" });
  };
  const saveQr = async (amt: number) => {
    setQrBusy("save"); setQrMsg("");
    try { const f = await qrFile(amt); downloadBlob(f, f.name); setQrMsg("QR saved to your photos or downloads."); }
    catch { setQrMsg("Could not make the QR image. Please screenshot the QR above."); }
    setQrBusy("");
  };
  const shareQr = async (amt: number) => {
    setQrBusy("share"); setQrMsg("");
    try {
      const f = await qrFile(amt);
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: PORTAL.payee, text: `${PORTAL.payee} — ${inr(amt)}` });
      else { downloadBlob(f, f.name); setQrMsg("Sharing is not available here, so the QR was saved instead."); }
    } catch (e) { if ((e as Error)?.name !== "AbortError") setQrMsg("Could not share the QR. Try Save QR instead."); }
    setQrBusy("");
  };

  // What the customer is paying now: the next milestone, the full balance, or a custom amount.
  const due = order.milestones?.find((m) => m.status === "due");
  const nextAmt = due ? Math.min(order.balance, Math.round((due.amount - due.paid) * 100) / 100) : 0;
  const hasNext = !!due && nextAmt > 0 && nextAmt < order.balance;
  const [mode, setMode] = useState<"next" | "full" | "custom">(hasNext ? "next" : "full");
  const [custom, setCustom] = useState("");
  const customN = Number(custom.replace(/[,\s₹]/g, ""));
  const customOk = custom.trim() !== "" && isFinite(customN) && customN > 0 && customN <= order.balance + 1e-9 && Math.abs(Math.round(customN * 100) / 100 - customN) < 1e-9;
  const customError = mode === "custom" && custom.trim() !== "" && !customOk
    ? customN > order.balance ? fill("The amount cannot be more than the balance of {amt}.", { amt: inr(order.balance) }) : tr("Enter a valid amount, e.g. 2000.")
    : "";
  const amount: number | null = mode === "next" ? nextAmt : mode === "full" ? order.balance : customOk ? customN : null;
  const paidMsg = `Hi ${site.artist}, I've paid ${inr(amount ?? order.balance)} for booking ${order.reference}. Sharing the payment screenshot here.`;

  return (
    <section aria-labelledby="acct-pay" className="rounded-[4px] border border-line p-6 sm:p-8" data-testid="acct-pay">
      <p className="label">{tr("Payment")}</p>
      <h2 id="acct-pay" className="mt-2 font-display text-[1.75rem] leading-tight" data-testid="acct-pay-amount">{amount !== null ? fill("Pay {amt}", { amt: inr(amount) }) : tr("Choose an amount")}</h2>

      <fieldset className="mt-5">
        <legend className="sr-only">{tr("What are you paying now?")}</legend>
        <div className="flex flex-col gap-2 text-[14px]">
          {hasNext && due && (
            <label className="flex items-center gap-3"><input type="radio" name="pay-mode" checked={mode === "next"} onChange={() => setMode("next")} data-testid="acct-mode-next" /> {tr(due.label)} ({inr(nextAmt)})</label>
          )}
          <label className="flex items-center gap-3"><input type="radio" name="pay-mode" checked={mode === "full"} onChange={() => setMode("full")} data-testid="acct-mode-full" /> {fill("Full balance ({amt})", { amt: inr(order.balance) })}</label>
          <label className="flex items-center gap-3"><input type="radio" name="pay-mode" checked={mode === "custom"} onChange={() => setMode("custom")} data-testid="acct-mode-custom" /> {tr("A custom amount")}</label>
        </div>
      </fieldset>
      {mode === "custom" && (
        <div className="mt-4">
          <label htmlFor="pf-amount" className="label">{tr("Amount paid (₹)")}</label>
          <input id="pf-amount" className="field-box mt-2" inputMode="decimal" autoComplete="off" placeholder={tr("e.g. 2000")} value={custom} onChange={(e) => setCustom(e.target.value)} aria-invalid={!!customError} />
          {customError && <p className="mt-2 text-[13px] text-flame-strong">{customError}</p>}
        </div>
      )}

      <div className="mx-auto mt-6 w-full max-w-[260px] rounded-[4px] border border-line bg-white p-3">
        {amount !== null ? (
          <UpiQr link={upiLink(order, amount)} label={fill("UPI QR code for {amt} to {payee}", { amt: inr(amount), payee: PORTAL.payee })} />
        ) : (
          <div className="flex aspect-square items-center justify-center p-4 text-center text-[13px] text-mute">{tr("Enter an amount to see your QR code.")}</div>
        )}
      </div>
      <p className="mt-4 text-center text-[13px] text-mute">
        {amount !== null ? <>{tr("Scan with any UPI app —")} <strong className="font-normal text-ink">{inr(amount)}</strong> {tr("is filled in for you.")}</> : tr("The QR code appears once you enter an amount.")}
      </p>
      {amount !== null && (
        <div className="mt-5 lg:hidden" data-testid="acct-upi-apps">
          <div className={`grid gap-2 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
            <button type="button" disabled={qrBusy !== ""} onClick={() => saveQr(amount)} className="btn-primary justify-center !px-2 text-[13px]" data-testid="acct-qr-save">
              {qrBusy === "save" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} {tr("Save QR")} · {inr(amount)}
            </button>
            {canShare && (
              <button type="button" disabled={qrBusy !== ""} onClick={() => shareQr(amount)} className="btn-ghost !min-h-[44px] justify-center !px-2 text-[13px]" data-testid="acct-qr-share">
                {qrBusy === "share" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} {tr("Share QR")}
              </button>
            )}
          </div>
          {qrMsg && <p className="mt-3 text-center text-[13px] text-mute" role="status" data-testid="acct-qr-msg">{tr(qrMsg)}</p>}
          <p className="mt-4 text-center text-[13px] text-mute">{tr("After paying, come back to this page and")} <a className="link-line" href="#acct-proof-form" data-testid="acct-after-pay">{tr("add your payment proof")}</a>.</p>
        </div>
      )}
      <div className="mt-5 flex items-center justify-between gap-3 border-y border-line py-3 text-[15px]">
        <span className="min-w-0 break-all" data-testid="acct-upi">{PORTAL.upiId}</span>
        <button type="button" onClick={copy} className="link-line flex shrink-0 items-center gap-1.5" aria-label={tr("Copy UPI ID")}>
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />} {copied ? tr("Copied") : tr("Copy")}
        </button>
      </div>
      <ProofForm token={token} onDone={onDone} amount={amount} sendAmount={mode !== "full"} />
      <a className="link-line mt-5 inline-block" href={waLink(paidMsg)} target="_blank" rel="noreferrer" data-testid="acct-paid">{tr("Or send proof on WhatsApp")}</a>
      <p className="mt-4 text-[12px] text-mute">{tr("We verify every payment before updating your status.")}</p>
    </section>
  );
}

/* ───────────────────────────── payment proof upload ───────────────────────────── */

function ProofForm({ token, onDone, amount, sendAmount }: { token: string; onDone: () => void; amount: number | null; sendAmount: boolean }) {
  const { t: tr } = useLang();
  const [utr, setUtr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ amount?: string; utr?: string; file?: string }>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const next: typeof errors = {};
    if (amount === null) next.amount = tr("Choose or enter the amount you paid above.");
    const u = utr.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(u)) next.utr = tr("Enter only the last 5 digits of your UPI transaction ID / UTR.");
    if (!file) next.file = tr("Choose your payment screenshot.");
    setErrors(next);
    if (Object.keys(next).length || !file) return;
    setBusy(true);
    try {
      const image = await prepareImage(file);
      await submitProof({ token, utr: u, amount: sendAmount && amount !== null ? amount : undefined, image });
      onDone();
    } catch (err) {
      setFormError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate id="acct-proof-form" className="mt-8 scroll-mt-6 border-t border-line pt-6" data-testid="acct-proof-form">
      <p className="label">{tr("Already paid? Submit your proof")}</p>
      <p className="mt-3 text-[14px] text-mute">{tr("Amount:")} <strong className="font-normal text-ink" data-testid="acct-proof-amount">{amount !== null ? inr(amount) : "—"}</strong></p>
      {errors.amount && <p className="mt-2 text-[13px] text-flame-strong">{errors.amount}</p>}
      <div className="mt-4">
        <label htmlFor="pf-utr" className="label">{tr("UTR (last 5 digits)")}</label>
        <input id="pf-utr" className="field-box mt-2" autoComplete="off" maxLength={5} placeholder="12345" value={utr} onChange={(e) => setUtr(e.target.value)} aria-invalid={!!errors.utr} />
        {errors.utr && <p className="mt-2 text-[13px] text-flame-strong">{errors.utr}</p>}
      </div>
      <div className="mt-4">
        <label htmlFor="pf-file" className="label">{tr("Payment screenshot")}</label>
        <input id="pf-file" type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full text-[14px]" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-invalid={!!errors.file} />
        {errors.file && <p className="mt-2 text-[13px] text-flame-strong">{errors.file}</p>}
      </div>
      {formError && <p role="alert" className="mt-4 text-[14px] text-flame-strong" data-testid="acct-proof-error">{tr(formError)}</p>}
      <button type="submit" disabled={busy} className="btn-primary mt-6 w-full" data-testid="acct-proof-submit">
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr("Submitting…")}</> : tr("Submit payment proof")}
      </button>
    </form>
  );
}
