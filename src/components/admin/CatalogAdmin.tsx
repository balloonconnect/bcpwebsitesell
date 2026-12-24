"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { catalogue, type PackageConcept } from "@/data/pricing";
import { DEFAULT_ITEM_PRICES, type ItemPrice } from "@/data/itemPrices";
import { PORTFOLIO_PHOTO_IDS } from "@/data/portfolioPhotoIds";
import { inr } from "@/lib/account/api";
import { saveCatalog, uploadImage } from "@/lib/admin/api";

/** Shrink a picked photo to a web-sized JPEG (max 1200px wide) before uploading. */
async function shrink(file: File): Promise<{ mime: string; data: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new window.Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("That file is not a picture we can read.")); i.src = url; });
    const k = Math.min(1, 1200 / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", 0.82).split(",")[1];
    return { mime: "image/jpeg", data };
  } finally { URL.revokeObjectURL(url); }
}

const BUNDLED_PACKAGES = catalogue.packages.map((p) => ({ ...p }));

/* ───────────────────────────── website packages ───────────────────────────── */

type PkgForm = { image: string; id: string; name: string; category: string; blurb: string; price: string; badge: string; photo: string; events: string; inclusions: string; addOns: string[] };

const toText = (p: PackageConcept) =>
  (p.groups?.length ? p.groups : p.included?.length ? [{ title: "What's included", items: p.included }] : [])
    .map((g) => `# ${g.title}\n${g.items.join("\n")}`).join("\n");
