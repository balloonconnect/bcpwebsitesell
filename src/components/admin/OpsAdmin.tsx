"use client";

import { useEffect, useMemo, useState } from "react";
import { Phone, MessageCircle, Plus, Download, CalendarPlus } from "lucide-react";
import { inr, fmtDateTime } from "@/lib/account/api";
import {
  EMPTY_ALLOCATION, EXPENSE_CATEGORIES, STATUS_TEXT, WORK_STATUS, deleteExpense, deletePayment, getExpenses, getTeam, saveAllocation, saveExpense, saveTeam, setStage,
  type AdminOrder, type Allocation, type Expense, type TeamMember, type WorkStatus,
} from "@/lib/admin/api";

const IST = "Asia/Kolkata";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: IST });
const todayKey = () => dayKey(new Date());
const dayNum = (iso: string) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(todayKey() + "T00:00:00Z")) / 86400000);
const niceDay = (iso: string) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "No date");
const away = (iso: string) => { if (!iso) return ""; const n = dayNum(iso); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 0 ? `In ${n} days` : `${-n} days ago`; };
const waLink = (phone: string) => { const d = (phone || "").replace(/\D/g, ""); return `https://wa.me/${d.length === 10 ? "91" + d : d}`; };
/** "7 am" / "6:30 pm" → [hour, minute] in 24h, or null when the text has no clear time. */
const parseTime = (t: string): [number, number] | null => {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(t || "");
  if (!m) return null;
  let h = Number(m[1]) % 12; if (/pm/i.test(m[3])) h += 12;
  return [h, Number(m[2] || 0)];
};
const stamp = (iso: string, h: number, mi: number) => `${iso.replace(/-/g, "")}T${String(h).padStart(2, "0")}${String(mi).padStart(2, "0")}00`;
const nextDay = (iso: string) => new Date(Date.parse(iso + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
const shootTitle = (o: AdminOrder) => `Shoot: ${o.customerName} — ${o.eventType}`;
const shootDetails = (o: AdminOrder) => [`Customer: ${o.customerName}`, `Phone: ${o.phone}`, `Ref: ${o.reference}`,
  o.allocation?.shoot?.length ? `Shoot team: ${o.allocation.shoot.join(", ")}` : "", o.allocation?.design ? `Design: ${o.allocation.design}` : "", o.allocation?.video ? `Video editing: ${o.allocation.video}` : "", o.allocation?.note || ""].filter(Boolean).join("\n");
/** One-tap "add to Google Calendar" link for a shoot (all-day when no clear time was entered, else a 3-hour block). */
const calendarLink = (o: AdminOrder) => {
  const d = o.eventDateRaw; const tm = parseTime(o.allocation?.shootTime || "");
  const dates = tm ? `${stamp(d, tm[0], tm[1])}/${stamp(d, Math.min(23, tm[0] + 3), tm[1])}` : `${d.replace(/-/g, "")}/${nextDay(d).replace(/-/g, "")}`;
  const p = new URLSearchParams({ action: "TEMPLATE", text: shootTitle(o), dates, details: shootDetails(o), location: o.allocation?.venue || "", ctz: IST });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
};
const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (c) => "\\" + c);
const downloadIcs = (list: AdminOrder[]) => {
  const ev = list.filter((o) => o.eventDateRaw).map((o) => {
    const d = o.eventDateRaw; const tm = parseTime(o.allocation?.shootTime || "");
    const when = tm ? `DTSTART;TZID=${IST}:${stamp(d, tm[0], tm[1])}\r\nDTEND;TZID=${IST}:${stamp(d, Math.min(23, tm[0] + 3), tm[1])}` : `DTSTART;VALUE=DATE:${d.replace(/-/g, "")}\r\nDTEND;VALUE=DATE:${nextDay(d).replace(/-/g, "")}`;
    return `BEGIN:VEVENT\r\nUID:${o.reference}@balloonconnect\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, "")}\r\n${when}\r\nSUMMARY:${icsEscape(shootTitle(o))}\r\nLOCATION:${icsEscape(o.allocation?.venue || "")}\r\nDESCRIPTION:${icsEscape(shootDetails(o))}\r\nEND:VEVENT`;
  });
  const url = URL.createObjectURL(new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Balloon Connect Photography//Shoots//EN\r\n${ev.join("\r\n")}\r\nEND:VCALENDAR\r\n`], { type: "text/calendar" }));
  const a = document.createElement("a"); a.href = url; a.download = "bcp-shoots.ics"; a.click(); URL.revokeObjectURL(url);
};
const chip = (s: WorkStatus) => (s === "Done" ? "border-ink bg-ink text-paper" : s === "In progress" ? "border-flame-strong text-flame-strong" : "border-line text-mute");

/* ───────────────────────────── Shoots ───────────────────────────── */

export function ShootsTab({ token, orders, stages, onOrder }: { token: string; orders: AdminOrder[]; stages: string[]; onOrder: (o: AdminOrder) => void }) {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [view, setView] = useState<"upcoming" | "past" | "all">("upcoming");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  useEffect(() => { getTeam(token).then((r) => setTeam(r.team)).catch(() => { /* optional */ }); }, [token]);

  const t = todayKey();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const l = orders.filter((o) => {
      const d = o.eventDateRaw || "";
      const okView = view === "all" || (view === "upcoming" ? d >= t || !d : d !== "" && d < t);
      return okView && (!s || [o.reference, o.customerName, o.phone, o.eventType].some((v) => (v || "").toLowerCase().includes(s)));
    });
    return l.sort((a, b) => (view === "past" ? (b.eventDateRaw || "").localeCompare(a.eventDateRaw || "") : (a.eventDateRaw || "9999").localeCompare(b.eventDateRaw || "9999")));
  }, [orders, view, q, t]);
  const counts = useMemo(() => ({
    today: orders.filter((o) => o.eventDateRaw === t).length,
    week: orders.filter((o) => o.eventDateRaw && dayNum(o.eventDateRaw) >= 0 && dayNum(o.eventDateRaw) <= 7).length,
    editing: orders.filter((o) => /edit/i.test(o.stage || "") || o.allocation?.designStatus === "In progress" || o.allocation?.videoStatus === "In progress").length,
  }), [orders, t]);

  return (
    <div className="mt-6" data-testid="shoots-tab">
      <div className="grid grid-cols-3 gap-3 text-center" data-testid="shoots-summary">
        <div className="border border-line p-3"><p className="font-display text-[26px]">{counts.today}</p><p className="text-[11px] uppercase tracking-label text-mute">Shoots today</p></div>
        <div className="border border-line p-3"><p className="font-display text-[26px]">{counts.week}</p><p className="text-[11px] uppercase tracking-label text-mute">Next 7 days</p></div>
        <div className="border border-line p-3"><p className="font-display text-[26px]">{counts.editing}</p><p className="text-[11px] uppercase tracking-label text-mute">In editing</p></div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {([["upcoming", "Upcoming"], ["past", "Past"], ["all", "All"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} data-testid={`shoots-view-${id}`}
            className={`rounded-full border px-4 py-2 text-[12px] uppercase tracking-label ${view === id ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}>{label}</button>
        ))}
        <button type="button" className="link-line ml-auto text-[13px]" onClick={() => downloadIcs(orders.filter((o) => (o.eventDateRaw || "") >= t))} data-testid="shoots-ics">Add all to calendar</button>
        <button type="button" className="link-line text-[13px]" onClick={() => setTeamOpen((v) => !v)} data-testid="team-toggle">{teamOpen ? "Hide team" : `Team (${team.length})`}</button>
      </div>
      {teamOpen && <TeamEditor token={token} team={team} onSaved={setTeam} />}

      <label htmlFor="shoots-search" className="sr-only">Search shoots</label>
      <input id="shoots-search" className="field-box mt-4" placeholder="Search customer, phone, reference or event" value={q} onChange={(e) => setQ(e.target.value)} />

      <ul className="mt-5 space-y-4">
        {list.length === 0 && <li className="text-[14px] text-mute">No shoots here yet.</li>}
        {list.map((o) => (
          <li key={o.reference} className="border border-line p-4" data-testid="shoot-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-display text-[20px]">{niceDay(o.eventDateRaw)}</p>
                <p className="text-[12px] uppercase tracking-label text-flame-strong">{away(o.eventDateRaw)}</p>
              </div>
              <span className="rounded-full border border-line px-3 py-1 text-[11px] uppercase tracking-label">{o.stage || "Stage not set"}</span>
            </div>
            <p className="mt-3 text-[16px]">{o.customerName} <span className="text-mute">· {o.eventType}</span></p>
            <p className="text-[13px] text-mute">{o.reference} · {STATUS_TEXT[o.status]} · Balance {inr(o.balance)}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <a className="btn-ghost !min-h-[40px] !px-4" href={`tel:${o.phone}`}><Phone className="mr-1 inline h-4 w-4" aria-hidden />{o.phone}</a>
              <a className="btn-ghost !min-h-[40px] !px-4" href={waLink(o.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 inline h-4 w-4" aria-hidden />WhatsApp</a>
              {o.eventDateRaw && <a className="btn-ghost !min-h-[40px] !px-4" href={calendarLink(o)} target="_blank" rel="noopener noreferrer" data-testid="shoot-calendar"><CalendarPlus className="mr-1 inline h-4 w-4" aria-hidden />Google Calendar</a>}
            </div>
            <TeamSummary a={o.allocation} />
            <button type="button" className="link-line mt-4 text-[13px]" onClick={() => setOpen(open === o.reference ? null : o.reference)} aria-expanded={open === o.reference} data-testid="shoot-edit">{open === o.reference ? "Close" : "Team & progress"}</button>
            {open === o.reference && <AllocationEditor token={token} order={o} team={team} stages={stages} onOrder={onOrder} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamSummary({ a }: { a?: Allocation }) {
  if (!a || (!a.shoot.length && !a.design && !a.video && !a.shootTime && !a.venue)) return <p className="mt-3 text-[13px] text-mute">Team not allocated yet.</p>;
  const row = (label: string, who: string, st: WorkStatus) => (
    <div className="flex items-center justify-between gap-3 text-[13px]"><span><span className="text-mute">{label}:</span> {who || "—"}</span><span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-label ${chip(st)}`}>{st}</span></div>
  );
  return (
    <div className="mt-3 space-y-1 border-t border-line pt-3" data-testid="shoot-team-summary">
      {(a.shootTime || a.venue) && <p className="text-[13px]"><span className="text-mute">When / where:</span> {[a.shootTime, a.venue].filter(Boolean).join(" · ")}</p>}
      {row("Shoot", a.shoot.join(", "), a.shootStatus)}
      {row("Design", a.design, a.designStatus)}
      {row("Video editing", a.video, a.videoStatus)}
      {a.note && <p className="text-[13px] text-mute">{a.note}</p>}
    </div>
  );
}

function AllocationEditor({ token, order, team, stages, onOrder }: { token: string; order: AdminOrder; team: TeamMember[]; stages: string[]; onOrder: (o: AdminOrder) => void }) {
  const [a, setA] = useState<Allocation>({ ...EMPTY_ALLOCATION, ...(order.allocation || {}) });
  const [stage, setStageV] = useState(order.stage || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const names = team.map((m) => m.name);
  const upd = (p: Partial<Allocation>) => setA((x) => ({ ...x, ...p }));
  const toggle = (n: string) => upd({ shoot: a.shoot.includes(n) ? a.shoot.filter((x) => x !== n) : [...a.shoot, n] });

  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await saveAllocation(token, order.reference, a);
      let st = order.stage;
      if (stage !== order.stage) { await setStage(token, order.reference, stage); st = stage; }
      onOrder({ ...order, allocation: r.allocation, stage: st });
      setMsg("Saved.");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const sel = (id: string, label: string, value: string, onChange: (v: string) => void, opts: string[], empty: string) => (
    <div><label htmlFor={id} className="label">{label}</label>
      <select id={id} className="field-box mt-2" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{empty}</option>
        {value && !opts.includes(value) && <option value={value}>{value}</option>}
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select></div>
  );
  const st = (id: string, label: string, v: WorkStatus, on: (s: WorkStatus) => void) => sel(id, label, v, (x) => on(x as WorkStatus), WORK_STATUS, "Not started");
  const k = order.reference;
  return (
    <div className="mt-4 grid gap-4 border-t border-line pt-4" data-testid="allocation-editor">
      {sel(`stg-${k}`, "Progress stage", stage, setStageV, stages, "Not set")}
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor={`tm-${k}`} className="label">Shoot time</label><input id={`tm-${k}`} className="field-box mt-2" placeholder="e.g. 7:00 am" value={a.shootTime} onChange={(e) => upd({ shootTime: e.target.value })} /></div>
        <div><label htmlFor={`vn-${k}`} className="label">Venue</label><input id={`vn-${k}`} className="field-box mt-2" placeholder="Place / hall" value={a.venue} onChange={(e) => upd({ venue: e.target.value })} /></div>
      </div>
      <fieldset>
        <legend className="label">Shoot team</legend>
        {names.length === 0 ? <p className="mt-2 text-[13px] text-mute">Add your team members first (Team button above).</p> : (
          <div className="mt-2 flex flex-wrap gap-2">
            {names.map((n) => (
              <button key={n} type="button" aria-pressed={a.shoot.includes(n)} onClick={() => toggle(n)} data-testid={`shoot-pick-${n}`}
                className={`rounded-full border px-4 py-2 text-[13px] ${a.shoot.includes(n) ? "border-ink bg-ink text-paper" : "border-line"}`}>{n}</button>
            ))}
          </div>
        )}
      </fieldset>
      {st(`ss-${k}`, "Shoot status", a.shootStatus, (v) => upd({ shootStatus: v }))}
      {sel(`ds-${k}`, "Design (album) allocated to", a.design, (v) => upd({ design: v }), names, "Not allocated")}
      {st(`dss-${k}`, "Design status", a.designStatus, (v) => upd({ designStatus: v }))}
      {sel(`vd-${k}`, "Video editing allocated to", a.video, (v) => upd({ video: v }), names, "Not allocated")}
      {st(`vds-${k}`, "Video editing status", a.videoStatus, (v) => upd({ videoStatus: v }))}
      <div><label htmlFor={`nt-${k}`} className="label">Team note</label><input id={`nt-${k}`} className="field-box mt-2" placeholder="Anything the team should know" value={a.note} onChange={(e) => upd({ note: e.target.value })} /></div>
      {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="alloc-error">{err}</p>}
      {msg && <p className="text-[14px]" data-testid="alloc-done">{msg}</p>}
      <button type="button" className="btn-primary w-fit" disabled={busy} onClick={save} data-testid="alloc-save">{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

function TeamEditor({ token, team, onSaved }: { token: string; team: TeamMember[]; onSaved: (t: TeamMember[]) => void }) {
  const [rows, setRows] = useState<TeamMember[]>(team);
  const [name, setName] = useState("");
  const [role, setRole] = useState("Photographer");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => setRows(team), [team]);
  const persist = async (next: TeamMember[]) => {
    setErr(""); setMsg("");
    try { const r = await saveTeam(token, next); setRows(r.team); onSaved(r.team); setMsg("Team saved."); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="mt-4 border border-line p-4" data-testid="team-editor">
      <p className="label">Team members</p>
      <ul className="mt-3 space-y-2">
        {rows.map((m) => (
          <li key={m.name} className="flex items-center justify-between gap-3 text-[14px]"><span>{m.name} <span className="text-mute">· {m.role}</span></span>
            <button type="button" className="link-line text-[13px]" onClick={() => persist(rows.filter((x) => x.name !== m.name))} aria-label={`Remove ${m.name}`}>Remove</button></li>
        ))}
        {rows.length === 0 && <li className="text-[13px] text-mute">No team members yet.</li>}
      </ul>
      <div className="mt-4 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <div><label htmlFor="tm-name" className="sr-only">Name</label><input id="tm-name" className="field-box" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label htmlFor="tm-role" className="sr-only">Role</label>
          <select id="tm-role" className="field-box" value={role} onChange={(e) => setRole(e.target.value)}>{["Photographer", "Videographer", "Assistant", "Album designer", "Video editor", "Other"].map((r) => <option key={r}>{r}</option>)}</select></div>
        <button type="button" className="btn-ghost !min-h-[48px] !px-4" data-testid="team-add" onClick={() => { if (!name.trim()) return; persist([...rows, { name: name.trim(), role }]); setName(""); }}><Plus className="h-4 w-4" aria-hidden /></button>
      </div>
      {err && <p role="alert" className="mt-3 text-[14px] text-flame-strong">{err}</p>}
      {msg && <p className="mt-3 text-[14px]" data-testid="team-done">{msg}</p>}
    </div>
  );
}

/* ───────────────────────────── Income & expenses ───────────────────────────── */

type Income = { at: string; amount: number; mode: string; who: string; ref: string; pct: number; utr: string };
const monthOf = (iso: string) => dayKey(new Date(iso)).slice(0, 7);

export function FinanceTab({ token, orders, onOrder }: { token: string; orders: AdminOrder[]; onOrder: (o: AdminOrder) => void }) {
  const [delKey, setDelKey] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState("");
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loadErr, setLoadErr] = useState("");
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const reload = () => getExpenses(token).then((r) => { setExpenses(r.expenses); setLoadErr(""); }).catch((e) => setLoadErr((e as Error).message));
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [token]);

  const incomeAll = useMemo<Income[]>(() => orders.flatMap((o) => (o.ledger || []).map((l) => ({ at: l.at, amount: l.amount, mode: l.utr === "CASH" ? "Cash" : l.mode || "UPI", who: o.customerName, ref: o.reference, pct: l.pct ?? 0, utr: l.utr }))), [orders]);
  const earlier = useMemo(() => orders.reduce((s, o) => s + Math.max(0, o.paid - (o.ledger || []).reduce((x, l) => x + l.amount, 0)), 0), [orders]);
  const inc = incomeAll.filter((i) => all || monthOf(i.at) === month).sort((a, b) => b.at.localeCompare(a.at));
  const exp = expenses.filter((e) => all || e.date.slice(0, 7) === month);
  const incTotal = inc.reduce((s, i) => s + i.amount, 0) + (all ? earlier : 0);
  const expTotal = exp.reduce((s, e) => s + e.amount, 0);
  const byMode = inc.reduce<Record<string, number>>((m, i) => ({ ...m, [i.mode]: (m[i.mode] || 0) + i.amount }), {});
  const byCat = exp.reduce<Record<string, number>>((m, e) => ({ ...m, [e.category]: (m[e.category] || 0) + e.amount }), {});
  const profit = incTotal - expTotal;

  const exportCsv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["Type", "Date", "Party / category", "Mode", "Reference / vendor", "Note", "Amount"]];
    inc.forEach((i) => rows.push(["Income", dayKey(new Date(i.at)), i.who, i.mode, i.ref, `${i.pct}%`, String(i.amount)]));
    exp.forEach((e) => rows.push(["Expense", e.date, e.category, e.mode, e.vendor, e.note, String(-e.amount)]));
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `bcp-income-expenses-${all ? "all" : month}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const cur = expenses.find((e) => e.id === editing) || null;

  return (
    <div className="mt-6" data-testid="finance-tab">
      <div className="flex flex-wrap items-end gap-3">
        <div><label htmlFor="fin-month" className="label">Month</label><input id="fin-month" type="month" className="field-box mt-2" value={month} disabled={all} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
        <button type="button" aria-pressed={all} onClick={() => setAll((v) => !v)} data-testid="fin-all" className={`rounded-full border px-4 py-3 text-[12px] uppercase tracking-label ${all ? "border-ink bg-ink text-paper" : "border-line"}`}>All time</button>
        <button type="button" className="btn-ghost !min-h-[48px] !px-4" onClick={exportCsv} data-testid="fin-export"><Download className="mr-1 inline h-4 w-4" aria-hidden />Export CSV</button>
      </div>
      {loadErr && <p role="alert" className="mt-4 text-[14px] text-flame-strong" data-testid="fin-error">{loadErr}</p>}

      <div className="mt-5 grid grid-cols-3 gap-3 text-center" data-testid="fin-summary">
        <div className="border border-line p-3"><p className="text-[11px] uppercase tracking-label text-mute">Income</p><p className="mt-1 font-display text-[20px]" data-testid="fin-income">{inr(incTotal)}</p></div>
        <div className="border border-line p-3"><p className="text-[11px] uppercase tracking-label text-mute">Expenses</p><p className="mt-1 font-display text-[20px]" data-testid="fin-expenses">{inr(expTotal)}</p></div>
        <div className="border border-line p-3"><p className="text-[11px] uppercase tracking-label text-mute">{profit < 0 ? "Loss" : "Profit"}</p><p className="mt-1 font-display text-[20px]" data-testid="fin-profit">{inr(Math.abs(profit))}</p></div>
      </div>
      {all && earlier > 0 && <p className="mt-2 text-[12px] text-mute">Includes {inr(earlier)} received before online payments were recorded.</p>}

      <h2 className="mt-8 font-display text-[22px]">{cur ? "Edit expense" : "Add expense"}</h2>
      <ExpenseForm key={cur?.id || "new"} token={token} expense={cur} onDone={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} />

      <h2 className="mt-8 font-display text-[22px]">Expenses</h2>
      {Object.keys(byCat).length > 0 && <p className="mt-2 text-[13px] text-mute" data-testid="fin-bycat">{Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${c} ${inr(v)}`).join(" · ")}</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line" data-testid="expense-list">
        {exp.length === 0 && <li className="py-4 text-[14px] text-mute">No expenses in this period.</li>}
        {exp.map((e) => (
          <li key={e.id} className="py-3" data-testid="expense-row">
            <div className="flex justify-between gap-4"><span className="text-[15px]">{e.category}{e.vendor ? ` · ${e.vendor}` : ""}</span><span>{inr(e.amount)}</span></div>
            <p className="text-[12px] text-mute">{niceDay(e.date)} · {e.mode}{e.note ? ` · ${e.note}` : ""}</p>
            <div className="mt-2 flex gap-4 text-[13px]">
              <button type="button" className="link-line" onClick={() => { setEditing(e.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>
              {confirmDel === e.id
                ? <button type="button" className="link-line text-flame-strong" data-testid="expense-confirm" onClick={async () => { await deleteExpense(token, e.id).catch((x) => setLoadErr((x as Error).message)); setConfirmDel(null); reload(); }}>Confirm delete</button>
                : <button type="button" className="link-line" data-testid="expense-delete" onClick={() => setConfirmDel(e.id)}>Delete</button>}
            </div>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 font-display text-[22px]">Income</h2>
      {Object.keys(byMode).length > 0 && <p className="mt-2 text-[13px] text-mute">{Object.entries(byMode).map(([m, v]) => `${m} ${inr(v)}`).join(" · ")}</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line" data-testid="income-list">
        {inc.length === 0 && <li className="py-4 text-[14px] text-mute">No payments received in this period.</li>}
        {inc.map((i, n) => (
          <li key={n} className="py-3" data-testid="income-row">
            <div className="flex justify-between gap-4"><span className="text-[15px]">{i.who}</span><span>{inr(i.amount)}</span></div>
            <div className="flex items-center justify-between gap-4">
              <p className="text-[12px] text-mute">{fmtDateTime(i.at)} · {i.mode} · {i.pct}% · {i.ref}</p>
              <button type="button" className="link-line shrink-0 text-[12px] text-flame-strong" onClick={() => { setDelKey(delKey === `${i.ref}|${i.at}|${i.amount}` ? "" : `${i.ref}|${i.at}|${i.amount}`); setDelErr(""); }} data-testid="income-delete">Delete</button>
            </div>
            {delKey === `${i.ref}|${i.at}|${i.amount}` && (
              <div className="mt-2 rounded-[4px] border border-flame-strong p-3 text-[13px]" role="alertdialog" data-testid="income-delete-box">
                <p>Delete this {inr(i.amount)} {i.mode} payment from {i.who} ({i.ref})? The order&apos;s paid amount goes down by {inr(i.amount)}, and a note is emailed to the admin.</p>
                {delErr && <p role="alert" className="mt-2 text-flame-strong">{delErr}</p>}
                <div className="mt-3 flex gap-4">
                  <button type="button" className="btn-primary !min-h-[40px] !px-4" disabled={delBusy} data-testid="income-delete-go"
                    onClick={async () => { setDelBusy(true); setDelErr(""); try { const r = await deletePayment(token, i.ref, { at: i.at, amount: i.amount, utr: i.utr }); onOrder(r.order); setDelKey(""); } catch (e) { setDelErr((e as Error).message); } finally { setDelBusy(false); } }}>{delBusy ? "Deleting…" : "Yes, delete payment"}</button>
                  <button type="button" className="link-line" onClick={() => setDelKey("")}>Cancel</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExpenseForm({ token, expense, onDone, onCancel }: { token: string; expense: Expense | null; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ date: expense?.date || todayKey(), category: expense?.category || EXPENSE_CATEGORIES[0], amount: expense ? String(expense.amount) : "", vendor: expense?.vendor || "", mode: expense?.mode || "Cash", note: expense?.note || "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async () => {
    setBusy(true); setErr(""); setDone("");
    try { await saveExpense(token, { ...f, id: expense?.id }); setDone("Expense saved."); if (!expense) setF((p) => ({ ...p, amount: "", vendor: "", note: "" })); onDone(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 grid gap-3" data-testid="expense-form">
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="ex-date" className="label">Date</label><input id="ex-date" type="date" className="field-box mt-2" value={f.date} onChange={set("date")} /></div>
        <div><label htmlFor="ex-amount" className="label">Amount ₹</label><input id="ex-amount" className="field-box mt-2" inputMode="decimal" value={f.amount} onChange={set("amount")} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="ex-cat" className="label">Category</label><select id="ex-cat" className="field-box mt-2" value={f.category} onChange={set("category")}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label htmlFor="ex-mode" className="label">Paid by</label><select id="ex-mode" className="field-box mt-2" value={f.mode} onChange={set("mode")}>{["Cash", "UPI", "Bank transfer", "Card"].map((c) => <option key={c}>{c}</option>)}</select></div>
      </div>
      <div><label htmlFor="ex-vendor" className="label">Paid to (optional)</label><input id="ex-vendor" className="field-box mt-2" value={f.vendor} onChange={set("vendor")} /></div>
      <div><label htmlFor="ex-note" className="label">Note (optional)</label><input id="ex-note" className="field-box mt-2" value={f.note} onChange={set("note")} /></div>
      {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="expense-error">{err}</p>}
      {done && <p className="text-[14px]" data-testid="expense-done">{done}</p>}
      <div className="flex gap-3">
        <button type="button" className="btn-primary" disabled={busy} onClick={submit} data-testid="expense-save">{busy ? "Saving…" : expense ? "Update expense" : "Add expense"}</button>
        {expense && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}
