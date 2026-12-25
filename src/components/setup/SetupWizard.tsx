"use client";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_STUDIO } from "@/lib/studio/defaults";
import { PLANS, PLAN_ORDER } from "@/lib/studio/plans";
import { diffFromDefaults, slugify, validateStudio } from "@/lib/studio/validate";
import type { PlanId, StudioSettings } from "@/lib/studio/types";

const STORE = "studio-setup-v1";

/** A blank studio: the defaults of the first studio are for BCP only, so a new studio starts empty. */
const BLANK: StudioSettings = {
  ...DEFAULT_STUDIO, slug: "", name: "", ownerName: "", tagline: "", announcement: "", phone: "", whatsapp: "91", email: "", address: "",
  gstin: "", msme: "", reviewUrl: "", instagram: "", instagramHandle: "", serviceAreas: [], url: "https://", logo: "", plan: "studio",
  seo: { title: "", description: "", keywords: [], areaServed: [] }, upi: { id: "", payee: "", qrImage: "/brand/upi-qr.png" },
  backend: { apiUrl: "", proofUrl: "" }, invoice: { prefix: "", gstRate: 0, stateCode: "33", nextNumber: 1 },
};

const ACCOUNTS = [
  ["mailA", "Create the studio's account mail (Mail A). It owns the Vercel, Supabase and Resend accounts. Add a recovery mail or phone."],
  ["mailB", "Choose the admin login mail (Mail B), different from Mail A. It receives the sign-in code for the admin panel."],
  ["vercel", "Sign up for Vercel with Mail A and upgrade to Pro. Hobby cannot add team members, so we could not work inside it."],
  ["supabase", "Create a Supabase project with Mail A. Choose the region closest to the studio and note the project address."],
  ["resend", "Create a Resend account with Mail A, add the studio's domain and set the DNS records so login codes are delivered."],
  ["invite", "Invite the setup team to the Vercel team and the Supabase organisation."],
  ["schema", "Run the database setup (supabase/migrations) in the studio's Supabase."],
  ["env", "Paste the generated settings and keys into the Vercel project's environment settings, then deploy."],
  ["test", "Test an enquiry, a payment proof and an admin sign-in, then hand over."],
] as const;

type Draft = { s: StudioSettings; areas: string; done: Record<string, boolean> };

const field = "mt-1 w-full border border-line bg-paper px-3 py-2 text-[15px] outline-none focus:border-ink";

