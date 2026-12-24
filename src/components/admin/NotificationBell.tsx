"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { fmtDateTime, inr } from "@/lib/account/api";
import type { AdminOrder } from "@/lib/admin/api";

export type BellItem = { id: string; ref: string; kind: "comment" | "payment"; title: string; text: string; at: string; unread: boolean };

const noteTitle = (k: string) => (k === "approve" ? "Approved the album" : k === "selection" ? "Sent their album selection" : "Asked for changes");

/** Everything that needs the studio's attention, newest first: customer comments / approvals / selections and payment proofs waiting for review. */
export function bellItems(orders: AdminOrder[]): BellItem[] {
  const out: BellItem[] = [];
  for (const o of orders) {
    const notes = o.customerNotes || [];
    const unread = o.unreadNotes || 0;
    notes.forEach((n, i) => {
      const isUnread = i >= notes.length - unread;
      if (isUnread) out.push({ id: `${o.reference}-n-${n.at}-${i}`, ref: o.reference, kind: "comment", title: `${o.customerName} · ${noteTitle(n.kind)}`, text: n.text || "No comment", at: n.at, unread: true });
    });
    if (o.status === "PENDING") out.push({ id: `${o.reference}-pay`, ref: o.reference, kind: "payment", title: `${o.customerName} · Payment to review`, text: `${inr(o.claimedAmount || o.balance)} · UTR …${o.utr}`, at: o.submittedAt || "", unread: true });
  }
  return out.sort((a, b) => (b.at || "").localeCompare(a.at || ""));
}

export default function NotificationBell({ orders, onOpen, onMarkAllRead }: { orders: AdminOrder[]; onOpen: (ref: string) => void; onMarkAllRead: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const items = useMemo(() => bellItems(orders), [orders]);
  const hasComments = items.some((i) => i.kind === "comment");

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("touchstart", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = items.length > 0 ? `(${items.length}) ${base}` : base;
    return () => { document.title = document.title.replace(/^\(\d+\)\s*/, ""); };
  }, [items.length]);

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true" aria-label={items.length ? `Notifications, ${items.length} new` : "Notifications"}
        className="relative flex h-11 w-11 items-center justify-center rounded-full border border-line transition-colors hover:border-ink" data-testid="admin-bell">
        <Bell className="h-5 w-5" aria-hidden />
        {items.length > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-flame-strong px-1 text-[11px] font-semibold text-white" data-testid="admin-bell-count">{items.length > 99 ? "99+" : items.length}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-2rem))] rounded-[4px] border border-line bg-white shadow-lg" data-testid="admin-bell-panel">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <p className="label">Notifications</p>
            {hasComments && <button type="button" className="link-line text-[13px]" disabled={busy} onClick={async () => { setBusy(true); try { await onMarkAllRead(); } finally { setBusy(false); } }} data-testid="admin-bell-read">Mark comments as read</button>}
          </div>
          {items.length === 0 ? <p className="px-4 py-6 text-[14px] text-mute" data-testid="admin-bell-empty">You&apos;re all caught up.</p> : (
            <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto overscroll-contain">
              {items.map((i) => (
                <li key={i.id}>
                  <button type="button" className="block w-full px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]" onClick={() => { setOpen(false); onOpen(i.ref); }} data-testid="admin-bell-item">
                    <span className="block text-[12px] uppercase tracking-label text-flame-strong">{i.kind === "payment" ? "Payment" : "Customer"}{i.at ? <span className="text-mute"> · {fmtDateTime(i.at)}</span> : null}</span>
                    <span className="mt-0.5 block text-[14px]">{i.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] text-mute">{i.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
