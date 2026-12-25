"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createDemoApi } from "@/lib/studio/api/demo";
import { friendlyError } from "@/lib/studio/api/errors";
import { createLiveApi } from "@/lib/studio/api/live";
import type { Me, StudioApi } from "@/lib/studio/api/types";
import type { FeatureId } from "@/lib/studio/types";
import { ROLES, type Role } from "@/lib/studio/features/roles";
import { can, cheapestPlanWith, PLANS } from "@/lib/studio/plans";
import { supabase, supabaseConfigured } from "@/lib/supabase/client";
import Board from "./Board";
import Invoices from "./Invoices";
import Money from "./Money";
import Payments from "./Payments";
import Plan from "./Plan";
import Reminders from "./Reminders";
import Team from "./Team";
import { Field, Locked, btn, btnSolid, input, type Ctx } from "./ui";

type TabId = "board" | "payments" | "money" | "reminders" | "invoices" | "team" | "plan";
const TABS: { id: TabId; label: string; feature?: FeatureId }[] = [
  { id: "board", label: "Bookings" },
  { id: "payments", label: "Payments" },
  { id: "money", label: "Money", feature: "expenses" },
  { id: "reminders", label: "Reminders", feature: "balanceReminders" },
  { id: "invoices", label: "Invoices", feature: "gstInvoice" },
  { id: "team", label: "Team" },
  { id: "plan", label: "Plan and backup" },
];

export default function StudioApp() {
  const [api, setApi] = useState<StudioApi | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "signedOut" | "noStudio" | "ready">("loading");
  const [tab, setTab] = useState<TabId>("board");
  const [v, setV] = useState(0);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const demo = q.get("demo");
    const a = demo !== null || !supabaseConfigured ? createDemoApi(ROLES.includes(demo as Role) ? (demo as Role) : "owner") : createLiveApi(supabase());
    setApi(a);
    a.me().then((m) => { setMe(m); setState(m ? "ready" : a.mode === "live" ? "signedOut" : "noStudio"); }).catch((e) => { setMsg({ text: friendlyError(e), bad: true }); setState("signedOut"); });
  }, []);

  const act = useCallback<Ctx["act"]>(async (fn, done) => {
    try { await fn(); setMsg({ text: done, bad: false }); setV((n) => n + 1); return true; }
    catch (e) { setMsg({ text: friendlyError(e), bad: true }); return false; }
  }, []);
  const ctx = useMemo(() => (api && me ? ({ api, me, v, act } as Ctx) : null), [api, me, v, act]);

  return (
    <div className="px-[var(--gutter)] pb-24 pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[1100px]">
        <p className="eyebrow">Studio admin</p>
        <h1 className="display-l mt-3 font-display">{me?.studio.name || "Sign in"}</h1>
        {api?.mode === "demo" && <p className="mt-3 inline-block border border-line bg-bone px-3 py-1 text-[13px]" role="note">Demo data. Nothing here is saved, and no customer is contacted.</p>}

        {state === "loading" && <p className="mt-8 text-mute">Loading…</p>}
        {state === "noStudio" && <p className="mt-8 text-mute">This account is not part of a studio yet.</p>}
        {state === "signedOut" && api && <SignIn api={api} onDone={async () => { const m = await api.me(); setMe(m); setState(m ? "ready" : "noStudio"); }} />}

        {state === "ready" && ctx && me && (
          <>
            <div className="mt-6 flex flex-wrap items-center gap-3 text-[14px] text-mute">
              <span>{me.email} · {me.role} · {PLANS[me.studio.plan].name} plan</span>
              {api?.mode === "live" && <button className={btn} onClick={async () => { await api.signOut(); setMe(null); setState("signedOut"); }}>Sign out</button>}
            </div>
            <div role="tablist" aria-label="Sections" className="mt-6 flex flex-wrap gap-2 border-b border-line pb-3">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className={`px-4 py-2 text-[12px] uppercase tracking-label ${tab === t.id ? "bg-ink text-paper" : "border border-line hover:border-ink"}`} onClick={() => { setTab(t.id); setMsg(null); }}>{t.label}</button>
              ))}
            </div>
            {msg && <p className={`mt-4 text-[14px] ${msg.bad ? "text-flame-strong" : "text-ink"}`} role={msg.bad ? "alert" : "status"}>{msg.text}</p>}
            <div className="mt-8" role="tabpanel">
              {(() => {
                const t = TABS.find((x) => x.id === tab)!;
                if (t.feature && !can(me.studio, t.feature)) { const p = cheapestPlanWith(t.feature); return <Locked what={t.label} plan={p ? PLANS[p].name : undefined} />; }
                return { board: <Board ctx={ctx} />, payments: <Payments ctx={ctx} />, money: <Money ctx={ctx} />, reminders: <Reminders ctx={ctx} />, invoices: <Invoices ctx={ctx} />, team: <Team ctx={ctx} />, plan: <Plan ctx={ctx} /> }[tab];
              })()}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SignIn({ api, onDone }: { api: StudioApi; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); } };
  return (
    <form className="mt-8 max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => { if (!sent) { await api.sendCode(email); setSent(true); } else { await api.verifyCode(email, code); onDone(); } }); }}>
      <p className="text-[15px] text-mute">Enter the admin email. We send a sign-in code to it.</p>
      <Field label="Admin email"><input className={input} type="email" required autoComplete="email" disabled={sent} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {sent && <Field label="Code from the email"><input className={input} inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
      {err && <p className="text-[14px] text-flame-strong" role="alert">{err}</p>}
      <button className={btnSolid} disabled={busy}>{sent ? "Sign in" : "Send code"}</button>
      {sent && <button type="button" className={btn + " ml-2"} onClick={() => { setSent(false); setCode(""); }}>Use another email</button>}
    </form>
  );
}
