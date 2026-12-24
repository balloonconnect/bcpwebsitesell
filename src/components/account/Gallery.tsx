"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { ArrowUp, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Download, Expand, Heart, LayoutGrid, Link2, Loader2, Mail, MessageCircle, Monitor, Phone, Send, Share2, UserPlus, X, ZoomIn, ZoomOut } from "lucide-react";
import { site, telLink, waLink } from "@/data/catalog";
import { ApiError, fetchGallery, fmtDateTime, guestGallery, photoUrl, saveGallery, shareLink, type GalleryFile } from "@/lib/account/api";
import { downloadBlob } from "@/lib/account/documents";
import { useLang } from "@/lib/i18n";

const PART = 25; // photos per downloaded zip, so a phone never holds more than a few hundred MB at once

async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url, { credentials: "omit" });
  if (!r.ok) throw new Error("download");
  return new Uint8Array(await r.arrayBuffer());
}
const safeName = (n: string) => n.replace(/[\\/:*?"<>|]+/g, "_") || "photo.jpg";

type Dlg = "" | "contact" | "share" | "download" | "album";
export type GuestAccess = { share: string; name: string; phone: string };
const SOCIAL = 2048; // "for social media" size (longest edge, px)

function Dialog({ label, eyebrow, title, sub, onClose, children, testid }: { label: string; eyebrow: string; title: string; sub?: string; onClose: () => void; children: React.ReactNode; testid: string }) {
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-ink/50 p-3 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid={`${testid}-scrim`}>
      <div role="dialog" aria-modal="true" aria-label={label} className="relative max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-[4px] border border-line bg-paper p-6 shadow-[0_24px_60px_rgba(17,17,17,0.22)] sm:p-8" data-testid={testid}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-paper text-ink hover:bg-ink hover:text-paper" data-testid={`${testid}-close`}><X className="h-[18px] w-[18px]" aria-hidden /></button>
        <p className="eyebrow pr-12 !text-[12px]">{eyebrow}</p>
        <h2 className="mt-2 pr-12 font-display text-[1.9rem] leading-[1.1] text-ink sm:text-[2.3rem]">{title}</h2>
        {sub && <p className="mt-2 text-[15px] text-mute">{sub}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
const btnLight = "btn-ghost !px-5";
const btnDark = "btn-primary !px-5 hover:!border-brand hover:!bg-brand hover:!text-ink";

export default function Gallery({ token = "", guest, title: titleProp = "", eventType: eventProp = "", albumLinks = [], startDialog = "", onClose }: { albumLinks?: { label: string; url: string; locked?: boolean; unlockText?: string }[]; token?: string; guest?: GuestAccess; title?: string; eventType?: string; startDialog?: "" | "share"; onClose?: () => void }) {
  const { t: tr } = useLang();
  const [files, setFiles] = useState<GalleryFile[] | null>(null);
  const [album, setAlbum] = useState<{ label: string; files: GalleryFile[] } | null>(null);
  const [view, setView] = useState<"photos" | "album">("photos");
  const [error, setError] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [sentAt, setSentAt] = useState("");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "error">("");
  const [set, setSet] = useState("");
  const [sort, setSort] = useState<"" | "az" | "za">("");
    const [open, setOpen] = useState(-1);
    useEffect(() => { setZoom(1); }, [open]);
  const [busy, setBusy] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  const [dlg, setDlg] = useState<Dlg>(startDialog);
  const [title, setTitle] = useState(titleProp);
  const [eventType, setEventType] = useState(eventProp);
  const [share, setShare] = useState(guest?.share || "");
  const [viewerMenu, setViewerMenu] = useState(false);
  const [dlSize, setDlSize] = useState<"original" | "social">("original");
  const [dlScope, setDlScope] = useState<"all" | "picks">("all");
  const isGuest = !!guest;
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const shareUrl = `${typeof window !== "undefined" ? window.location.origin : site.url}/gallery/${share ? `?g=${share}` : ""}`;
  const loaded = useRef(false);
  const dirty = useRef(false);

  useEffect(() => {
    let live = true;
    const load = guest
      ? guestGallery(guest.share, guest.name, guest.phone).then((d) => { if (!live) return; setFiles(d.files); setTitle(d.title); setEventType(d.eventType); })
      : fetchGallery(token).then((d) => { if (!live) return; setFiles(d.files); setAlbum(d.album && d.album.files.length ? d.album : null); setPicks(d.picks); setSentAt(d.sentAt); loaded.current = true; });
    load.catch((e) => { if (live) setError((e as ApiError).message); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // the friends-and-family link (guests already have it from the address)
  useEffect(() => {
    if (guest || share || !token) return;
    let live = true;
    shareLink(token).then((d) => { if (live) setShare(d.share); }).catch(() => undefined);
    return () => { live = false; };
  }, [guest, share, token]);

  // lock page scroll behind the gallery
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  // favourites are saved automatically a moment after each change
  useEffect(() => {
    if (!loaded.current || !dirty.current) return;
    setSaveState("saving");
    const id = window.setTimeout(() => { saveGallery(token, picks).then(() => { dirty.current = false; setSaveState("saved"); }).catch(() => setSaveState("error")); }, 700);
    return () => window.clearTimeout(id);
  }, [picks, token]);

  const pickSet = useMemo(() => new Set(picks), [picks]);
  const sets = useMemo(() => Array.from(new Set((files || []).map((f) => f.set))), [files]);
  const shown = useMemo(() => {
    const list = view === "album" ? (album?.files || []) : (files || []).filter((f) => (!set || f.set === set));
    if (!sort) return list;
    const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
    return [...list].sort((a, b) => (sort === "az" ? cmp(a.name, b.name) : cmp(b.name, a.name)));
  }, [files, album, view, set, sort]);
  const canPick = !isGuest && view === "photos";
  const toggle = useCallback((id: string) => { dirty.current = true; setNote(""); setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); }, []);

  const sendSelection = async () => {
    setSending(true); setNote("");
    try { const r = await saveGallery(token, picks, true); dirty.current = false; setSentAt(r.sentAt); setNote(tr("Sent to the studio. You can still change your selection and send it again.")); }
    catch (e) { setNote((e as Error).message); } finally { setSending(false); }
  };

  const saveOne = async (f: GalleryFile, size: number | "full" = "full") => {
    setViewerMenu(false);
    setBusy(f.id);
    const name = size === "full" ? safeName(f.name) : safeName(f.name).replace(/(\.[^.]*)?$/, `-social$1`);
    try { downloadBlob(new Blob([await fetchBytes(photoUrl(f, size)) as BlobPart], { type: "image/jpeg" }), name); }
    catch { window.open(photoUrl(f, size), "_blank", "noopener"); }
    setBusy("");
  };

  const zipParts = async (list: GalleryFile[], label: string, size: number | "full" = "full") => {
    const { zipSync } = await import("fflate");
    const parts = Math.ceil(list.length / PART);
    try {
      for (let p = 0; p < parts; p++) {
        const chunk = list.slice(p * PART, (p + 1) * PART);
        const entries: Record<string, Uint8Array> = {};
        let n = 0;
        for (const f of chunk) {
          setBusy(`${tr("Preparing")} ${label} ${parts > 1 ? `(${p + 1}/${parts}) ` : ""}${++n}/${chunk.length}`);
          let name = safeName(f.name); if (entries[name]) name = `${f.id.slice(0, 4)}-${name}`;
          entries[name] = await fetchBytes(photoUrl(f, size));
        }
        downloadBlob(new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: "application/zip" }), `${label.replace(/\s+/g, "-")}${parts > 1 ? `-part-${p + 1}` : ""}.zip`);
        await new Promise((r) => setTimeout(r, 400));
      }
      setNote(parts > 1 ? tr("Your photos are downloading in several parts — allow multiple downloads if your phone asks.") : tr("Your photos are downloading."));
    } catch { setNote(tr("A download failed. Please check your connection and try again, or save photos one by one.")); }
    setBusy("");
  };

  // keyboard + swipe in the viewer
  const touchX = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (dlg) setDlg(""); else if (viewerMenu) setViewerMenu(false); else if (open >= 0) setOpen(-1); else onClose?.(); }
      if (open >= 0 && e.key === "ArrowRight") setOpen((i) => Math.min(shown.length - 1, i + 1));
      if (open >= 0 && e.key === "ArrowLeft") setOpen((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dlg, viewerMenu, shown.length, onClose]);

  const cur = open >= 0 ? shown[open] : null;
  const selected = (files || []).filter((f) => pickSet.has(f.id));
  const eventWord = eventType.trim();

  useEffect(() => { if (dlg !== "share") return; QRCode.toDataURL(shareUrl, { margin: 1, width: 240, color: { dark: "#111111", light: "#ffffff" } }).then(setQr).catch(() => setQr("")); }, [dlg, shareUrl]);

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(shareUrl); } catch { const i = document.createElement("input"); i.value = shareUrl; document.body.appendChild(i); i.select(); document.execCommand("copy"); i.remove(); }
    setCopied(true); window.setTimeout(() => setCopied(false), 2000);
  };
  const saveContact = () => {
    const v = ["BEGIN:VCARD", "VERSION:3.0", `FN:${site.artist}`, `ORG:${site.artist}`, "TITLE:Photography", `TEL;TYPE=CELL:${site.phone.replace(/\s/g, "")}`, `EMAIL:${site.email}`, `URL:${site.instagram}`, "END:VCARD"].join("\r\n");
    downloadBlob(new Blob([v], { type: "text/vcard" }), "Balloon-Connect-Photography.vcf");
  };
  const startDownload = async () => {
    const list = dlScope === "picks" ? selected : shown;
    setDlg("");
    await zipParts(list, dlScope === "picks" ? tr("Album selection") : tr("All photos"), dlSize === "social" ? SOCIAL : "full");
  };
  const logo = <Image src="/brand/bcp-logo-96.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0" />;
  const pad = "mx-auto w-full max-w-[1100px] px-5 sm:px-8";

  // on a phone only the count / buttons row stays pinned; sort and filters scroll away so the photos keep the screen
  const [wide, setWide] = useState(true);
  useEffect(() => { const m = window.matchMedia("(min-width: 640px)"); const f = () => setWide(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  // photos run left to right, row by row: photo 1, 2, 3 across the first row, then the next row
  const [cols, setCols] = useState(4);
  useEffect(() => {
    const f = () => setCols(window.innerWidth >= 1280 ? 4 : window.innerWidth >= 768 ? 3 : 2);
    f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f);
  }, []);
  const controls = (fl: NonNullable<typeof files>) => {
    const files = fl;
    return (
    <>
            {(note || busy) && <p role="status" className="mt-3 border border-line bg-bone px-4 py-3 text-[13px]" data-testid="gallery-note">{busy || note}</p>}

            {album && (
              <div role="tablist" aria-label={tr("Gallery sections")} className="mt-6 flex gap-2" data-testid="gallery-views">
                {([["photos", tr("Photos"), files.length], ["album", album.label && /review/i.test(album.label) ? album.label : tr("Album review"), album.files.length]] as const).map(([id, label, n]) => (
                  <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setView(id); setSet(""); }} className={`inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border px-5 text-[13px] uppercase tracking-label transition-colors duration-300 ${view === id ? "border-ink bg-ink text-paper" : "border-ink text-ink hover:bg-ink hover:text-paper"}`} data-testid={`gallery-view-${id}`}>{label} <span className={view === id ? "text-paper/60" : "text-mute"}>{n}</span></button>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2 text-[12px] uppercase tracking-label" role="group" aria-label={tr("Sort photos")} data-testid="gallery-sort">
              <span className="mr-1 text-mute">{tr("Sort by name")}</span>
              {([["", tr("Original")], ["az", "A → Z"], ["za", "Z → A"]] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)} className={`inline-flex min-h-[40px] items-center rounded-full border px-4 transition-colors duration-300 ${sort === id ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink"}`} data-testid={`gallery-sort-${id || "orig"}`}>{label}</button>
              ))}
            </div>

            {view === "photos" && sets.length > 1 && (
              <div role="tablist" aria-label={tr("Filter by type")} className="no-scrollbar -mx-[var(--gutter)] mt-3 flex gap-2 overflow-x-auto px-[var(--gutter)] pb-1" data-testid="gallery-filters">
                {[["", tr("All")], ...sets.filter(Boolean).map((x) => [x, x])].map(([id, label]) => {
                  const n = id ? files.filter((f) => f.set === id).length : files.length;
                  return (
                    <button key={id} type="button" role="tab" aria-selected={set === id} onClick={() => setSet(id)} className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 text-[12px] uppercase tracking-label transition-colors duration-300 ${set === id ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink"}`}>{label} <span className={set === id ? "text-paper/60" : "text-mute"}>{n}</span></button>
                  );
                })}
              </div>
            )}

    </>
    );
  };

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-paper text-ink" role="dialog" aria-modal="true" aria-label={tr("Your photo gallery")} data-testid="gallery">
      <div ref={top} />
      <header className={`${pad} flex items-center justify-between gap-3 py-5`}>
        <div className="flex min-w-0 items-center gap-3">
          {logo}
          <p className="truncate font-display text-[1.25rem] leading-tight sm:text-[1.5rem]">{site.artist}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className={`${btnLight} hidden sm:inline-flex`} onClick={() => setDlg("contact")} data-testid="gallery-contact"><MessageCircle className="h-[18px] w-[18px]" aria-hidden /> {tr("Contact studio")}</button>
          {onClose && <button type="button" onClick={onClose} aria-label={tr("Close gallery")} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:bg-ink hover:text-paper" data-testid="gallery-close"><X className="h-5 w-5" aria-hidden /></button>}
        </div>
      </header>

      {error && <p role="alert" className={`${pad} py-6 text-[14px] text-flame-strong`} data-testid="gallery-error">{error}</p>}
      {!files && !error && <p className={`${pad} flex items-center gap-3 py-8 text-mute`}><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr("Loading your photos…")}</p>}

      {files && (
        <>
          <section className={`${pad} pt-4`} aria-label={title}>
            <nav className="eyebrow flex items-center gap-2" data-testid="gallery-crumb">
              <span>{tr("Your gallery")}</span><span>/</span><span className="text-ink">{eventWord || title}</span>
            </nav>
            <header className="mt-6 grid items-end gap-6 border-b border-line pb-10 md:grid-cols-[1fr_minmax(0,46ch)]" data-testid="gallery-hero">
              <div>
                <p className="text-[13px] tracking-label text-brand">{files.length} {tr("photos")}</p>
                <h1 className="display-l mt-3 font-display">{title}</h1>
              </div>
              <p className="text-[15px] leading-relaxed text-mute">{tr("Browse your photos, add favourites to your album selection and download them in original or social media size.")}</p>
            </header>
          </section>

          <section ref={grid} className={`${pad} pb-12 pt-8`} aria-label={tr("Photos")}>
            <div className="sticky top-0 z-10 -mx-[var(--gutter)] border-b border-line bg-paper/95 px-[var(--gutter)] pb-3 pt-3 backdrop-blur" data-testid="gallery-sticky">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <p className="flex items-center gap-2 text-[14px] font-semibold"><LayoutGrid className="h-4 w-4" aria-hidden /> <span data-testid="gallery-count">{shown.length} {tr("photos")}{saveState === "saving" ? ` · ${tr("Saving…")}` : saveState === "saved" ? ` · ${tr("Selection saved")}` : saveState === "error" ? ` · ${tr("Could not save")}` : ""}</span></p>
              <div className="flex flex-wrap gap-2.5" data-testid="gallery-actions">
                {canPick && <button type="button" className={btnLight} onClick={() => setDlg("album")} data-testid="gallery-selection"><Heart className={`h-[18px] w-[18px] ${picks.length ? "fill-flame-strong text-flame-strong" : ""}`} aria-hidden /> {tr("Album selection")} <span className="font-normal text-mute">{picks.length}</span></button>}
                {albumLinks.map((l, i) => l.locked || !l.url
                  ? <span key={i} className={`${btnLight} opacity-60`} data-testid="gallery-album-review-locked"><BookOpen className="h-[18px] w-[18px]" aria-hidden /> {tr("Album review")} · {tr("Unlocks after")} {l.unlockText}</span>
                  : <a key={i} className={btnLight} href={l.url} target="_blank" rel="noopener noreferrer" data-testid="gallery-album-review"><BookOpen className="h-[18px] w-[18px]" aria-hidden /> {l.label && /review/i.test(l.label) ? l.label : tr("Album review")}</a>)}
                <button type="button" className={btnLight} onClick={() => setDlg("share")} data-testid="gallery-share"><Share2 className="h-[18px] w-[18px]" aria-hidden /> {tr("Share")}</button>
                <button type="button" className={btnDark} onClick={() => setDlg("download")} disabled={!!busy} data-testid="gallery-download"><Download className="h-[18px] w-[18px]" aria-hidden /> {tr("Download files")} <ChevronDown className="h-3.5 w-3.5" aria-hidden /></button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[14px]">
              {canPick && <p className="font-medium text-mute" data-testid="gallery-selected">{picks.length} {tr("selected")}{sentAt ? <span className="ml-2 text-[12px]">· {tr("Sent to studio")} {fmtDateTime(sentAt)}</span> : null}</p>}
            </div>
            {wide && controls(files)}
            </div>

            {!wide && <div className="pt-1">{controls(files)}</div>}

            <div className="mt-5" data-testid="gallery-grid">
              {shown.length === 0 ? <p className="py-10 text-center text-mute">{tr("No photos here yet.")}</p> : (
                <div className="flex items-start gap-2 sm:gap-3" data-testid="gallery-cols">
                  {Array.from({ length: cols }, (_, c) => (
                  <ul key={c} className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3">
                  {shown.map((f, i) => (i % cols === c ? { f, i } : null)).filter(Boolean).map((it) => {
                    const { f, i } = it as { f: (typeof shown)[number]; i: number };
                    const ar = f.w && f.h ? f.w / f.h : 1.5;
                    return (
                      <li key={f.id} className="group relative block w-full overflow-hidden rounded-[4px] bg-bone" style={{ aspectRatio: `${ar}` }}>
                        <button type="button" onClick={() => setOpen(i)} className="block h-full w-full" aria-label={`${tr("Open photo")} ${f.name}`} data-testid="gallery-photo">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {f.t && <img src={photoUrl(f, 640)} alt={f.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-[1s] ease-soft group-hover:scale-[1.04]" />}
                          <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-500 group-hover:bg-black/20" />
                          <span className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] uppercase tracking-label text-white opacity-0 transition-opacity duration-500 group-hover:opacity-100">{f.set || tr("Photo")}<Expand className="h-4 w-4" aria-hidden /></span>
                        </button>
                        {canPick && (
                          <button type="button" onClick={() => toggle(f.id)} aria-pressed={pickSet.has(f.id)} aria-label={`${pickSet.has(f.id) ? tr("Remove from album selection") : tr("Add to album selection")} ${f.name}`} className={`absolute right-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-white/90 shadow transition-opacity ${pickSet.has(f.id) ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"}`} data-testid="gallery-heart">
                            <Heart className={`h-5 w-5 ${pickSet.has(f.id) ? "fill-flame-strong text-flame-strong" : "text-ink"}`} aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                  </ul>
                  ))}
                </div>
              )}
            </div>
          </section>

          <footer className="border-t border-line bg-bone">
            <div className={`${pad} flex items-center justify-between gap-3 py-6`}>
              <div className="flex min-w-0 items-center gap-3">
                <Image src="/brand/bcp-logo-96.png" alt="" width={28} height={28} className="h-7 w-7" />
                <p className="truncate font-display text-[1.2rem]">{site.artist}</p>
              </div>
              <button type="button" className={btnLight} onClick={() => top.current?.scrollIntoView({ behavior: "smooth" })}><ArrowUp className="h-[18px] w-[18px]" aria-hidden /> <span className="hidden sm:inline">{tr("Back to top")}</span><span className="sm:hidden">{tr("Top")}</span></button>
            </div>
            <div className={`${pad} pb-28 sm:hidden`}><button type="button" className={`${btnLight} w-full`} onClick={() => setDlg("contact")} data-testid="gallery-contact-m"><MessageCircle className="h-[18px] w-[18px]" aria-hidden /> {tr("Contact studio")}</button></div>
          </footer>
        </>
      )}

      {dlg === "contact" && (
        <Dialog testid="gallery-dlg-contact" label={tr("Contact studio")} eyebrow={tr("Contact the studio")} title={site.artist} sub={tr("Photography by Vignesh Kannan")} onClose={() => setDlg("")}>
          <div className="grid gap-3 border border-line bg-bone p-4 text-[15px]">
            <a className="flex items-center gap-3" href={telLink}><Phone className="h-[17px] w-[17px]" aria-hidden /> {site.phone}</a>
            <a className="flex items-center gap-3 break-all" href={`mailto:${site.email}`}><Mail className="h-[17px] w-[17px] shrink-0" aria-hidden /> {site.email}</a>
          </div>
          <p className="label mb-3 mt-6">{tr("Message the studio")}</p>
          <div className="grid grid-cols-2 gap-2.5">
            <a className={btnLight} href={waLink(`Hi Balloon Connect Photography, about our gallery: ${title}`)} target="_blank" rel="noreferrer"><MessageCircle className="h-[17px] w-[17px]" aria-hidden /> WhatsApp</a>
            <a className={btnLight} href={site.instagram} target="_blank" rel="noreferrer"><Send className="h-[17px] w-[17px]" aria-hidden /> Instagram</a>
          </div>
          <button type="button" className={`${btnDark} mt-6 w-full`} onClick={saveContact}><UserPlus className="h-[17px] w-[17px]" aria-hidden /> {tr("Save contact")}</button>
        </Dialog>
      )}

      {dlg === "share" && (
        <Dialog testid="gallery-dlg-share" label={tr("Share gallery")} eyebrow={title} title={tr("Share gallery")} sub={tr("Send this link to friends and relatives. They enter their name and mobile number and the gallery opens.")} onClose={() => setDlg("")}>
          <button type="button" className={`${btnDark} w-full`} onClick={copyLink} disabled={!isGuest && !share} data-testid="gallery-copy-link"><Link2 className="h-[17px] w-[17px]" aria-hidden /> {copied ? tr("Link copied") : tr("Copy link")}</button>
          <div className="mt-4 flex items-center gap-5 border border-line bg-bone p-4">
            <div className="grid h-[132px] w-[132px] shrink-0 place-items-center bg-white">{qr && /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt={tr("QR code for the gallery link")} className="h-[112px] w-[112px]" data-testid="gallery-qr" />}</div>
            <div><p className="font-semibold">{tr("Open on another device")}</p><p className="mt-1 text-[14px] text-mute">{tr("Scan with your phone camera.")}</p></div>
          </div>
        </Dialog>
      )}

      {dlg === "download" && (
        <Dialog testid="gallery-dlg-download" label={tr("Download files")} eyebrow={title} title={tr("Download files")} sub={tr("Choose a size for your photos.")} onClose={() => setDlg("")}>
          <p className="label mb-2">{tr("Select size")}</p>
          <div role="radiogroup" aria-label={tr("Select size")} className="grid gap-2.5">
            {([["original", tr("Original size"), tr("Full quality")], ["social", tr("For social media"), `${SOCIAL}px`]] as const).map(([id, label, hint]) => (
              <button key={id} type="button" role="radio" aria-checked={dlSize === id} onClick={() => setDlSize(id)} className={`flex items-center gap-3 rounded-[4px] border px-4 py-4 text-left ${dlSize === id ? "border-ink bg-bone" : "border-line"}`} data-testid={`gallery-size-${id}`}>
                <span className={`grid h-[19px] w-[19px] place-items-center rounded-full border-2 ${dlSize === id ? "border-ink" : "border-mute"}`}>{dlSize === id && <span className="h-[9px] w-[9px] rounded-full bg-ink" />}</span>
                <span className="font-semibold">{label}</span><span className="ml-auto text-[13px] text-mute">{hint}</span>
              </button>
            ))}
          </div>
          <p className="label mb-2 mt-6">{tr("Which photos")}</p>
          <div role="radiogroup" aria-label={tr("Which photos")} className="grid gap-2.5 sm:grid-cols-2">
            <button type="button" role="radio" aria-checked={dlScope === "all"} onClick={() => setDlScope("all")} className={`rounded-[4px] border px-4 py-3 text-left ${dlScope === "all" ? "border-ink bg-bone" : "border-line"}`} data-testid="gallery-download-all"><span className="font-semibold">{tr("All photos")}</span><span className="block text-[13px] text-mute">{shown.length} {tr("files")}</span></button>
            {!isGuest && <button type="button" role="radio" aria-checked={dlScope === "picks"} disabled={!picks.length} onClick={() => setDlScope("picks")} className={`rounded-[4px] border px-4 py-3 text-left disabled:opacity-50 ${dlScope === "picks" ? "border-ink bg-bone" : "border-line"}`} data-testid="gallery-download-selected"><span className="font-semibold">{tr("Album selection")}</span><span className="block text-[13px] text-mute">{picks.length} {tr("files")}</span></button>}
          </div>
          <hr className="my-6 border-line" />
          <button type="button" className={`${btnDark} w-full`} disabled={!!busy || (dlScope === "picks" && !picks.length)} onClick={startDownload} data-testid="gallery-download-go"><Monitor className="h-[17px] w-[17px]" aria-hidden /> {tr("Download to my device")}</button>
        </Dialog>
      )}

      {canPick && !dlg && open < 0 && picks.length > 0 && (
        <button type="button" onClick={() => setDlg("album")} className="fixed bottom-5 right-4 z-20 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-flame-strong px-6 text-[13px] font-semibold uppercase tracking-label text-white shadow-xl transition-transform duration-300 hover:scale-[1.03] sm:right-8" style={{ marginBottom: "env(safe-area-inset-bottom)" }} data-testid="gallery-fab">
          <Heart className="h-[18px] w-[18px] fill-white" aria-hidden /> {tr("Album selection")} · {picks.length}
          <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-[11px]"><Send className="h-3.5 w-3.5" aria-hidden /> {sentAt ? tr("Send again") : tr("Send to studio")}</span>
        </button>
      )}

      {dlg === "album" && !isGuest && (
        <Dialog testid="gallery-dlg-album" label={tr("Album selection")} eyebrow={title} title={tr("Album selection")} sub={`${picks.length} ${tr("selected")}${sentAt ? ` · ${tr("Sent to studio")} ${fmtDateTime(sentAt)}` : ""}`} onClose={() => setDlg("")}>
          <p className="text-[15px] text-mute">{tr("Tap the heart on the photos you want in your album. Send your selection to the studio to start the album design — you can still change it and send it again.")}</p>
          {selected.length > 0 ? (
            <ul className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3" data-testid="gallery-album-list">
              {selected.map((f) => (
                <li key={f.id} className="relative aspect-square overflow-hidden rounded-[4px] bg-bone">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.t && <img src={photoUrl(f, 320)} alt={f.name} referrerPolicy="no-referrer" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
                  <button type="button" onClick={() => toggle(f.id)} aria-label={`${tr("Remove from album selection")} ${f.name}`} className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-white/95 shadow" data-testid="gallery-album-remove"><X className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 border border-line bg-bone p-4 text-[14px]">{tr("You haven't selected any photos yet. Tap the heart on a photo to select it.")}</p>}
          <button type="button" className={`${btnDark} mt-6 w-full`} disabled={!picks.length || sending} onClick={sendSelection} data-testid="gallery-send">{sending ? tr("Sending…") : sentAt ? tr("Send again") : tr("Send to studio for album design")}</button>
          {note && <p role="status" className="mt-3 text-[13px] text-mute">{note}</p>}
        </Dialog>
      )}

      {cur && (
        <div className="fixed inset-0 z-30 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={cur.name} data-testid="gallery-viewer"
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touchX.current; if (zoom === 1 && Math.abs(dx) > 60) setOpen((i) => Math.max(0, Math.min(shown.length - 1, i + (dx < 0 ? 1 : -1)))); }}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
            <span className="truncate" data-testid="gallery-viewer-title">{cur.name} · {open + 1} / {shown.length}</span>
            <button type="button" onClick={() => setOpen(-1)} aria-label={tr("Close photo")} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10" data-testid="gallery-viewer-close"><X className="h-5 w-5" aria-hidden /></button>
          </div>
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-0 flex overflow-auto" style={{ touchAction: zoom > 1 ? "pan-x pan-y" : "pan-y" }} data-testid="gallery-viewer-pane">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={cur.id} src={photoUrl(cur, zoom > 1 ? 2400 : 1600)} alt={cur.name} referrerPolicy="no-referrer" draggable={false}
                onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2.5))}
                className={`m-auto select-none ${zoom > 1 ? "max-w-none shrink-0 cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}`}
                style={zoom > 1 ? { width: `${zoom * 100}%`, height: "auto" } : undefined} data-testid="gallery-viewer-img" />
            </div>
            <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/60 p-1 text-white backdrop-blur" data-testid="gallery-viewer-zoom">
              <button type="button" onClick={() => setZoom((z) => Math.max(1, +(z - 0.75).toFixed(2)))} disabled={zoom <= 1} aria-label={tr("Zoom out")} className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/15 disabled:opacity-40" data-testid="gallery-zoom-out"><ZoomOut className="h-5 w-5" aria-hidden /></button>
              <span className="w-12 text-center text-[12px] tabular-nums" data-testid="gallery-zoom-level">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(5, +(z + 0.75).toFixed(2)))} disabled={zoom >= 5} aria-label={tr("Zoom in")} className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/15 disabled:opacity-40" data-testid="gallery-zoom-in"><ZoomIn className="h-5 w-5" aria-hidden /></button>
            </div>
            {open > 0 && zoom === 1 && <button type="button" onClick={() => setOpen(open - 1)} aria-label={tr("Previous photo")} className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/15"><ChevronLeft className="h-6 w-6" aria-hidden /></button>}
            {open < shown.length - 1 && zoom === 1 && <button type="button" onClick={() => setOpen(open + 1)} aria-label={tr("Next photo")} className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/15" data-testid="gallery-next"><ChevronRight className="h-6 w-6" aria-hidden /></button>}
          </div>
          <div className="flex items-center justify-center gap-4 px-4 py-4">
            {canPick && (
              <button type="button" onClick={() => toggle(cur.id)} aria-pressed={pickSet.has(cur.id)} className="flex h-12 items-center gap-2 rounded-full bg-white/10 px-5 text-[14px]" data-testid="gallery-viewer-heart">
                <Heart className={`h-5 w-5 ${pickSet.has(cur.id) ? "fill-flame-strong text-flame-strong" : ""}`} aria-hidden /> {pickSet.has(cur.id) ? tr("In album selection") : tr("Add to album selection")}
              </button>
            )}
            <div className="relative">
              <button type="button" disabled={busy === cur.id} onClick={() => setViewerMenu((v) => !v)} aria-expanded={viewerMenu} className="flex h-12 items-center gap-2 rounded-full bg-white/10 px-5 text-[14px]" data-testid="gallery-viewer-download">
                {busy === cur.id ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Download className="h-5 w-5" aria-hidden />} {tr("Download")} <ChevronDown className="h-4 w-4" aria-hidden />
              </button>
              {viewerMenu && (
                <div role="menu" className="absolute bottom-[calc(100%+8px)] left-1/2 z-10 w-[230px] -translate-x-1/2 overflow-hidden rounded-[8px] bg-white text-ink shadow-xl" data-testid="gallery-viewer-menu">
                  <button type="button" role="menuitem" className="block w-full px-4 py-3 text-left hover:bg-bone" onClick={() => saveOne(cur, "full")} data-testid="gallery-viewer-dl-original"><span className="block text-[14px] font-semibold">{tr("Original size")}</span><span className="block text-[12px] text-mute">{tr("Full quality")}</span></button>
                  <button type="button" role="menuitem" className="block w-full border-t border-line px-4 py-3 text-left hover:bg-bone" onClick={() => saveOne(cur, SOCIAL)} data-testid="gallery-viewer-dl-social"><span className="block text-[14px] font-semibold">{tr("For social media")}</span><span className="block text-[12px] text-mute">{SOCIAL}px</span></button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
