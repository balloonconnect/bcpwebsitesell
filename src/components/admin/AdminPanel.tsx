"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { SplitText } from "../AnimationWrapper";
import { catalogue, type PackageConcept } from "@/data/pricing";
import { DEFAULT_ITEM_PRICES, itemLabel, type ItemPrice } from "@/data/itemPrices";
import { PackagesTab, PricesTab } from "./CatalogAdmin";
import { ShootsTab, FinanceTab } from "./OpsAdmin";
import NotificationBell from "./NotificationBell";
import GlobalSearch from "./GlobalSearch";
import { checklistFromPackage, needsSync } from "@/lib/admin/checklist";
import { selectionDocx } from "@/lib/admin/selectionDoc";
import { fmtDateTime, inr } from "@/lib/account/api";
import { buildOrderPdf, deliveryMessage, deliveryState, customerDetailsMessage, docFileName, downloadBlob, selectionMessage, whatsappLink, whatsappMessage, type DocKind } from "@/lib/account/documents";
import { GOOGLE_CLIENT_ID, STATUS_TEXT, decide, deleteOrder, galleryPicks, markNotesSeen, saveChecklist, backupNow, getCatalog, getProof, listOrders, recordCash, saveDetails, saveOrder, setStage, type AdminOrder, type BackupStatus, type DetailsForm, type OrderForm } from "@/lib/admin/api";

const KEY = "bcp-admin-idtoken";
const store = {
  get: () => { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  set: (v: string) => { try { sessionStorage.setItem(KEY, v); } catch { /* private mode */ } },
  del: () => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } },
};

type G = { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void; disableAutoSelect: () => void } } };
declare global { interface Window { google?: G } }

const FILTERS = [
  { id: "all", label: "All" },
  { id: "PENDING", label: "Needs review" },
  { id: "NEEDS_CORRECTION", label: "Needs correction" },
  { id: "PARTIALLY_PAID", label: "Part paid" },
  { id: "NOT_SUBMITTED", label: "Unpaid" },
  { id: "APPROVED", label: "Paid" },
] as const;

const STANDARD_PLAN = ["10", "50", "30", "10"];
const pctText = (v: string | number) => `${Math.round(Number(v) * 100) / 100}%`;
/** Release levels for the photos / links, worded from the order's own payment split. */
const unlockOptions = (plan: string[]) => { const p = plan.length === 4 ? plan : STANDARD_PLAN; return [{ v: 0, t: "Link view without payment (all links visible)" }, { v: 1, t: `${pctText(p[0])} booking advance` }, { v: 2, t: `${pctText(p[0])} + ${pctText(p[1])}` }, { v: 3, t: `${pctText(p[0])} + ${pctText(p[1])} + ${pctText(p[2])}` }, { v: 4, t: `${pctText(p[0])} + ${pctText(p[1])} + ${pctText(p[2])} + ${pctText(p[3])} (full payment)` }]; };
const planSum = (plan: string[]) => Math.round(plan.reduce((n, x) => n + (Number(x) || 0), 0) * 100) / 100;
const EMPTY: OrderForm = { existing: false, reference: "", customerName: "", phone: "", email: "", eventType: "", eventDate: "", packageName: "", packageDetails: "", packageTotal: "", items: [], discount: { label: "", type: "percent", value: "" }, customerNote: "", links: [], deliveryPlan: { booking: "", photos: "", video: "", album: "" }, paid: "0", stage: "", driveUrl: "", driveUnlock: 2, payPlan: STANDARD_PLAN };

