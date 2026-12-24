"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { waLink } from "@/data/catalog";
import { EASE } from "./AnimationWrapper";
import { T, useLang } from "@/lib/i18n";

const KEY = "bcp-offer-v1";
const DAYS = 14;
const DELAY_MS = 3000;
export const OPEN_OFFER_EVENT = "bcp:open-offer";
// The offer is for visitors, so it appears on every public page; only the studio admin is excluded.
const HIDE_ON = ["/admin"];

/** Normalises an Indian mobile number: accepts spaces, +91, 91 or a leading 0. Returns 10 digits or null. */
export function cleanMobile(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** First-visit offer: 5% off a photography booking. The customer's WhatsApp number goes to BCP inside the WhatsApp message — nothing is stored on this site. */
export default function OfferPopup() {
  const { t } = useLang();
  const path = usePathname();
  // On the home page the footer text sits over the wall; on mobile lift the pill above it so they never overlap.
  const [pillBottom, setPillBottom] = useState<number | null>(null);
  useEffect(() => {
    if (path !== "/") { setPillBottom(null); return; }
    const place = () => {
      const f = document.getElementById("home-footer");
      const textTop = f?.querySelector("p")?.getBoundingClientRect().top;
      setPillBottom(f && textTop !== undefined ? Math.max(16, window.innerHeight - textTop + 12) : null);
    };
    place();
    window.addEventListener("resize", place);
    const t = setTimeout(place, 600);
    return () => { window.removeEventListener("resize", place); clearTimeout(t); };
  }, [path]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [updates, setUpdates] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const [doneName, setDoneName] = useState("");
  const [claimed, setClaimed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const blocked = HIDE_ON.some((p) => path.startsWith(p));

  // automatic appearance: once per 14 days on any page (except the studio admin), never in automated browsers
  useEffect(() => {
    if (blocked || navigator.webdriver) return;
    try {
      const seen = Number(localStorage.getItem(KEY) || 0);
      if (seen > Date.now()) setClaimed(true);
      if (seen && Date.now() - seen < DAYS * 864e5) return;
    } catch {}
    const t = setTimeout(() => setOpen(true), DELAY_MS);
    return () => clearTimeout(t);
  }, [blocked, path]);

  useEffect(() => {
    const show = () => {
      opener.current = document.activeElement as HTMLElement;
      setOpen(true);
    };
    window.addEventListener(OPEN_OFFER_EVENT, show);
    return () => window.removeEventListener(OPEN_OFFER_EVENT, show);
  }, []);

  const close = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
    setOpen(false);
    opener.current?.focus?.();
  };

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => nameInput.current?.focus(), 350);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const who = name.replace(/\s+/g, " ").trim();
    if (who.length < 2) {
      setNameError("Enter your name.");
      nameInput.current?.focus();
      return;
    }
    setNameError("");
    const n = cleanMobile(number);
    if (!n) {
      setError("Enter a 10-digit WhatsApp number, e.g. 98765 43210.");
      input.current?.focus();
      return;
    }
    setError("");
    const pretty = `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
    const msg = `Hi Balloon Connect Photography, I'd like to claim the 5% offer on my photography booking.\nMy name: ${who}\nMy mobile number (WhatsApp): ${pretty}${updates ? "\nPlease send me updates and offers on WhatsApp." : ""}`;
    setDone(pretty);
    setDoneName(who);
    setClaimed(true);
    try {
      localStorage.setItem(KEY, String(Date.now() + 365 * 864e5));
    } catch {}
    window.open(waLink(msg), "_blank", "noopener");
  };

  return (
    <>
      {!open && !blocked && !claimed && (
        <button
          type="button"
          onClick={() => {
            opener.current = document.activeElement as HTMLElement;
            setOpen(true);
          }}
          style={pillBottom ? { bottom: pillBottom } : undefined}
          className="fixed bottom-4 left-4 z-[35] flex h-11 items-center gap-2 rounded-full bg-flame px-4 text-[12px] font-medium uppercase tracking-label text-white shadow-[0_12px_28px_-12px_rgba(196,32,0,0.7)] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          data-testid="offer-pill"
        >
          {t("5% off")}
        </button>
      )}
    <AnimatePresence>
      {open && !blocked && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-ink/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          onMouseDown={(e) => e.target === e.currentTarget && close()}
          data-testid="offer-overlay"
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="offer-title"
            className="relative grid max-h-[calc(100dvh-2rem)] w-full max-w-[860px] touch-pan-y overflow-y-auto overscroll-contain rounded-[6px] md:overflow-hidden bg-paper shadow-[0_40px_100px_-30px_rgba(0,0,0,0.6)] md:grid-cols-[0.9fr_1.1fr]"
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.5, ease: EASE }}
            data-testid="offer-popup"
          >
            <div className="relative h-40 bg-accent md:h-auto md:min-h-[460px]">
              <Image src="/portfolio/bcp-ig-DWiBQFWkn5V.webp" alt="" fill sizes="(min-width:768px) 380px, 100vw" className="object-cover" priority={false} />
              <div className="absolute inset-0 bg-gradient-to-t from-accent/90 via-accent/25 to-transparent" />
              <p className="absolute bottom-4 left-5 right-5 font-display text-[clamp(1.5rem,1.2rem+1.2vw,2.1rem)] leading-[1.1] text-white md:bottom-7 md:left-7">
                {t("Your day,")} <span className="italic">{t("beautifully")}</span> {t("remembered.")}
              </p>
            </div>

            <div className="relative p-6 sm:p-9 md:overflow-y-auto md:py-12">
              <button type="button" onClick={close} aria-label={t("Close offer")} className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-mute transition-colors hover:bg-bone hover:text-ink" data-testid="offer-close">
                <X className="h-5 w-5" />
              </button>

              {done ? (
                <div className="py-6 text-center md:py-10" data-testid="offer-done" role="status">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-flame text-white"><Check className="h-7 w-7" /></span>
                  <h2 id="offer-title" className="mt-5 font-display text-3xl"><T>Almost there!</T></h2>
                  <p className="mt-3 text-[15px] leading-relaxed text-mute">
                    {t("WhatsApp is opening with your request for")} <strong className="text-ink">{done}</strong>. {t("Press send there and BCP will confirm your 5% offer.")}
                  </p>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
                    <a href={waLink(`Hi Balloon Connect Photography, I'd like to claim the 5% offer. My name: ${doneName}. My mobile number (WhatsApp): ${done}`)} target="_blank" rel="noreferrer" className="btn-primary">{t("Open WhatsApp again")}</a>
                    <button type="button" onClick={() => setOpen(false)} className="btn-ghost"><T>Continue browsing</T></button>
                  </div>
                </div>
              ) : (
                <form onSubmit={submit} noValidate>
                  <span className="inline-block rounded-[3px] bg-flame/15 px-2.5 py-1 text-[11px] font-medium uppercase tracking-label text-flame-strong">{t("Limited time offer")}</span>
                  <h2 id="offer-title" className="mt-4 font-display text-[clamp(2.4rem,2rem+2vw,3.4rem)] leading-none">{t("Get 5% Off")}</h2>
                  <p className="mt-3 max-w-[34ch] text-[15px] leading-relaxed text-mute">
                    {t("on your photography booking — weddings, maternity, baby shoots and celebrations. Share your name and mobile number and we'll send you the offer.")}
                  </p>
                  <p className="mt-5 inline-block rounded-[3px] border border-dashed border-ink/35 px-3 py-2 text-[13px] uppercase tracking-label">
                    {t("Offer:")} <strong>{t("5% off")}</strong> {t("your booking")}
                  </p>

                  <label htmlFor="offer-name" className="label mt-7 block">{t("Your name")}</label>
                  <input
                    ref={nameInput}
                    id="offer-name"
                    type="text"
                    autoComplete="name"
                    placeholder={t("Your name")}
                    value={name}
                    onChange={(e) => { setName(e.target.value); if (nameError) setNameError(""); }}
                    aria-invalid={!!nameError}
                    aria-describedby={nameError ? "offer-name-err" : undefined}
                    className="mt-2 h-14 w-full rounded-[4px] border border-line bg-paper px-4 text-[16px] outline-none placeholder:text-mute focus:border-ink"
                    data-testid="offer-name"
                  />
                  {nameError && <p id="offer-name-err" role="alert" className="mt-2 text-[13px] text-flame-strong" data-testid="offer-name-error">{t(nameError)}</p>}

                  <label htmlFor="offer-wa" className="label mt-5 block">{t("Your mobile number (WhatsApp)")}</label>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <div className="flex min-w-0 flex-1 items-center rounded-[4px] border border-line bg-paper focus-within:border-ink aria-[invalid=true]:border-flame-strong" aria-invalid={!!error}>
                      <span className="select-none pl-4 pr-1 text-[16px] text-mute">+91</span>
                      <input
                        ref={input}
                        id="offer-wa"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        placeholder="98765 43210"
                        value={number}
                        onChange={(e) => {
                          setNumber(e.target.value);
                          if (error) setError("");
                        }}
                        aria-invalid={!!error}
                        aria-describedby={error ? "offer-err" : undefined}
                        className="h-14 min-w-0 flex-1 bg-transparent px-2 text-[16px] outline-none placeholder:text-mute"
                        data-testid="offer-input"
                      />
                    </div>
                    <button type="submit" className="btn-primary !min-h-[56px] shrink-0" data-testid="offer-submit">{t("Claim offer")}</button>
                  </div>
                  {error && <p id="offer-err" role="alert" className="mt-2 text-[13px] text-flame-strong" data-testid="offer-error">{t(error)}</p>}

                  <label className="mt-5 flex cursor-pointer items-start gap-3 text-[14px]">
                    <input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#4D1224]" data-testid="offer-updates" />
                    <span>{t("Also send me updates and offers on WhatsApp")}</span>
                  </label>
                  <p className="mt-5 text-[12px] leading-relaxed text-mute">
                    {t("Your number is sent to BCP in a WhatsApp message you send yourself — nothing is stored on this website. BCP confirms the offer and your date on WhatsApp.")}
                  </p>
                </form>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
}