const fromText = (t: string) => {
  const groups: { title: string; items: string[] }[] = [];
  for (const raw of t.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { groups.push({ title: line.replace(/^#+\s*/, "") || "What's included", items: [] }); continue; }
    if (!groups.length) groups.push({ title: "What's included", items: [] });
    groups[groups.length - 1].items.push(line);
  }
  return groups.filter((g) => g.items.length);
};
const toForm = (p: PackageConcept): PkgForm => ({ image: p.image || "", id: p.id, name: p.name, category: p.category, blurb: p.blurb, price: p.startingPrice == null ? "" : String(p.startingPrice), badge: p.badge || "", photo: p.photo, events: p.events.join(", "), inclusions: toText(p), addOns: p.addOns || [] });
const fromForm = (f: PkgForm): PackageConcept => ({
  id: f.id, name: f.name.trim(), category: f.category.trim() || "Other", blurb: f.blurb.trim(),
  events: f.events.split(",").map((x) => x.trim().toLowerCase().replace(/\s+/g, "-")).filter(Boolean), photo: f.photo.trim(), ...(f.image ? { image: f.image } : {}),
  startingPrice: f.price.trim() === "" ? null : Number(f.price.replace(/[,\s₹]/g, "")),
  groups: fromText(f.inclusions), addOns: f.addOns, ...(f.badge.trim() ? { badge: f.badge.trim() } : {}),
});

export function PackagesTab({ token, packages, onSaved }: { token: string; packages: PackageConcept[]; onSaved: (l: PackageConcept[]) => void }) {
  const [rows, setRows] = useState<PkgForm[]>(() => packages.map(toForm));
  const [sel, setSel] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const cur = rows[sel];
  const [upBusy, setUpBusy] = useState(false);
  const [upErr, setUpErr] = useState("");
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUpBusy(true); setUpErr("");
    try { const img = await shrink(file); const r = await uploadImage(token, img); edit({ image: r.url }); } catch (x) { setUpErr((x as Error).message); } finally { setUpBusy(false); }
  };
  const edit = (patch: Partial<PkgForm>) => { setRows((r) => r.map((x, i) => (i === sel ? { ...x, ...patch } : x))); setDirty(true); setMsg(""); };
  const add = () => { setRows((r) => [...r, { image: "", id: `new-package-${r.length + 1}`, name: "", category: "Wedding", blurb: "", price: "", badge: "", photo: PORTFOLIO_PHOTO_IDS[0], events: "", inclusions: "# What's included\n", addOns: [] }]); setSel(rows.length); setDirty(true); };
  const dup = () => { if (!cur) return; setRows((r) => [...r, { ...cur, id: `${cur.id}-copy`, name: `${cur.name} (copy)` }]); setSel(rows.length); setDirty(true); };
  const del = () => { if (!cur) return; setRows((r) => r.filter((_, i) => i !== sel)); setSel(0); setDirty(true); };
  const move = (d: -1 | 1) => { const j = sel + d; if (j < 0 || j >= rows.length) return; setRows((r) => { const n = r.slice(); [n[sel], n[j]] = [n[j], n[sel]]; return n; }); setSel(j); setDirty(true); };
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const body = rows.map(fromForm);
      const r = await saveCatalog(token, "packages", body);
      onSaved(r.data as PackageConcept[]); setRows((r.data as PackageConcept[]).map(toForm)); setDirty(false); setMsg("Saved — the website now shows these packages.");
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[320px_1fr]" data-testid="admin-packages">
      <div>
        <ul className="divide-y divide-line border-y border-line" data-testid="admin-pkg-list">
          {rows.map((p, i) => (
            <li key={i}><button type="button" onClick={() => setSel(i)} aria-current={sel === i} className={`flex w-full items-center justify-between gap-3 px-2 py-3 text-left hover:bg-ink/[0.03] ${sel === i ? "bg-ink/[0.04]" : ""}`}>
              <span className="min-w-0"><span className="block truncate font-display text-[1.1rem]">{p.name || "Untitled package"}</span><span className="block text-[12px] text-mute">{p.category}</span></span>
              <span className="shrink-0 text-[13px]">{p.price ? inr(Number(p.price.replace(/[,\s]/g, "")) || 0) : "Quote"}</span>
            </button></li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="btn-primary !min-h-[40px] !px-4" onClick={add} data-testid="admin-pkg-add"><Plus className="mr-1 inline h-4 w-4" aria-hidden />New package</button>
          <button type="button" className="btn-ghost !min-h-[40px] !px-4" onClick={() => { setRows(BUNDLED_PACKAGES.map(toForm)); setSel(0); setDirty(true); }}>Reset to original</button>
        </div>
      </div>
      <div>
        {cur ? (
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }} data-testid="admin-pkg-form">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="pk-name" className="label">Package name</label><input id="pk-name" className="field-box mt-2" value={cur.name} onChange={(e) => edit({ name: e.target.value })} /></div>
              <div><label htmlFor="pk-cat" className="label">Category</label><input id="pk-cat" className="field-box mt-2" value={cur.category} onChange={(e) => edit({ category: e.target.value })} placeholder="Wedding, Baby Shower…" /></div>
              <div><label htmlFor="pk-price" className="label">Price (₹) — empty means “Request a Custom Quote”</label><input id="pk-price" className="field-box mt-2" inputMode="decimal" value={cur.price} onChange={(e) => edit({ price: e.target.value })} /></div>
              <div><label htmlFor="pk-badge" className="label">Badge (optional)</label><input id="pk-badge" className="field-box mt-2" value={cur.badge} onChange={(e) => edit({ badge: e.target.value })} placeholder="Mega Sale" /></div>
            </div>
            <div><label htmlFor="pk-blurb" className="label">Short description</label><textarea id="pk-blurb" className="field-box mt-2 min-h-[70px]" maxLength={240} value={cur.blurb} onChange={(e) => edit({ blurb: e.target.value })} /></div>
            <div><label htmlFor="pk-inc" className="label">Inclusions — one per line; start a line with # for a group heading</label><textarea id="pk-inc" className="field-box mt-2 min-h-[170px] font-mono text-[13px]" value={cur.inclusions} onChange={(e) => edit({ inclusions: e.target.value })} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2" data-testid="admin-pkg-image">
                <span className="label">Card picture</span>
                <div className="mt-2 flex flex-wrap items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cur.image || `/portfolio/bcp-ig-${cur.photo}.webp`} alt="" className="h-24 w-32 rounded-[4px] border border-line object-cover" data-testid="admin-pkg-preview" />
                  <div className="grid gap-2">
                    <label className="btn-ghost !min-h-[44px] cursor-pointer !px-4">
                      {upBusy ? "Uploading…" : cur.image ? "Replace picture" : "Upload picture"}
                      <input type="file" accept="image/*" className="sr-only" aria-label="Upload package picture" data-testid="admin-pkg-file" disabled={upBusy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {cur.image && <button type="button" className="link-line w-fit text-[13px]" onClick={() => edit({ image: "" })}>Remove uploaded picture</button>}
                    {upErr && <p role="alert" className="text-[13px] text-flame-strong">{upErr}</p>}
                  </div>
                </div>
                <details className="mt-3 text-[13px]"><summary className="cursor-pointer text-mute">…or choose one of our portfolio photos</summary>
                  <div className="mt-3 grid max-h-64 grid-cols-4 gap-2 overflow-auto sm:grid-cols-6">
                    {PORTFOLIO_PHOTO_IDS.map((id) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <button key={id} type="button" aria-label={`Use portfolio photo ${id}`} onClick={() => edit({ photo: id, image: "" })} className={`overflow-hidden rounded-[4px] border ${!cur.image && cur.photo === id ? "border-ink" : "border-line"}`}><img src={`/portfolio/bcp-ig-${id}.webp`} alt="" loading="lazy" className="aspect-square w-full object-cover" /></button>
                    ))}
                  </div>
                </details>
              </div>
              <div><label htmlFor="pk-events" className="label">Events pre-selected for “Customize” (comma separated)</label><input id="pk-events" className="field-box mt-2" value={cur.events} onChange={(e) => edit({ events: e.target.value })} placeholder="wedding, engagement" /></div>
            </div>
            <div className="flex flex-wrap gap-3 text-[13px]">
              <button type="button" className="link-line" onClick={() => move(-1)}>Move up</button>
              <button type="button" className="link-line" onClick={() => move(1)}>Move down</button>
              <button type="button" className="link-line" onClick={dup}>Duplicate</button>
              <button type="button" className="link-line text-flame-strong" onClick={del} data-testid="admin-pkg-delete">Delete</button>
            </div>
            <div className="flex items-center gap-4">
              <button type="submit" className="btn-primary" disabled={busy || !dirty} data-testid="admin-pkg-save">{busy ? "Saving…" : "Save to website"}</button>
              {msg && <p role="status" className="text-[14px] text-mute" data-testid="admin-pkg-msg">{msg}</p>}
              {err && <p role="alert" className="text-[14px] text-flame-strong">{err}</p>}
            </div>
          </form>
        ) : (
          <div className="grid gap-4"><p className="text-mute">No packages. Add one, or reset to the original list.</p>
            {dirty && <button type="button" className="btn-primary w-fit" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save to website"}</button>}</div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── admin-only item prices ───────────────────────────── */

export function PricesTab({ token, prices, onSaved }: { token: string; prices: ItemPrice[]; onSaved: (l: ItemPrice[]) => void }) {
  const [rows, setRows] = useState<(ItemPrice & { priceText: string })[]>(() => prices.map((p) => ({ ...p, priceText: String(p.price) })));
  const [q, setQ] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const cats = useMemo(() => Array.from(new Set(rows.map((r) => r.category))), [rows]);
  const edit = (i: number, patch: Partial<ItemPrice & { priceText: string }>) => { setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); setMsg(""); };
  const add = (category: string) => { setRows((r) => [...r, { id: "", category, name: "", price: 0, unit: "", priceText: "" }]); setDirty(true); };
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await saveCatalog(token, "prices", rows.map(({ priceText, ...p }) => ({ ...p, price: Number(priceText.replace(/[,\s₹]/g, "")) })) as ItemPrice[]);
      const saved = r.data as ItemPrice[]; onSaved(saved); setRows(saved.map((p) => ({ ...p, priceText: String(p.price) }))); setDirty(false); setMsg("Saved — available in the order form.");
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const s = q.trim().toLowerCase();
  return (
    <div className="mt-8" data-testid="admin-prices">
      <p className="text-[14px] text-mute">Internal rates — only you can see this list. Use it in an order with “Add item from price list”.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input aria-label="Search items" className="field-box !h-11 w-full max-w-[280px]" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn-primary" onClick={save} disabled={busy || !dirty} data-testid="admin-prices-save">{busy ? "Saving…" : "Save prices"}</button>
        {msg && <p role="status" className="text-[14px] text-mute" data-testid="admin-prices-msg">{msg}</p>}
        {err && <p role="alert" className="text-[14px] text-flame-strong">{err}</p>}
      </div>
      {cats.map((c) => {
        const items = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.category === c && (!s || `${r.name} ${r.unit} ${r.category}`.toLowerCase().includes(s)));
        if (!items.length && s) return null;
        return (
          <section key={c} className="mt-8" aria-label={c}>
            <h3 className="font-display text-[1.3rem]">{c}</h3>
            <div className="mt-3 divide-y divide-line border-y border-line">
              {items.map(({ r, i }) => (
                <div key={i} className="grid grid-cols-[1fr_110px_110px_auto] items-center gap-2 py-2" data-testid="admin-price-row">
                  <input aria-label="Item name" className="field-box" value={r.name} onChange={(e) => edit(i, { name: e.target.value })} />
                  <input aria-label="Unit" className="field-box" placeholder="Unit" value={r.unit || ""} onChange={(e) => edit(i, { unit: e.target.value })} />
                  <input aria-label="Price" className="field-box" inputMode="decimal" value={r.priceText} onChange={(e) => edit(i, { priceText: e.target.value })} />
                  <button type="button" className="link-line text-[13px]" onClick={() => { setRows((x) => x.filter((_, j) => j !== i)); setDirty(true); }} aria-label={`Remove ${r.name || "item"}`}>Remove</button>
                </div>
              ))}
            </div>
            <button type="button" className="link-line mt-3 text-[13px]" onClick={() => add(c)}>+ Add item to {c}</button>
          </section>
        );
      })}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <label htmlFor="new-cat" className="label">New category</label>
        <input id="new-cat" className="field-box !h-11 max-w-[220px]" placeholder="e.g. Pendrive" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = e.currentTarget.value.trim(); if (v) { add(v); e.currentTarget.value = ""; } } }} />
        <span className="text-[12px] text-mute">Press Enter to add a first item.</span>
      </div>
    </div>
  );
}