export default function SetupWizard() {
  const [d, setD] = useState<Draft>({ s: BLANK, areas: "", done: {} });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try { const raw = localStorage.getItem(STORE); if (raw) setD(JSON.parse(raw)); } catch { /* private mode: start fresh */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(d)); } catch { /* ignore */ }
  }, [d]);

  const s: StudioSettings = useMemo(() => ({ ...d.s, serviceAreas: d.areas.split(",").map((x) => x.trim()).filter(Boolean) }), [d]);
  const problems = useMemo(() => validateStudio(s), [s]);
  const err = (f: string) => problems.find((p) => p.field === f)?.message;
  const set = (patch: Partial<StudioSettings>) => setD((x) => ({ ...x, s: { ...x.s, ...patch } }));
  const json = useMemo(() => JSON.stringify(diffFromDefaults(s, DEFAULT_STUDIO)), [s]);
  const doneCount = ACCOUNTS.filter(([k]) => d.done[k]).length;

  const Field = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => (
    <div>
      <label className="block text-[13px] font-medium">
        {label}
        {children}
      </label>
      {err(id) && <p className="mt-1 text-[12px] text-flame-strong">{err(id)}</p>}
    </div>
  );

  return (
    <div className="px-[var(--gutter)] pb-24 pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[860px]">
        <p className="eyebrow">Studio setup</p>
        <h1 className="display-l mt-3 font-display">Set up a new studio</h1>
        <p className="mt-4 max-w-[60ch] text-mute">Fill in the studio details, tick off the accounts as they are created, then copy the settings into the Vercel project. Your answers stay in this browser.</p>

        <h2 className="mt-12 font-display text-2xl">1. Studio details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Studio name"><input className={field} value={d.s.name} onChange={(e) => set({ name: e.target.value, slug: d.s.slug && d.s.slug !== slugify(d.s.name) ? d.s.slug : slugify(e.target.value), upi: { ...d.s.upi, payee: d.s.upi.payee || e.target.value } })} /></Field>
          <Field id="slug" label="Short name (used in the web address)"><input className={field} value={d.s.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase() })} /></Field>
          <Field id="ownerName" label="Owner name"><input className={field} value={d.s.ownerName} onChange={(e) => set({ ownerName: e.target.value, tagline: `Photography by ${e.target.value}` })} /></Field>
          <Field id="phone" label="Phone"><input className={field} inputMode="tel" value={d.s.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field id="whatsapp" label="WhatsApp number with country code"><input className={field} inputMode="numeric" value={d.s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value.replace(/\D/g, "") })} /></Field>
          <Field id="email" label="Public contact email"><input className={field} type="email" value={d.s.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field id="address" label="Address or city"><input className={field} value={d.s.address} onChange={(e) => set({ address: e.target.value })} /></Field>
          <Field id="serviceAreas" label="Places you shoot in (comma separated)"><input className={field} value={d.areas} onChange={(e) => setD((x) => ({ ...x, areas: e.target.value }))} /></Field>
          <Field id="url" label="Site address"><input className={field} value={d.s.url} onChange={(e) => set({ url: e.target.value.trim() })} /></Field>
          <Field id="instagram" label="Instagram profile link (optional)"><input className={field} value={d.s.instagram} onChange={(e) => set({ instagram: e.target.value.trim(), instagramHandle: "@" + (e.target.value.match(/instagram\.com\/([\w.]+)/)?.[1] || "") })} /></Field>
          <Field id="reviewUrl" label="Google review link (optional)"><input className={field} value={d.s.reviewUrl} onChange={(e) => set({ reviewUrl: e.target.value.trim() })} /></Field>
          <Field id="upi.id" label="UPI ID"><input className={field} value={d.s.upi.id} onChange={(e) => set({ upi: { ...d.s.upi, id: e.target.value.trim() } })} /></Field>
          <Field id="upi.payee" label="Name shown when customers pay"><input className={field} value={d.s.upi.payee} onChange={(e) => set({ upi: { ...d.s.upi, payee: e.target.value } })} /></Field>
          <Field id="gstin" label="GSTIN (leave blank if not registered)"><input className={field} value={d.s.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase().trim() })} /></Field>
          <Field id="invoice.gstRate" label="GST rate on invoices">
            <select className={field} value={d.s.invoice.gstRate} onChange={(e) => set({ invoice: { ...d.s.invoice, gstRate: Number(e.target.value) } })}>
              {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r === 0 ? "No GST" : `${r}%`}</option>)}
            </select>
          </Field>
          <Field id="plan" label="Plan">
            <select className={field} value={d.s.plan} onChange={(e) => set({ plan: e.target.value as PlanId })}>
              {[...PLAN_ORDER, "trial" as PlanId].map((p) => <option key={p} value={p}>{PLANS[p].name}{PLANS[p].yearly ? ` — ₹${PLANS[p].yearly.toLocaleString("en-IN")} a year` : ""}</option>)}
            </select>
          </Field>
        </div>

        <h2 className="mt-12 font-display text-2xl">2. Accounts and handover <span className="text-base text-mute">({doneCount} of {ACCOUNTS.length})</span></h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {ACCOUNTS.map(([k, text]) => (
            <li key={k}>
              <label className="flex cursor-pointer items-start gap-3 py-3 text-[15px]">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={!!d.done[k]} onChange={(e) => setD((x) => ({ ...x, done: { ...x.done, [k]: e.target.checked } }))} />
                <span className={d.done[k] ? "text-mute line-through" : ""}>{text}</span>
              </label>
            </li>
          ))}
        </ul>

        <h2 className="mt-12 font-display text-2xl">3. Settings to paste</h2>
        {problems.length > 0 ? (
          <p className="mt-4 text-[15px] text-flame-strong" role="status">{problems.length} thing{problems.length === 1 ? "" : "s"} to fix in step 1 before the settings are ready.</p>
        ) : (
          <>
            <p className="mt-4 text-[15px] text-mute">In Vercel, open the project, then Settings, Environment Variables. Add this as <code>NEXT_PUBLIC_STUDIO_CONFIG</code>. It is public, so it holds no keys.</p>
            <textarea readOnly className="mt-3 h-40 w-full border border-line bg-bone p-3 font-mono text-[12px]" value={json} aria-label="Studio settings JSON" />
            <button type="button" className="mt-3 border border-ink px-5 py-2 text-[13px] uppercase tracking-label hover:bg-ink hover:text-paper" onClick={() => { navigator.clipboard?.writeText(json).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => {}); }}>{copied ? "Copied" : "Copy settings"}</button>
            <p className="mt-4 text-[13px] text-mute">Keys (Supabase service key, Resend key) go only in the Vercel project's private environment settings, never here.</p>
          </>
        )}
      </div>
    </div>
  );
}