export default function AdminPanel() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [stages, setStages] = useState<string[]>([]);
  const [nextRef, setNextRef] = useState("");
  const [guestSheet, setGuestSheet] = useState("");
  const [backup, setBackup] = useState<BackupStatus | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [admin, setAdmin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const unreadTotal = orders.reduce((n, o) => n + (o.unreadNotes || 0), 0);
  const [notice, setNotice] = useState<{ text: string; url: string } | null>(null);
  const [form, setForm] = useState<OrderForm | null>(null);
  const [tab, setTab] = useState<"shoots" | "orders" | "finance" | "packages" | "prices">("shoots");
  const [pkgs, setPkgs] = useState<PackageConcept[]>(() => catalogue.packages.slice());
  const [prices, setPrices] = useState<ItemPrice[]>(DEFAULT_ITEM_PRICES);

  const signOut = useCallback(() => {
    store.del();
    setToken(null);
    setOrders([]);
    window.google?.accounts.id.disableAutoSelect();
  }, []);

  const load = useCallback(async (t: string) => {
    setLoading(true);
    setError("");
    try {
      const d = await listOrders(t);
      setOrders(d.orders);
      setStages(d.stages);
      setNextRef(d.nextRef || "");
      setGuestSheet(d.guestSheetUrl || "");
      setBackup(d.backup || null);
      setAdmin(d.admin);
      getCatalog(t).then((c) => { if (c.packages) setPkgs(c.packages); if (c.prices) setPrices(c.prices); }).catch(() => { /* bundled lists stay */ });
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === "unauthorized" || err.code === "forbidden") {
        store.del();
        setToken(null);
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = store.get();
    if (t) { setToken(t); load(t); }
    setReady(true);
  }, [load]);

  // Quietly re-check for new customer requests every minute while the page is open, so the bell stays current.
  useEffect(() => {
    if (!token) return;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try { const d = await listOrders(token); setOrders(d.orders); } catch { /* the next tick tries again */ }
    };
    const id = window.setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [token]);

  const onCredential = useCallback((idToken: string) => {
    store.set(idToken);
    setToken(idToken);
    load(idToken);
  }, [load]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return orders.filter((o) => (filter === "all" || o.status === filter) && (!s || [o.reference, o.customerName, o.phone, o.eventType].some((v) => (v || "").toLowerCase().includes(s))));
  }, [orders, filter, q]);
  const current = orders.find((o) => o.reference === sel) || null;
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, f.id === "all" ? orders.length : orders.filter((o) => o.status === f.id).length])), [orders]);

  const replaceOrder = (o: AdminOrder) => setOrders((list) => (list.some((x) => x.reference === o.reference) ? list.map((x) => (x.reference === o.reference ? o : x)) : [o, ...list]));

  return (
    <div className="px-[var(--gutter)] pb-24 pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[1200px]">
        <p className="eyebrow">Studio</p>
        <h1 className="display-l mt-3 font-display"><SplitText text="Orders" /></h1>

        {!ready ? null : !token ? (
          <SignIn onCredential={onCredential} error={error} />
        ) : (
          <div className="mt-10" data-testid="admin-root">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
              <p className="text-[13px] text-mute">Signed in as <span className="text-ink">{admin}</span></p>
              <div className="flex flex-wrap items-center gap-3">
                <NotificationBell orders={orders} onOpen={(ref) => { setTab("orders"); setFilter("all"); setQ(""); setForm(null); setSel(ref); window.setTimeout(() => document.querySelector("[data-testid=admin-detail]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80); }}
                  onMarkAllRead={async () => { const ids = orders.filter((o) => (o.unreadNotes || 0) > 0).map((o) => o.reference); await Promise.all(ids.map((r) => markNotesSeen(token, r))); setOrders((l) => l.map((o) => (ids.includes(o.reference) ? { ...o, unreadNotes: 0 } : o))); }} />
                <button type="button" className="btn-primary" onClick={() => { setForm({ ...EMPTY }); setSel(null); }} data-testid="admin-new"><Plus className="h-4 w-4" aria-hidden /> New order</button>
                {guestSheet && <a className="btn-ghost" href={guestSheet} target="_blank" rel="noreferrer" data-testid="admin-guest-sheet">Guest list (Google Sheet)</a>}
                <button type="button" className="btn-ghost" onClick={() => load(token)}>Refresh</button>
                <button type="button" className="link-line self-center" onClick={signOut}>Sign out</button>
              </div>
            </div>
            {error && <p role="alert" className="mt-4 text-[14px] text-flame-strong">{error}</p>}
            {backup && (
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-mute" data-testid="admin-backup">
                <span>
                  {backup.last?.ok
                    ? <>Daily Drive backup: last saved {new Date(backup.last.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</>
                    : backup.last ? <span className="text-flame-strong">Last backup failed: {backup.last.error}</span> : "Daily Drive backup: not run yet"}
                  {!backup.scheduled && " · not scheduled (run Turn on daily backup in the sheet menu)"}
                </span>
                {backup.last?.ok && (backup.last.rootUrl || backup.last.url) && <a className="link-line" href={backup.last.rootUrl || backup.last.url} target="_blank" rel="noreferrer">Open backups</a>}
                <button type="button" className="link-line" disabled={backingUp} data-testid="admin-backup-now"
                  onClick={async () => { if (!token) return; setBackingUp(true); try { setBackup(await backupNow(token)); } catch (e) { setError((e as Error).message); } finally { setBackingUp(false); } }}>
                  {backingUp ? "Backing up…" : "Back up now"}
                </button>
              </p>
            )}

            <GlobalSearch orders={orders} packageNames={pkgs.map((x) => x.name)}
              onOrder={(ref) => { setTab("orders"); setFilter("all"); setQ(""); setForm(null); setSel(ref); window.setTimeout(() => document.querySelector("[data-testid=admin-detail]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80); }}
              onTab={(t) => setTab(t)} />
            <div className="mt-6 flex gap-1 overflow-x-auto border-b border-line [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Admin sections">
              {([["shoots", "Shoots"], ["orders", "Orders"], ["finance", "Income & expenses"], ["packages", "Packages"], ["prices", "Item prices"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`admin-tab-${id}`}
                  className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-[12px] uppercase tracking-label transition-colors sm:px-4 sm:text-[13px] ${tab === id ? "border-ink text-ink" : "border-transparent text-mute hover:text-ink"}`}>{label}{id === "orders" && unreadTotal > 0 && <span className="ml-2 rounded-full bg-flame-strong px-2 py-0.5 text-[11px] text-white" data-testid="admin-unread-total">{unreadTotal}</span>}</button>
              ))}
            </div>
            {tab === "shoots" && <ShootsTab token={token} orders={orders} stages={stages} onOrder={replaceOrder} />}
            {tab === "finance" && <FinanceTab token={token} orders={orders} onOrder={replaceOrder} />}
            {tab === "packages" && <PackagesTab token={token} packages={pkgs} onSaved={setPkgs} />}
            {tab === "prices" && <PricesTab token={token} prices={prices} onSaved={setPrices} />}

            {tab === "orders" && <>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
                  className={`rounded-full border px-4 py-2 text-[12px] uppercase tracking-label transition-colors ${filter === f.id ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}>
                  {f.label} <span className="opacity-60">{counts[f.id]}</span>
                </button>
              ))}
              <input aria-label="Search orders" className="field-box !h-11 w-full max-w-[280px]" placeholder="Search name, phone, reference" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>

            <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_1.1fr]">
              <ul className="divide-y divide-line border-y border-line" data-testid="admin-list">
                {loading && <li className="flex items-center gap-3 py-6 text-mute"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</li>}
                {!loading && visible.length === 0 && <li className="py-6 text-mute">No orders here.</li>}
                {visible.map((o) => (
                  <li key={o.reference}>
                    <button type="button" onClick={() => { setSel(o.reference); setForm(null); }} aria-current={sel === o.reference} data-testid="admin-row"
                      className={`flex w-full items-center justify-between gap-4 px-2 py-4 text-left transition-colors hover:bg-ink/[0.03] ${sel === o.reference ? "bg-ink/[0.04]" : ""}`}>
                      <span className="min-w-0">
                        <span className="block truncate font-display text-[1.2rem]">{o.customerName}</span>
                        <span className="block text-[13px] text-mute">{o.reference} · {o.eventType}{o.eventDate ? ` · ${o.eventDate}` : ""}</span>
                      </span>
                      <span className="shrink-0 text-right text-[12px]">
                        {(o.unreadNotes || 0) > 0 && <span className="mb-1 block font-semibold uppercase tracking-label text-flame-strong" data-testid="admin-row-comment">New comment</span>}
                        <span className="block uppercase tracking-label">{STATUS_TEXT[o.status]}</span>
                        <span className="block text-mute">Balance {inr(o.balance)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              <div>
                {form ? (
                  <OrderEditor key={form.reference || "new"} token={token} stages={stages} nextRef={nextRef} initial={form} packages={pkgs} prices={prices} onCancel={() => setForm(null)}
                    onSaved={(o) => { replaceOrder(o); setForm(null); setSel(o.reference); setNextRef((n) => (n && o.reference === n ? n.replace(/(\d+)$/, (d) => String(Number(d) + 1).padStart(d.length, "0")) : n)); }} />
                ) : current ? (
                  <Detail key={current.reference} token={token} order={current} stages={stages} packages={pkgs} prices={prices} onChange={replaceOrder}
                    onDeleted={(ref, r) => { setOrders((l) => l.filter((x) => x.reference !== ref)); setSel(null); setNotice({ text: `Order ${ref} deleted. ${r.emailed ? `Backup emailed to ${r.backupTo.join(", ")} and saved in Drive.` : "Backup saved in Drive (the email could not be sent)."}`, url: r.driveUrl }); }}
                    onEdit={() => setForm({ existing: true, reference: current.reference, customerName: current.customerName, phone: current.phone, email: current.email, eventType: current.eventType, eventDate: current.eventDateRaw, packageName: current.packageName || "", packageDetails: (current.packageDetails || []).join("\n"), packageTotal: String(current.packageTotal ?? current.total), items: (current.items || []).map((i) => ({ name: i.name, qty: String(i.qty), price: String(i.price) })), discount: discountForm(current), customerNote: current.customerNote || "", links: (current.links || []).map((l) => ({ ...l })), deliveryPlan: planOf(current), paid: String(current.paid), stage: current.stage, driveUrl: current.driveUrl, driveUnlock: current.driveUnlock ?? 2, payPlan: (current.payPlan || [10, 50, 30, 10]).map(String) })} />
                ) : (
                  <div>
                    {notice && <p role="status" className="mb-4 text-[14px] text-ink" data-testid="admin-notice">{notice.text} {notice.url && <a className="underline underline-offset-2" href={notice.url} target="_blank" rel="noopener noreferrer">Open backup</a>}</p>}
                    <p className="text-mute">Select an order to review payments, update progress or edit details.</p>
                  </div>
                )}
              </div>
            </div>
            </>}
          </div>
        )}
      </div>
    </div>
  );
}

/** A collapsible block. Content stays mounted (just hidden) so form state is never lost when a section is closed. */
function Section({ id, title, hint, defaultOpen = false, children }: { id: string; title: string; hint?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line" data-testid={`secbox-${id}`}>
      <h3>
        <button type="button" className="flex w-full items-center justify-between gap-4 py-4 text-left" aria-expanded={open} aria-controls={`sec-body-${id}`} onClick={() => setOpen((v) => !v)} data-testid={`sec-${id}`}>
          <span className="min-w-0"><span className="block text-[12px] uppercase tracking-label">{title}</span>{hint && !open && <span className="mt-1 block truncate text-[13px] text-mute">{hint}</span>}</span>
          <span aria-hidden className="shrink-0 text-[18px] leading-none text-mute">{open ? "−" : "+"}</span>
        </button>
      </h3>
      <div id={`sec-body-${id}`} hidden={!open} className={open ? "grid gap-5 pb-6" : "hidden"}>{children}</div>
    </section>
  );
}

/* ───────────────────────────── sign in ───────────────────────────── */

function SignIn({ onCredential, error }: { onCredential: (t: string) => void; error: string }) {
  const btn = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  useEffect(() => {
    const init = () => {
      if (!window.google || !btn.current) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r: { credential: string }) => cb.current(r.credential) });
      window.google.accounts.id.renderButton(btn.current, { theme: "outline", size: "large", text: "signin_with", shape: "rectangular" });
    };
    if (window.google) { init(); return; }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    document.head.appendChild(s);
  }, []);
  return (
    <div className="mt-10 max-w-[520px]" data-testid="admin-signin">
      <p className="lead text-mute">Sign in with the Google account that is allowed to manage orders.</p>
      <div ref={btn} className="mt-8 min-h-[44px]" />
      {error && <p role="alert" className="mt-6 text-[14px] text-flame-strong">{error}</p>}
    </div>
  );
}

/* ───────────────────────────── order detail ───────────────────────────── */

function Detail({ token, order, stages, packages, prices, onChange, onEdit, onDeleted }: { token: string; order: AdminOrder; stages: string[]; packages: PackageConcept[]; prices: ItemPrice[]; onChange: (o: AdminOrder) => void; onEdit: () => void; onDeleted: (ref: string, r: { emailed: boolean; backupTo: string[]; driveUrl: string }) => void }) {
  const [stageBusy, setStageBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState("");
  const doDelete = async () => {
    setDelBusy(true); setDelErr("");
    try { const r = await deleteOrder(token, order.reference, delText.trim()); onDeleted(order.reference, r); }
    catch (e) { setDelErr((e as Error).message); setDelBusy(false); }
  };
  const changeStage = async (stage: string) => {
    setStageBusy(true);
    setMsg("");
    try {
      await setStage(token, order.reference, stage);
      onChange({ ...order, stage });
      setMsg("Progress updated.");
    } catch (e) { setMsg((e as Error).message); } finally { setStageBusy(false); }
  };
  return (
    <section aria-label={`Order ${order.reference}`} data-testid="admin-detail">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-[1.75rem] leading-tight">{order.customerName}</h2>
          <p className="mt-1 text-[13px] text-mute"><button type="button" className="underline decoration-line underline-offset-2" title="Copy reference" onClick={() => { try { void navigator.clipboard.writeText(order.reference); } catch { /* ignore */ } }} data-testid="admin-copy-ref">{order.reference}</button> · {order.phone}{order.email ? ` · ${order.email}` : ""}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-5">
          <a className="link-line" href={whatsappLink(order.phone, customerDetailsMessage(order, !!order.driveUrl))} target="_blank" rel="noreferrer" data-testid="admin-share-details">Send details (WhatsApp)</a>
          <button type="button" className="link-line" onClick={onEdit} data-testid="admin-edit">Edit</button>
          <button type="button" className="link-line text-flame-strong" onClick={() => { setDelOpen((v) => !v); setDelText(""); setDelErr(""); }} data-testid="admin-delete">Delete</button>
        </div>
      </div>
      {delOpen && (
        <div className="mt-5 rounded-[4px] border border-flame-strong p-4 text-[14px]" role="alertdialog" aria-label="Delete order" data-testid="admin-delete-box">
          <p className="font-semibold">Delete {order.reference} permanently?</p>
          <p className="mt-1 text-mute">The order, its payment history and the payment screenshots will be removed. A full backup is saved to a private Drive folder and emailed to the admin first; if the backup cannot be saved, nothing is deleted.</p>
          <label htmlFor="del-confirm" className="label mt-4 block">Type {order.reference} to confirm</label>
          <input id="del-confirm" className="field-box mt-2" value={delText} onChange={(e) => setDelText(e.target.value)} autoComplete="off" data-testid="admin-delete-confirm" />
          {delErr && <p role="alert" className="mt-2 text-flame-strong">{delErr}</p>}
          <div className="mt-4 flex gap-3">
            <button type="button" className="btn-primary" disabled={delBusy || delText.trim().toUpperCase() !== order.reference.toUpperCase()} onClick={doDelete} data-testid="admin-delete-go">{delBusy ? "Sending backup & deleting…" : "Delete & email backup"}</button>
            <button type="button" className="link-line" onClick={() => setDelOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      <p className="mt-5 text-[14px] text-mute">{order.eventType}{order.eventDate ? ` · ${order.eventDate}` : ""} · <span className="uppercase tracking-label text-ink">{STATUS_TEXT[order.status]}</span></p>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-line border-y border-line text-center" data-testid="admin-summary">
        {[["Total", inr(order.total)], ["Paid", inr(order.paid)], ["Balance", inr(order.balance)]].map(([k, v]) => (
          <div key={k} className="py-3"><dt className="text-[12px] uppercase tracking-label text-mute">{k}</dt><dd className="mt-1 text-[1.1rem]">{v}</dd></div>
        ))}
      </dl>

      {order.status === "PENDING" && <Review token={token} order={order} onChange={onChange} />}

      {order.customerNotes && order.customerNotes.length > 0 && (
        <div className="mt-6 rounded-[4px] border border-line p-4" data-testid="admin-comments">
          <div className="flex items-center justify-between gap-3">
            <p className="label">Customer comments{(order.unreadNotes || 0) > 0 ? ` · ${order.unreadNotes} new` : ""}</p>
            {(order.unreadNotes || 0) > 0 && <button type="button" className="link-line text-[13px]" onClick={async () => { try { await markNotesSeen(token, order.reference); onChange({ ...order, unreadNotes: 0 }); } catch (e) { setMsg((e as Error).message); } }} data-testid="admin-comments-read">Mark as read</button>}
          </div>
          <ul className="mt-3 space-y-3 text-[14px]">
            {[...order.customerNotes].reverse().map((n, i) => (
              <li key={`${n.at}-${i}`} className="border-l-2 border-flame-strong pl-3">
                <p className="text-[12px] uppercase tracking-label text-mute">{fmtDateTime(n.at)} · {n.kind === "approve" ? "Approved the album" : n.kind === "selection" ? "Sent album selection" : "Asked for changes"}</p>
                <p className="mt-1 whitespace-pre-wrap">{n.text || "No comment"}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6">
        <label htmlFor="stage" className="label">Progress stage (shown to the customer)</label>
        <select id="stage" className="field-box mt-2" value={order.stage || "Booked"} disabled={stageBusy} onChange={(e) => changeStage(e.target.value)} data-testid="admin-stage">
          {stages.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {msg && <p className="mt-2 text-[13px] text-mute" role="status">{msg}</p>}
        {order.stage !== "Delivered" && order.deliveryBlockers && order.deliveryBlockers.length > 0 && (
          <div className="mt-4 rounded-[4px] border border-line p-4 text-[13px]" data-testid="admin-blockers">
            <p className="label">Blocking “Delivered”</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-mute">{order.deliveryBlockers.map((b) => <li key={b}>{b}</li>)}</ul>
          </div>
        )}
      </div>

      <div className="mt-6 border-t border-line">
        <Section id="payments" title="Payments" hint={`${inr(order.paid)} paid · ${inr(order.balance)} to go`} defaultOpen>
          <CashPayment token={token} order={order} onChange={onChange} />
          {order.milestones && (
            <ul className="divide-y divide-line border-y border-line text-[14px]" aria-label="Payment plan" data-testid="admin-milestones">
              {order.milestones.map((m) => (
                <li key={m.key} className="flex justify-between gap-4 py-2.5">
                  <span>{m.pct}% · {m.label}{m.delivers ? <span className="block text-[12px] text-mute">Delivers: {m.delivers}</span> : null}</span>
                  <span className="text-mute">{inr(m.amount)} · {m.status === "paid" ? "Paid" : m.status === "proof_pending" ? "Proof pending" : m.status === "due" ? "Due now" : "Upcoming"}</span>
                </li>
              ))}
            </ul>
          )}
          {order.ledger.some((l) => l.utr !== "CASH") && (
            <ul className="space-y-2 text-[14px] text-mute" aria-label="Verified payments">
              {order.ledger.filter((l) => l.utr !== "CASH").map((l, i) => <li key={i} className="flex justify-between gap-4"><span>{fmtDateTime(l.at)} · {l.mode || "UPI"} · {l.pct ?? 0}% · UTR …{l.utr} · {l.by}</span><span className="text-ink">{inr(l.amount)}</span></li>)}
            </ul>
          )}
        </Section>
        <Section id="docs" title="Package & documents" hint={order.packageName || "No package name set"}>
          <PackageAndDocs token={token} order={order} packages={packages} prices={prices} onChange={onChange} />
        </Section>
        <Section id="checklist" title="Delivery checklist" hint={(order.checklist || []).length ? `${(order.checklist || []).filter((c) => c.d).length} of ${(order.checklist || []).length} done` : "Not set up yet"}>
          <ChecklistEditor token={token} order={order} onChange={onChange} />
        </Section>
        <Section id="delivery" title="Photos & delivery" hint={order.driveUrl ? "Photo folder linked" : "No photo folder yet"}>
          <GalleryPicks token={token} order={order} />
          <Deliveries order={order} />
        </Section>
      </div>
    </section>
  );
}

function Review({ token, order, onChange }: { token: string; order: AdminOrder; onChange: (o: AdminOrder) => void }) {
  const [proof, setProof] = useState("");
  const [amount, setAmount] = useState(String(order.claimedAmount || order.balance));
  const [drive, setDrive] = useState(order.driveUrl || "");
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const loadProof = async () => {
    setErr("");
    try { const p = await getProof(token, order.reference); setProof(`data:${p.mime};base64,${p.data}`); } catch (e) { setErr((e as Error).message); }
  };
  const act = async (decision: "approve" | "reject") => {
    setBusy(true);
    setErr("");
    try {
      const r = await decide(token, decision === "approve"
        ? { ref: order.reference, decision, verified, verifiedAmount: Number(amount), driveUrl: drive, note }
        : { ref: order.reference, decision, note });
      onChange({ ...order, ...r.order });
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="mt-8 rounded-[4px] border border-line p-6" data-testid="admin-review">
      <p className="label">Payment to review</p>
      <p className="mt-2 text-[15px]">Customer says they paid <strong className="font-normal">{inr(order.claimedAmount || order.balance)}</strong> · UTR …{order.utr}</p>
      {order.duplicateUtrRefs.length > 0 && <p className="mt-2 text-[13px] text-flame-strong">This UTR also appears on: {order.duplicateUtrRefs.join(", ")}</p>}
      {order.hasProof && !proof && <button type="button" className="btn-ghost mt-4" onClick={loadProof}>View screenshot</button>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {proof && <img src={proof} alt="Payment screenshot" className="mt-4 max-h-[420px] w-auto rounded-[4px] border border-line" />}
      <div className="mt-6 grid gap-4">
        <div>
          <label htmlFor="rv-amount" className="label">Amount you received (₹)</label>
          <input id="rv-amount" className="field-box mt-2" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label htmlFor="rv-drive" className="label">Photos Google Drive link (needed when this pays the Photo delivery stage)</label>
          <input id="rv-drive" className="field-box mt-2" placeholder="https://drive.google.com/…" value={drive} onChange={(e) => setDrive(e.target.value)} />
        </div>
        <div>
          <label htmlFor="rv-note" className="label">Note to customer (required to reject)</label>
          <input id="rv-note" className="field-box mt-2" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} data-testid="admin-verified" /> I checked this payment in my bank / UPI app</label>
      </div>
      {err && <p role="alert" className="mt-4 text-[14px] text-flame-strong" data-testid="admin-review-error">{err}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => act("approve")} data-testid="admin-approve">Approve</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => act("reject")} data-testid="admin-reject">Ask for correction</button>
      </div>
    </div>
  );
}

/* ───────────────────────────── create / edit ───────────────────────────── */

function OrderEditor({ token, stages, nextRef, initial, packages, prices, onSaved, onCancel }: { token: string; stages: string[]; nextRef: string; initial: OrderForm; packages: PackageConcept[]; prices: ItemPrice[]; onSaved: (o: AdminOrder) => void; onCancel: () => void }) {
  const [f, setF] = useState<OrderForm>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof OrderForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try { const dv = f.driveUrl.trim(); const r = await saveOrder(token, dv ? { ...f, links: f.links.filter((l) => !sameDriveUrl(l.url, dv)) } : f); onSaved(r.order); } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  const field = (k: keyof OrderForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`of-${k}`} className="label">{label}</label>
      <input id={`of-${k}`} className="field-box mt-2" value={f[k] as string} onChange={set(k)} {...props} />
    </div>
  );
  return (
    <form onSubmit={submit} className="grid gap-5" data-testid="admin-form">
      <h2 className="font-display text-[1.75rem]">{f.existing ? `Edit ${f.reference}` : "New order"}</h2>
      {!f.existing && field("reference", "Booking reference", { placeholder: nextRef ? `Auto: ${nextRef}` : "Auto-generated", autoCapitalize: "characters" })}
      {!f.existing && <p className="-mt-3 text-[13px] text-mute" data-testid="admin-ref-hint">Leave blank and the next reference{nextRef ? ` (${nextRef})` : ""} is generated automatically. The customer signs in with it and their mobile number.</p>}
      <Section id="customer" title="Customer & event" hint={[f.customerName, f.eventType, f.eventDate].filter(Boolean).join(" · ") || "Name, mobile, event"} defaultOpen>
        {field("customerName", "Customer name")}
        {field("phone", "Mobile number", { type: "tel", inputMode: "tel", placeholder: "98765 43210" })}
        {field("email", "Email (optional)", { type: "email" })}
        {field("eventType", "Event type", { placeholder: "Wedding, Baby shoot…" })}
        {field("eventDate", "Event date", { type: "date" })}
      </Section>
      <PackageFields f={f} setF={setF} packages={packages} prices={prices} withLinks={false} />
      <Section id="gallery" title="Photos, links & progress" hint={[f.driveUrl ? "Photo folder linked" : "No photo folder", f.links.length ? `${f.links.length} link${f.links.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}>
        {field("driveUrl", "Photos Google Drive folder link (the customer sees these photos on the site, never the Drive link)", { placeholder: "https://drive.google.com/drive/folders/…" })}
        <div>
          <label htmlFor="of-drive-unlock" className="label">Customer sees the photos after paying</label>
          <select id="of-drive-unlock" data-testid="admin-drive-unlock" className="field-box mt-2" value={f.driveUnlock} onChange={(e) => setF((p: OrderForm) => ({ ...p, driveUnlock: Number(e.target.value) }))}>
            {unlockOptions(f.payPlan).map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
          </select>
        </div>
        <LinksField f={f as unknown as DetailsForm} setF={setF} />
        {field("paid", "Paid so far (₹)", { inputMode: "decimal" })}
        <div>
          <label htmlFor="of-stage" className="label">Progress stage</label>
          <select id="of-stage" className="field-box mt-2" value={f.stage} onChange={set("stage")}>
            <option value="">Not set</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </Section>
      {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="admin-form-error">{err}</p>}
      <div className="flex gap-3">
        <button type="submit" className="btn-primary" disabled={busy} data-testid="admin-save">{busy ? "Saving…" : f.existing ? "Save changes" : "Create order"}</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}


/* ─────────────── package, additional items, documents, WhatsApp ─────────────── */

/** Cash received in person — recorded in the payment history so the customer sees it on their portal. */
function CashPayment({ token, order, onChange }: { token: string; order: AdminOrder; onChange: (o: AdminOrder) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ amount: "", note: "", date: today });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(""); setDone("");
    try {
      const r = await recordCash(token, order.reference, f);
      onChange({ ...order, ...r.order });
      setDone(`Cash payment of ${inr(Number(f.amount))} recorded.`);
      setOpen(false); setF({ amount: "", note: "", date: today });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const cash = (order.ledger || []).filter((l) => l.utr === "CASH");
  return (
    <div className="mt-6" data-testid="admin-cash">
      {cash.length > 0 && (
        <ul className="mb-3 space-y-1 text-[13px] text-mute" aria-label="Cash payments">
          {cash.map((l, i) => <li key={i} className="flex justify-between gap-4"><span>Cash · {new Date(l.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{l.note ? ` · ${l.note}` : ""}</span><span className="text-ink">{inr(l.amount)}</span></li>)}
        </ul>
      )}
      {done && <p role="status" className="mb-2 text-[13px] text-mute" data-testid="admin-cash-done">{done}</p>}
      {order.balance > 0 && !open && <button type="button" className="btn-ghost !min-h-[40px] !px-4" onClick={() => setOpen(true)} data-testid="admin-cash-open">Record cash payment</button>}
      {open && (
        <form onSubmit={submit} className="grid gap-3 rounded-[4px] border border-line p-4" data-testid="admin-cash-form">
          <p className="text-[13px] text-mute">Cash received in person. It is added to the amount paid and shown on the customer&apos;s portal. Balance now {inr(order.balance)}.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label htmlFor="cash-amount" className="label">Cash received (₹)</label><input id="cash-amount" className="field-box mt-2" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
            <div><label htmlFor="cash-date" className="label">Date received</label><input id="cash-date" type="date" max={today} className="field-box mt-2" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          </div>
          <div><label htmlFor="cash-note" className="label">Note (optional, shown to the customer)</label><input id="cash-note" className="field-box mt-2" maxLength={120} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Paid at studio" /></div>
          {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="admin-cash-error">{err}</p>}
          <div className="flex gap-3">
            <button type="submit" className="btn-primary" disabled={busy} data-testid="admin-cash-save">{busy ? "Saving…" : "Save cash payment"}</button>
            <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setErr(""); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

function PackageAndDocs({ token, order, packages, prices, onChange }: { token: string; order: AdminOrder; packages: PackageConcept[]; prices: ItemPrice[]; onChange: (o: AdminOrder) => void }) {
  const [editing, setEditing] = useState<"" | "details" | "item">("");
  const [busy, setBusy] = useState<DocKind | "">("");
  const [err, setErr] = useState("");
  const download = async (kind: DocKind) => {
    setBusy(kind);
    setErr("");
    try { downloadBlob(await buildOrderPdf(order, kind, { phone: order.phone, email: order.email }), docFileName(kind, order.reference)); } catch { setErr("Could not prepare the PDF. Please try again."); } finally { setBusy(""); }
  };
  const wa = (kind: DocKind | "reminder") => whatsappLink(order.phone, whatsappMessage(order, kind));
  return (
    <div className="mt-8" data-testid="admin-package">
      <div className="flex items-center justify-between gap-4">
        <p className="label">Package</p>
        <span className="flex gap-4">
          <button type="button" className="link-line text-[13px]" onClick={() => setEditing("details")} data-testid="admin-edit-details">Edit package &amp; message</button>
          <button type="button" className="link-line text-[13px]" onClick={() => setEditing("item")} data-testid="admin-add-request">+ Additional item</button>
        </span>
      </div>
      <p className="mt-2 text-[15px]">{order.packageName || <span className="text-mute">No package name set — use Edit.</span>} <span className="text-mute">· {inr(order.packageTotal ?? order.total)}</span></p>
      {order.packageDetails && order.packageDetails.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-mute">{order.packageDetails.map((d) => <li key={d}>{d}</li>)}</ul>
      )}
      {order.customerNote && <p className="mt-3 rounded-[4px] bg-bone p-3 text-[14px]" data-testid="admin-note">Message to customer: {order.customerNote}</p>}
      {order.items && order.items.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-y border-line text-[14px]" aria-label="Additional items" data-testid="admin-item-list">
          {order.items.map((it, i) => <li key={i} className="flex justify-between gap-4 py-2"><span>{it.name} <span className="text-mute">× {it.qty} @ {inr(it.price)}</span></span><span>{inr(it.amount)}</span></li>)}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap gap-2.5" data-testid="admin-docs">
        <button type="button" className="btn-ghost !min-h-[40px] !px-4" disabled={!!busy} onClick={() => download("quotation")} data-testid="admin-pdf-quotation">{busy === "quotation" ? "Preparing…" : "Quotation PDF"}</button>
        <button type="button" className="btn-ghost !min-h-[40px] !px-4" disabled={!!busy} onClick={() => download("invoice")} data-testid="admin-pdf-invoice">{busy === "invoice" ? "Preparing…" : "Invoice PDF"}</button>
      </div>
      <p className="mt-4 text-[12px] uppercase tracking-label text-mute">Send on WhatsApp to {order.phone}</p>
      <div className="mt-2 flex flex-wrap gap-2.5">
        <a className="btn-ghost !min-h-[40px] !px-4" href={wa("quotation")} target="_blank" rel="noreferrer" data-testid="admin-wa-quotation">Quotation</a>
        <a className="btn-ghost !min-h-[40px] !px-4" href={wa("invoice")} target="_blank" rel="noreferrer" data-testid="admin-wa-invoice">Invoice</a>
        {order.balance > 0 && <a className="btn-ghost !min-h-[40px] !px-4" href={wa("reminder")} target="_blank" rel="noreferrer" data-testid="admin-wa-reminder">Payment reminder</a>}
      </div>
      {err && <p role="alert" className="mt-3 text-[13px] text-flame-strong">{err}</p>}
      {editing && <DetailsEditor key={editing} token={token} order={order} openWithItem={editing === "item"} packages={packages} prices={prices} onSaved={(o) => { onChange({ ...order, ...o }); setEditing(""); }} onCancel={() => setEditing("")} />}
    </div>
  );
}

/** The photos the customer picked in their in-site gallery, with file names so they can be found in the Drive folder. */
function GalleryPicks({ token, order }: { token: string; order: AdminOrder }) {
  const folder = /\/folders\//.test(order.driveUrl || "");
  const [data, setData] = useState<{ picks: { id: string; name: string; set: string; t: string }[]; missing: number; sentAt: string; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  if (!order.driveUrl) return <p className="text-[14px] text-mute" data-testid="admin-gallery-none">Paste the Google Drive <em>folder</em> link under Edit → Photo gallery. The customer then views, selects and downloads the photos on the site and never sees the Drive link.</p>;
  if (!folder) return <p className="text-[14px] text-mute" data-testid="admin-gallery-file">This is a single-file Drive link, so the customer opens it as a normal link. Use a <em>folder</em> link to give them the in-site gallery.</p>;
  const load = async () => { setBusy(true); setErr(""); try { setData(await galleryPicks(token, order.reference)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const names = data ? data.picks.map((p) => p.name).join("\n") : "";
  return (
    <div data-testid="admin-gallery">
      <p className="text-[12px] uppercase tracking-label text-mute">In-site gallery</p>
      <p className="mt-2 text-[14px]">The customer sees every photo in the folder{(order.selectionCount || 0) > 0 ? <> · <span data-testid="admin-gallery-count">{order.selectionCount} in album selection</span>{order.selectionSentAt ? ` · sent ${fmtDateTime(order.selectionSentAt)}` : " (not sent yet)"}</> : " · nothing selected yet"}.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="btn-ghost !min-h-[40px] !px-4" disabled={busy} onClick={load} data-testid="admin-gallery-load">{busy ? "Loading…" : data ? "Refresh selection" : "View selection"}</button>
        {data && data.picks.length > 0 && <button type="button" className="btn-ghost !min-h-[40px] !px-4" onClick={() => { try { void navigator.clipboard.writeText(names); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } }} data-testid="admin-gallery-copy">{copied ? "Copied" : "Copy file names"}</button>}
        {data && data.picks.length > 0 && <button type="button" className="btn-ghost !min-h-[40px] !px-4" onClick={() => downloadBlob(selectionDocx({ customer: order.customerName, reference: order.reference, event: order.eventType, sentAt: data.sentAt ? fmtDateTime(data.sentAt) : "" }, data.picks), `${order.reference}-album-selection.docx`)} data-testid="admin-gallery-doc">Download list (Word)</button>}
      </div>
      {err && <p role="alert" className="mt-2 text-[13px] text-flame-strong">{err}</p>}
      {data && (
        <div className="mt-4" data-testid="admin-gallery-picks">
          <p className="text-[13px] text-mute">{data.picks.length} of {data.total} photos selected{data.missing > 0 ? ` · ${data.missing} no longer in the folder` : ""}</p>
          {data.picks.length > 0 && (
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {data.picks.map((p) => (
                <li key={p.id} className="text-[11px] text-mute">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.t && <img src={`${p.t}=w240`} alt={p.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-[3px] object-cover" />}
                  <span className="mt-1 block truncate" title={p.name}>{p.set ? `${p.set} / ` : ""}{p.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {(order.guests || []).length > 0 && (
        <div className="mt-5" data-testid="admin-guests">
          <p className="text-[12px] uppercase tracking-label text-mute">Friends &amp; family who opened the shared link ({order.guests!.length})</p>
          <ul className="mt-2 divide-y divide-line border-y border-line text-[13px]">
            {order.guests!.map((g, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{g.name} · {g.phone}</span><span className="shrink-0 text-mute">{g.visits > 1 ? `${g.visits} visits · ` : ""}{fmtDateTime(g.at)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}


/** What the studio has done for this package. Ticks save straight away and the customer sees them on their page. */
function ChecklistEditor({ token, order, onChange }: { token: string; order: AdminOrder; onChange: (o: AdminOrder) => void }) {
  const items = order.checklist || [];
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async (next: { t: string; d: boolean }[]) => {
    setBusy(true); setErr("");
    try { const r = await saveChecklist(token, order.reference, next); onChange({ ...order, checklist: r.checklist }); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const seed = () => { void save(checklistFromPackage(order.packageDetails || [], items)); };
  const autoRef = useRef("");
  useEffect(() => {
    const key = `${order.reference}|${(order.packageDetails || []).join("¦")}`;
    if (needsSync(order.packageDetails || [], items) && autoRef.current !== key) {
      autoRef.current = key;
      void save(checklistFromPackage(order.packageDetails || [], items));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.reference, order.packageDetails, items.length]);
  return (
    <div data-testid="admin-checklist">
      <p className="text-[13px] text-mute">The customer sees this list and what is done on their page.</p>
      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line text-[14px]">
          {items.map((c, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-ink" checked={c.d} disabled={busy} onChange={() => void save(items.map((x, j) => ({ t: x.t, d: j === i ? !x.d : x.d })))} aria-label={c.t} data-testid="admin-check" />
              <span className={`min-w-0 flex-1 ${c.d ? "text-mute line-through" : ""}`}>{c.t}</span>
              <button type="button" className="link-line shrink-0 text-[12px]" disabled={busy} onClick={() => void save(items.filter((_, j) => j !== i).map((x) => ({ t: x.t, d: x.d })))} aria-label={`Remove ${c.t}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <input className="field-box !h-11 min-w-[200px] flex-1" placeholder="Add a step, e.g. Teaser video delivered" maxLength={120} value={text} onChange={(e) => setText(e.target.value)} aria-label="Add a checklist step" data-testid="admin-check-text" />
        <button type="button" className="btn-ghost !min-h-[44px] !px-4" disabled={busy || !text.trim()} onClick={() => { const t = text.trim(); setText(""); void save([...items.map((x) => ({ t: x.t, d: x.d })), { t, d: false }]); }} data-testid="admin-check-add">Add</button>
        <button type="button" className="btn-ghost !min-h-[44px] !px-4" disabled={busy} onClick={seed} data-testid="admin-check-seed">{items.length ? "Sync with package" : "Fill from package"}</button>
      </div>
      {err && <p role="alert" className="mt-2 text-[13px] text-flame-strong">{err}</p>}
    </div>
  );
}

/** WhatsApp access guides for each thing the customer receives (photos folder and extra links). */
function Deliveries({ order }: { order: AdminOrder }) {
        const deliveries = [
          ...(order.driveUrl ? [{ label: "Photos", url: order.driveUrl, level: order.driveUnlock ?? 2, kind: "photos" as const }] : []),
          ...(order.links || []).filter((l) => l.url && !sameDriveUrl(l.url, order.driveUrl)).map((l) => ({ label: l.label || "Link", url: l.url, level: order.driveUnlock === 0 ? 0 : (l.unlock ?? 2), kind: "link" as const })),
        ];
        if (!deliveries.length) return <p className="text-[14px] text-mute">Add the Google Drive photo folder (Edit → Photo gallery) or links to send delivery guides here.</p>;
        return (
          <div data-testid="admin-deliveries">
            <p className="text-[12px] uppercase tracking-label text-mute">Send delivery access on WhatsApp</p>
            <ul className="mt-2 divide-y divide-line border-y border-line text-[14px]">
              {deliveries.map((d, i) => {
                const st = deliveryState(order, d.level);
                return (
                  <li key={`${d.label}-${i}`} className="flex items-center justify-between gap-3 py-3" data-testid="admin-delivery-row">
                    <span className="min-w-0">
                      <span className="block truncate">{d.label}</span>
                      <span className={`block text-[12px] ${st.unlocked ? "text-mute" : "text-flame-strong"}`}>{st.unlocked ? `Unlocked · ${st.needPct}% paid` : `Needs ${st.needPct}% (${inr(st.needAmount)}) · ${inr(st.short)} to go`}</span>
                    </span>
                    <span className="flex shrink-0 flex-wrap justify-end gap-2">
                      {d.kind === "photos" && st.unlocked && (
                        <a className="btn-ghost !min-h-[40px] !px-4" href={whatsappLink(order.phone, selectionMessage(order))} target="_blank" rel="noreferrer" data-testid="admin-wa-selection">Send selection link</a>
                      )}
                      <a className="btn-ghost !min-h-[40px] !px-4" href={whatsappLink(order.phone, deliveryMessage(order, d))} target="_blank" rel="noreferrer" data-testid="admin-wa-delivery">{st.unlocked ? "Send guide" : "Send reminder"}</a>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[12px] text-mute">Once the customer has paid enough, the message is a step-by-step guide to open it in their portal (the Drive link is never pasted); otherwise it says how much more unlocks it.</p>
          </div>
        );
}

/** Payment stages: the standard 10 / 50 / 30 / 10 split, or four custom percentages that must total 100. */
function PayPlanField({ f, setF }: { f: DetailsForm; setF: React.Dispatch<React.SetStateAction<any>> }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const standard = f.payPlan.join(",") === STANDARD_PLAN.join(",");
  const [custom, setCustom] = useState(!standard);
  const sum = planSum(f.payPlan);
  const names = ["Booking advance", "Photo delivery", "Video & album layout", "Album & frame"];
  return (
    <fieldset className="grid gap-3" data-testid="admin-payplan">
      <legend className="label">Payment stages (% of the package price)</legend>
      <select aria-label="Payment split" className="field-box" data-testid="admin-payplan-mode" value={custom ? "custom" : "standard"}
        onChange={(e) => { if (e.target.value === "standard") { setCustom(false); setF((p: DetailsForm) => ({ ...p, payPlan: STANDARD_PLAN })); } else setCustom(true); }}>
        <option value="standard">Standard · 10% / 50% / 30% / 10%</option>
        <option value="custom">Custom percentages…</option>
      </select>
      {custom && (
        <div className="grid gap-4">
          {names.map((n, i) => (
            <div key={n}>
              <label htmlFor={`pp-${i}`} className="text-[13px] text-mute">{n} %</label>
              <input id={`pp-${i}`} className="field-box mt-1" inputMode="decimal" data-testid={`admin-payplan-${i}`} value={f.payPlan[i]}
                onChange={(e) => { const v = e.target.value; setF((p: DetailsForm) => ({ ...p, payPlan: p.payPlan.map((x, j) => (j === i ? v : x)) })); }} />
            </div>
          ))}
        </div>
      )}
      {custom && <p className={`text-[13px] ${Math.abs(sum - 100) < 0.01 ? "text-mute" : "text-flame-strong"}`} role="status" data-testid="admin-payplan-total">Total {sum}% {Math.abs(sum - 100) < 0.01 ? "✓" : "— must be exactly 100%"}</p>}
    </fieldset>
  );
}

const PLAN_KEYS = [
  { key: "booking", label: "Booking advance", ph: "Your date is reserved" },
  { key: "photos", label: "Photo delivery", ph: "30 edited photos in a private gallery" },
  { key: "video", label: "Video & album layout", ph: "Highlight video and album layout for approval" },
  { key: "album", label: "Album & frame delivery", ph: "Printed album and frame" },
] as const;
const discountForm = (o: AdminOrder): DetailsForm["discount"] => (o.discount && o.discount.amount > 0 ? { label: o.discount.label, type: o.discount.type, value: String(o.discount.value) } : { label: "", type: "percent", value: "" });
const planOf = (o: AdminOrder): DetailsForm["deliveryPlan"] => ({ booking: o.deliveryPlan?.booking || "", photos: o.deliveryPlan?.photos || "", video: o.deliveryPlan?.video || "", album: o.deliveryPlan?.album || "" });

/** Package, additional items, message to the customer and delivery plan — used when creating an order and when editing details. */
/** Extra links (video, album review, reel…) with their release rule. Shared by the package editor and the merged "Photos, links & progress" section. */
const driveId = (u: string) => { const m = String(u || "").match(/folders\/([\w-]{10,})|[?&]id=([\w-]{10,})|\/d\/([\w-]{10,})/); return m ? (m[1] || m[2] || m[3]) : String(u || "").trim(); };
const sameDriveUrl = (a?: string, b?: string) => !!a?.trim() && !!b?.trim() && driveId(a) === driveId(b);
function LinksField({ f, setF }: { f: DetailsForm; setF: React.Dispatch<React.SetStateAction<any>> }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const drive = (f as unknown as { driveUrl?: string }).driveUrl?.trim();
  const dupes = !!drive && f.links.some((l) => sameDriveUrl(l.url, drive));
  // The photo folder is the one photo link (its release % is set above); a repeated copy in "Other links" is dropped automatically.
  useEffect(() => {
    if (dupes) setF((p: DetailsForm) => ({ ...p, links: p.links.filter((l) => !sameDriveUrl(l.url, drive)) }));
  }, [dupes, drive, setF]);
  return (
    <>
      <fieldset className="grid gap-3" data-testid="admin-links">
        <legend className="label">Other links — video, album review, reel… (optional)</legend>
        {f.links.map((l, i) => (
          <div key={i} className="grid grid-cols-[110px_1fr_auto] items-end gap-2" data-testid="admin-link-row">
            <div><label htmlFor={`ln-label-${i}`} className="sr-only">Link name</label><input id={`ln-label-${i}`} className="field-box" placeholder="Name" value={l.label} onChange={(e) => setF((p: DetailsForm) => ({ ...p, links: p.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))} /></div>
            <div><label htmlFor={`ln-url-${i}`} className="sr-only">Link address</label><input id={`ln-url-${i}`} className="field-box" inputMode="url" placeholder="https://…" value={l.url} onChange={(e) => setF((p: DetailsForm) => ({ ...p, links: p.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) }))} /></div>
            <button type="button" className="link-line pb-3 text-[13px]" onClick={() => setF((p: DetailsForm) => ({ ...p, links: p.links.filter((_, j) => j !== i) }))} aria-label={`Remove link ${i + 1}`}>Remove</button>
            <div className="col-span-3"><label htmlFor={`ln-unlock-${i}`} className="sr-only">Release rule for this link</label>
              <select id={`ln-unlock-${i}`} className="field-box" value={l.unlock ?? 2} onChange={(e) => setF((p: DetailsForm) => ({ ...p, links: p.links.map((x, j) => (j === i ? { ...x, unlock: Number(e.target.value) } : x)) }))}>
                {unlockOptions(f.payPlan).map((o) => <option key={o.v} value={o.v}>{o.v === 0 ? "Visible without payment" : `Visible after ${o.t}`}</option>)}
              </select></div>
          </div>
        ))}
        <select aria-label="Add a link" className="field-box" value="" data-testid="admin-link-add" onChange={(e) => { const v = e.target.value; if (v) setF((p: DetailsForm) => ({ ...p, links: [...p.links, { label: v === "Other" ? "" : v, url: "" }] })); }}>
          <option value="">+ Add a link…</option>
          {["Video", "Album review", "Highlight video", "Reel", "Other"].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </fieldset>
    </>
  );
}

function PackageFields({ f, setF, packages, prices, withLinks = true }: { f: DetailsForm; setF: React.Dispatch<React.SetStateAction<any>>; packages: PackageConcept[]; prices: ItemPrice[]; withLinks?: boolean }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const setItem = (i: number, patch: Partial<DetailsForm["items"][number]>) => setF((p: DetailsForm) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const num = (v: string) => { const n = Number(String(v).replace(/[,\s₹]/g, "")); return Number.isFinite(n) ? n : 0; };
  const gross = num(f.packageTotal);
  const dv = num(f.discount.value);
  const discountAmt = Math.min(gross, f.discount.type === "percent" ? Math.round(gross * Math.min(dv, 100)) / 100 : dv);
  const net = gross - discountAmt;
  const extras = f.items.reduce((n, it) => n + num(it.qty) * num(it.price), 0);
  const grandTotal = net + extras;
  const pl = f.payPlan.map((x) => Number(x) || 0);
  const split = pl.map((pct, i, a) => (i === a.length - 1 ? 0 : Math.round(net * pct) / 100));
  split[3] = Math.round((grandTotal - split[0] - split[1] - split[2]) * 100) / 100;
  const [pick, setPick] = useState("");
    const choose = (id: string) => {
    setPick(id);
    const pkg = packages.find((p) => p.id === id);
    if (!pkg) return;
    const details = (pkg.groups ? pkg.groups.flatMap((g) => g.items) : pkg.included || []).join("\n");
    setF((p: DetailsForm) => ({ ...p, packageName: pkg.name, packageDetails: details, packageTotal: pkg.startingPrice == null ? p.packageTotal : String(pkg.startingPrice) }));
  };
  const addFromList = (id: string) => {
    const it = prices.find((x) => x.id === id);
    if (it) setF((p: DetailsForm) => ({ ...p, items: [...p.items, { name: itemLabel(it), qty: "1", price: String(it.price) }] }));
  };
  const priceCats = Array.from(new Set(prices.map((x) => x.category)));
  const inclusions = Array.from(new Set(f.packageDetails.split("\n").map((l) => l.trim()).filter(Boolean)));
  const labelled = prices.map((x) => ({ x, label: itemLabel(x) }));
  const [sugOpen, setSugOpen] = useState(-1);
  const suggest = (i: number, name: string) => {
    const hit = labelled.find((l) => l.label.toLowerCase() === name.trim().toLowerCase());
    setF((p: DetailsForm) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, name, ...(hit && !it.price ? { price: String(hit.x.price) } : {}) } : it)) }));
  };
  const pickItem = (i: number, x: ItemPrice) => { setF((p: DetailsForm) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, name: itemLabel(x), price: String(x.price) } : it)) })); setSugOpen(-1); };
  const matches = (q: string) => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return labelled.filter(({ x, label }) => words.every((w) => `${label} ${x.category}`.toLowerCase().split(/[\s–-]+/).some((tok) => tok.startsWith(w))) && label.toLowerCase() !== q.trim().toLowerCase()).slice(0, 40);
  };
  return (
    <>
      <Section id="package" title="Package & price" hint={`${f.packageName || "No package name"} · ${inr(grandTotal)}`} defaultOpen>
      <div data-testid="admin-picker">
        <label htmlFor="of-pick" className="label">Start from one of our website packages</label>
        <select id="of-pick" className="field-box mt-2" value={pick} onChange={(e) => choose(e.target.value)} data-testid="admin-pick">
          <option value="">Custom package (type below)</option>
          {packages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.startingPrice != null ? ` — ${inr(p.startingPrice)}` : ""}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="of-packageName" className="label">Package name (shown to the customer)</label>
        <input id="of-packageName" className="field-box mt-2" value={f.packageName} onChange={(e) => setF((p: DetailsForm) => ({ ...p, packageName: e.target.value }))} placeholder="Baby Shoot Gold" />
      </div>
      <div>
        <label htmlFor="of-packageDetails" className="label">Package details — one inclusion per line</label>
        <textarea id="of-packageDetails" className="field-box mt-2 min-h-[110px]" value={f.packageDetails} onChange={(e) => setF((p: DetailsForm) => ({ ...p, packageDetails: e.target.value }))} placeholder={"2 hour shoot\n30 edited photos\nPrivate online gallery"} />
      </div>
      <div>
        <label htmlFor="of-packageTotal" className="label">Package price (₹)</label>
        <input id="of-packageTotal" className="field-box mt-2" inputMode="decimal" value={f.packageTotal} onChange={(e) => setF((p: DetailsForm) => ({ ...p, packageTotal: e.target.value }))} />
      </div>

      <fieldset className="grid gap-3" data-testid="admin-items">
        <legend className="label">Additional items (extra album sheets, frames…) — added to the final stage</legend>
        <div>
          <label htmlFor="of-price-pick" className="sr-only">Add item from price list</label>
          <select id="of-price-pick" className="field-box" value="" onChange={(e) => addFromList(e.target.value)} data-testid="admin-price-pick">
            <option value="">+ Add item from price list…</option>
            {priceCats.map((c) => <optgroup key={c} label={c}>{prices.filter((x) => x.category === c).map((x) => <option key={x.id} value={x.id}>{x.name}{x.unit ? ` (${x.unit})` : ""} — {inr(x.price)}</option>)}</optgroup>)}
          </select>
        </div>
        {f.items.map((it, i) => (
          <div key={i} className="grid grid-cols-[64px_1fr_auto] items-end gap-2 sm:grid-cols-[1fr_64px_96px_auto]" data-testid="admin-item-row">
            <div className="relative col-span-3 sm:col-span-1">
              <label htmlFor={`it-name-${i}`} className="sr-only">Item name</label>
              <input id={`it-name-${i}`} className="field-box" autoComplete="off" role="combobox" aria-expanded={sugOpen === i} aria-controls={`it-sug-${i}`} placeholder="Item name — type to search the price list" value={it.name}
                onFocus={() => setSugOpen(i)} onBlur={() => setTimeout(() => setSugOpen((c) => (c === i ? -1 : c)), 150)} onChange={(e) => { suggest(i, e.target.value); setSugOpen(i); }} />
              {sugOpen === i && matches(it.name).length > 0 && (
                <ul id={`it-sug-${i}`} role="listbox" data-testid="item-suggestions" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 touch-pan-y overflow-y-auto overscroll-contain rounded-[4px] border border-line bg-white shadow-lg [-webkit-overflow-scrolling:touch]">
                  {matches(it.name).map(({ x, label }) => (
                    <li key={x.id} role="option" aria-selected="false">
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-[14px] hover:bg-bone" onMouseDown={(e) => e.preventDefault()} onClick={() => pickItem(i, x)}>
                        <span className="min-w-0"><span className="block truncate">{label}</span><span className="block text-[11px] uppercase tracking-label text-mute">{x.category}</span></span>
                        <span className="shrink-0">{inr(x.price)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div><label htmlFor={`it-qty-${i}`} className="sr-only">Quantity</label><input id={`it-qty-${i}`} className="field-box" inputMode="numeric" placeholder="Qty" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} /></div>
            <div><label htmlFor={`it-price-${i}`} className="sr-only">Price each</label><input id={`it-price-${i}`} className="field-box" inputMode="decimal" placeholder="Price ₹" value={it.price} onChange={(e) => setItem(i, { price: e.target.value })} /></div>
            <button type="button" className="link-line pb-3 text-[13px]" onClick={() => setF((p: DetailsForm) => ({ ...p, items: p.items.filter((_, j) => j !== i) }))} aria-label={`Remove item ${i + 1}`}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn-ghost w-fit !min-h-[40px] !px-4" onClick={() => setF((p: DetailsForm) => ({ ...p, items: [...p.items, { name: "", qty: "1", price: "" }] }))} data-testid="admin-add-item"><Plus className="mr-1 inline h-4 w-4" />Add item</button>
      </fieldset>

      <fieldset className="grid gap-3" data-testid="admin-discount">
        <legend className="label">Discount on the package price (shown to the customer)</legend>
        <div className="grid grid-cols-[1fr_96px_96px] gap-2">
          <div><label htmlFor="dc-label" className="sr-only">Discount label</label><input id="dc-label" className="field-box" placeholder="Label, e.g. Website offer" value={f.discount.label} onChange={(e) => setF((p: DetailsForm) => ({ ...p, discount: { ...p.discount, label: e.target.value } }))} /></div>
          <div><label htmlFor="dc-type" className="sr-only">Discount type</label><select id="dc-type" className="field-box" value={f.discount.type} onChange={(e) => setF((p: DetailsForm) => ({ ...p, discount: { ...p.discount, type: e.target.value as "percent" | "amount" } }))}><option value="percent">%</option><option value="amount">₹</option></select></div>
          <div><label htmlFor="dc-value" className="sr-only">Discount value</label><input id="dc-value" className="field-box" inputMode="decimal" placeholder="Value" value={f.discount.value} onChange={(e) => setF((p: DetailsForm) => ({ ...p, discount: { ...p.discount, value: e.target.value } }))} /></div>
        </div>
        <button type="button" className="link-line w-fit text-[13px]" onClick={() => setF((p: DetailsForm) => ({ ...p, discount: { label: "Website offer", type: "percent", value: "5" } }))} data-testid="admin-discount-offer">Apply the 5% website offer</button>
      </fieldset>

      <dl className="divide-y divide-line border-y border-line text-[15px]" data-testid="admin-total-calc">
        <div className="flex justify-between py-2"><dt className="text-mute">Package</dt><dd>{inr(gross)}</dd></div>
        {discountAmt > 0 && <div className="flex justify-between py-2"><dt className="text-mute">{f.discount.label || "Discount"}</dt><dd>− {inr(discountAmt)}</dd></div>}
        {extras > 0 && <div className="flex justify-between py-2"><dt className="text-mute">Additional items</dt><dd>{inr(extras)}</dd></div>}
        <div className="flex justify-between py-2"><dt>Order total</dt><dd>{inr(grandTotal)}</dd></div>
      </dl>
      </Section>

      <Section id="stages" title="Payment stages & delivery plan" hint={`${f.payPlan.map(pctText).join(" / ")}`}>
      <PayPlanField f={f} setF={setF} />
      <p className="-mt-3 text-[13px] text-mute" data-testid="admin-split">Payment plan: {inr(split[0])} booking · {inr(split[1])} photos · {inr(split[2])} video &amp; album layout · {inr(split[3])} album &amp; frame{extras > 0 ? " (incl. additional items)" : ""}</p>

      <fieldset className="grid gap-3" data-testid="admin-plan">
        <legend className="label">Delivery plan — what the customer receives when each payment stage is paid</legend>
        {PLAN_KEYS.map(({ key, label, ph }, ki) => (
          <div key={key}>
            <label htmlFor={`plan-${key}`} className="text-[13px] text-mute">{pctText(f.payPlan[ki])} · {label}</label>
            <input id={`plan-${key}`} className="field-box mt-1" maxLength={160} placeholder={ph} value={f.deliveryPlan[key]} onChange={(e) => setF((p: DetailsForm) => ({ ...p, deliveryPlan: { ...p.deliveryPlan, [key]: e.target.value } }))} />
            {inclusions.length > 0 && (
              <select aria-label={`Pick an inclusion for the ${key} stage`} className="field-box mt-1" value="" data-testid={`plan-pick-${key}`}
                onChange={(e) => { const v = e.target.value; if (v) setF((p: DetailsForm) => { const cur = p.deliveryPlan[key].trim(); const next = cur ? `${cur}, ${v}` : v; return { ...p, deliveryPlan: { ...p.deliveryPlan, [key]: next.slice(0, 160) } }; }); }}>
                <option value="">+ Pick from package details…</option>
                {inclusions.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            )}
          </div>
        ))}
      </fieldset>
      </Section>

      {withLinks && (
      <Section id="links" title="Links for the customer" hint={f.links.length ? `${f.links.length} link${f.links.length > 1 ? "s" : ""}` : "None yet — video, album review, reel…"}>
        <LinksField f={f} setF={setF} />
      </Section>
      )}

      <Section id="message" title="Message for the customer" hint={f.customerNote || "Nothing yet"}>
      <div>
        <label htmlFor="of-customerNote" className="sr-only">Message for the customer (shown on their portal)</label>
        <textarea id="of-customerNote" className="field-box mt-2 min-h-[84px]" maxLength={600} value={f.customerNote} onChange={(e) => setF((p: DetailsForm) => ({ ...p, customerNote: e.target.value }))} placeholder="Your video will be ready by 12 Dec." />
      </div>
      </Section>
    </>
  );
}

/** Edit the package, extra items, message and delivery plan of an existing order without touching anything else. */
function DetailsEditor({ token, order, openWithItem, packages, prices, onSaved, onCancel }: { token: string; order: AdminOrder; openWithItem: boolean; packages: PackageConcept[]; prices: ItemPrice[]; onSaved: (o: AdminOrder) => void; onCancel: () => void }) {
  const base: DetailsForm = {
    packageName: order.packageName || "", packageDetails: (order.packageDetails || []).join("\n"), packageTotal: String(order.packageTotal ?? order.total),
    items: (order.items || []).map((i) => ({ name: i.name, qty: String(i.qty), price: String(i.price) })), discount: discountForm(order), customerNote: order.customerNote || "", links: (order.links || []).filter((l) => !sameDriveUrl(l.url, order.driveUrl)).map((l) => ({ ...l })), driveUnlock: order.driveUnlock ?? 2, payPlan: (order.payPlan || [10, 50, 30, 10]).map(String), deliveryPlan: planOf(order),
  };
  const [f, setF] = useState<DetailsForm>(openWithItem ? { ...base, items: [...base.items, { name: "", qty: "1", price: "" }] } : base);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try { const r = await saveDetails(token, order.reference, f); onSaved(r.order); } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="mt-6 grid gap-5 rounded-[4px] border border-line p-5" data-testid="admin-details-form">
      <h3 className="font-display text-[1.35rem]">Edit package &amp; extras</h3>
      <PackageFields f={f} setF={setF} packages={packages} prices={prices} />
      {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="admin-details-error">{err}</p>}
      <div className="flex gap-3">
        <button type="submit" className="btn-primary" disabled={busy} data-testid="admin-details-save">{busy ? "Saving…" : "Save details"}</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
