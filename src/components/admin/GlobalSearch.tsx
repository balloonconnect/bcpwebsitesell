"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { inr } from "@/lib/account/api";
import { STATUS_TEXT, type AdminOrder } from "@/lib/admin/api";

export type SearchTab = "shoots" | "orders" | "finance" | "packages" | "prices";
type Hit = { id: string; kind: "order" | "package" | "page"; title: string; sub: string; ref?: string; tab?: SearchTab };

const PAGES: { tab: SearchTab; label: string; words: string }[] = [
  { tab: "shoots", label: "Shoots", words: "shoots calendar schedule upcoming" },
  { tab: "orders", label: "Orders", words: "orders bookings customers" },
  { tab: "finance", label: "Income & expenses", words: "income expenses finance money payments profit cash" },
  { tab: "packages", label: "Packages", words: "packages pricing" },
  { tab: "prices", label: "Item prices", words: "item prices extras album frame" },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0b80-\u0bff ]+/g, " ").replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D+/g, "");

/** One search box for the whole admin: customers (name, mobile, reference, email, event, package, date), packages and the admin pages. */
export function searchAdmin(q: string, orders: AdminOrder[], packageNames: string[]): Hit[] {
  const n = norm(q);
  if (!n) return [];
  const words = n.split(" ");
  const d = digits(q);
  const out: Hit[] = [];
  for (const o of orders) {
    const hay = norm([o.customerName, o.reference, o.email, o.eventType, o.packageName, o.eventDate, o.eventDateRaw, o.customerNote].filter(Boolean).join(" "));
    const phoneHit = d.length >= 3 && digits(o.phone).includes(d);
    if (phoneHit || words.every((w) => hay.includes(w))) {
      out.push({ id: `o-${o.reference}`, kind: "order", ref: o.reference, title: `${o.customerName} · ${o.reference}`, sub: `${[o.eventType, o.eventDate].filter(Boolean).join(" · ")} · ${STATUS_TEXT[o.status]} · Balance ${inr(o.balance)}` });
    }
  }
  for (const p of packageNames) if (words.every((w) => norm(p).includes(w))) out.push({ id: `p-${p}`, kind: "package", tab: "packages", title: p, sub: "Package" });
  for (const pg of PAGES) if (words.every((w) => norm(`${pg.label} ${pg.words}`).includes(w))) out.push({ id: `g-${pg.tab}`, kind: "page", tab: pg.tab, title: pg.label, sub: "Open page" });
  return out.slice(0, 12);
}

export default function GlobalSearch({ orders, packageNames, onOrder, onTab }: { orders: AdminOrder[]; packageNames: string[]; onOrder: (ref: string) => void; onTab: (tab: SearchTab) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => searchAdmin(q, orders, packageNames), [q, orders, packageNames]);

  useEffect(() => { setCur(0); }, [q]);
  useEffect(() => {
    const away = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("touchstart", away); };
  }, []);

  const pick = (h: Hit) => {
    setOpen(false);
    setQ("");
    if (h.kind === "order" && h.ref) onOrder(h.ref);
    else if (h.tab) onTab(h.tab);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { setOpen(false); (e.target as HTMLElement).blur(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setCur((c) => Math.min(c + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCur((c) => Math.max(c - 1, 0)); }
    else if (e.key === "Enter" && hits[cur]) { e.preventDefault(); pick(hits[cur]); }
  };

  return (
    <div ref={box} className="relative mt-5" data-testid="admin-search">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
      <input type="search" role="combobox" aria-expanded={open && q.trim().length > 0} aria-controls="admin-search-list" aria-label="Search everything" autoComplete="off"
        className="field-box !h-12 w-full !pl-11 !pr-11" placeholder="Search customers, mobile, reference, package, event…" value={q} data-testid="admin-search-input"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      {q && <button type="button" aria-label="Clear search" className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-mute hover:text-ink" onClick={() => { setQ(""); setOpen(false); }}><X className="h-4 w-4" aria-hidden /></button>}
      {open && q.trim() && (
        <ul id="admin-search-list" role="listbox" className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-[60vh] overflow-y-auto border border-line bg-paper shadow-lg" data-testid="admin-search-list">
          {hits.length === 0 && <li className="px-4 py-4 text-[14px] text-mute" data-testid="admin-search-none">Nothing matches “{q.trim()}”.</li>}
          {hits.map((h, i) => (
            <li key={h.id} role="option" aria-selected={i === cur}>
              <button type="button" onClick={() => pick(h)} onMouseEnter={() => setCur(i)} data-testid="admin-search-hit"
                className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${i === cur ? "bg-ink/[0.05]" : ""}`}>
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{h.title}</span>
                  <span className="block truncate text-[12px] text-mute">{h.sub}</span>
                </span>
                <span className="shrink-0 text-[11px] uppercase tracking-label text-mute">{h.kind === "order" ? "Order" : h.kind === "package" ? "Package" : "Page"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
