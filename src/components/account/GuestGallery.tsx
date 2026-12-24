"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import Gallery, { type GuestAccess } from "./Gallery";
import { site } from "@/data/catalog";
import { useLang } from "@/lib/i18n";

const KEY = "bcp-guest-v1";

/** Friends and family: whoever opens a shared gallery link enters their name and mobile number, then the gallery opens. */
export default function GuestGallery() {
  const { t: tr } = useLang();
  const [share, setShare] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [access, setAccess] = useState<GuestAccess | null>(null);

  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get("g") || "";
    setShare(g);
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (g && saved && saved.share === g && saved.name && saved.phone) setAccess(saved);
    } catch { /* ignore */ }
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const p = phone.replace(/\D/g, "");
    if (n.length < 2) return setErr(tr("Please enter your name."));
    if (p.length < 10) return setErr(tr("Please enter a valid mobile number."));
    setErr("");
    const a = { share: share || "", name: n, phone: p };
    try { sessionStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
    setAccess(a);
  };

  if (access) return <Gallery guest={access} onClose={() => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } setAccess(null); }} />;

  return (
    <div className="px-[var(--gutter)] pb-24 pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[1100px]">
        <div className="max-w-[520px]">
          <Image src="/brand/bcp-logo-96.png" alt="" width={56} height={56} className="h-14 w-14" priority />
          <p className="eyebrow mt-8">{site.artist}</p>
          <h1 className="mt-3 font-display text-[2.4rem] leading-[1.05] sm:text-[3.2rem]">{tr("Open the gallery")}</h1>
          <p className="mt-4 text-[16px] text-mute">{tr("Enter your name and mobile number to view and download the photos.")}</p>
          {share === null ? (
            <p className="mt-8 flex items-center gap-3 text-mute"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> …</p>
          ) : !share ? (
            <p role="alert" className="mt-8 text-[15px] text-flame-strong" data-testid="guest-nolink">{tr("This gallery link is not complete. Please ask for the link again.")}</p>
          ) : (
            <form onSubmit={submit} noValidate className="mt-8 grid gap-5" data-testid="guest-form">
              <div>
                <label htmlFor="g-name" className="label">{tr("Your name")}</label>
                <input id="g-name" className="field-box mt-2" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Enter your name")} />
              </div>
              <div>
                <label htmlFor="g-phone" className="label">{tr("Mobile number")}</label>
                <input id="g-phone" className="field-box mt-2" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
              </div>
              {err && <p role="alert" className="text-[14px] text-flame-strong" data-testid="guest-error">{err}</p>}
              <button type="submit" className="btn-primary w-full sm:w-auto" data-testid="guest-submit">{tr("Open gallery")}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
