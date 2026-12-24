"use client";

import { ArrowLeft, Download, MessageCircle, Send, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { answer, GREETING, STARTER_CHIPS, type ChatAction } from "@/lib/chat/knowledge";
import { CHIPS, respond, startConversation } from "@/lib/package/assistant";
import { computeQuote, eventName, formatDate, formatINR, formatTime } from "@/lib/package/engine";
import { whatsappUrl } from "@/lib/package/message";
import { parseMessage } from "@/lib/package/parse";
import { stateFromRecommendation } from "@/lib/package/recommend";
import { usePackage } from "@/lib/package/store";
import { normalizeWhatsApp } from "@/lib/package/validate";
import { serviceById } from "@/data/pricing";
import { OPEN_CHAT_EVENT } from "./ChatButton";
import { useLang } from "@/lib/i18n";

interface Msg {
  id: number;
  from: "bot" | "user";
  text: string;
  actions?: ChatAction[];
  chips?: string[];
}

let mid = 0;
const mk = (from: Msg["from"], text: string, extra: Partial<Msg> = {}): Msg => ({ id: ++mid, from, text, ...extra });

const bubble = (from: "bot" | "user") =>
  `max-w-[88%] whitespace-pre-line rounded-[12px] px-3.5 py-2.5 text-[14px] leading-relaxed ${from === "user" ? "bg-flame text-white" : "bg-white"}`;
const pill = "rounded-full border border-ink/25 bg-white px-3.5 py-2 text-[12px] uppercase tracking-label transition-colors hover:bg-ink hover:text-paper";
const chipCls = "rounded-full border border-line bg-white px-3 py-1.5 text-[12px] transition-colors hover:border-flame";

const download = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const cityOf = (venue: string) => venue.split(",").map((x) => x.trim()).filter(Boolean).pop() ?? "";

/**
 * Floating assistant on every page. It first asks for the visitor's name and mobile number, then answers questions about BCP
 * and plans custom packages: price estimate, PDF quotation and a WhatsApp booking enquiry — all inside the chat.
 */
export default function FloatingChat() {
  const { t, lang } = useLang();
  const day = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m && lang === "ta" ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("ta-IN", { day: "numeric", month: "long", year: "numeric" }) : formatDate(iso); };
  const path = usePathname();
  const onHome = path === "/"; // home shows the chat button in the social stack instead
  const { assistant: a, setAssistant, contact, setContact, ready } = usePackage();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState(false);
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>(() => [mk("bot", GREETING, { chips: STARTER_CHIPS })]);
  const [cName, setCName] = useState("");
  const [cMobile, setCMobile] = useState("");
  const [cError, setCError] = useState("");
  const [status, setStatus] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const lastQuestion = useRef("");
  const pendingPlan = useRef<{ seed: string; label?: string } | null>(null);
  const wasOpen = useRef(false);

  const startPlan = (seed: string, label?: string) => {
    const p = seed ? parseMessage(seed, new Date()) : null;
    setAssistant(() => {
      const base = startConversation();
      if (label) base.messages.splice(1, 0, { id: ++mid, from: "bot", text: `Let's customise the ${label} for your celebration.` });
      return p && (p.events?.length || p.budget) ? respond(base, seed) : base;
    });
    setStatus("");
    setPlan(true);
  };

  useEffect(() => {
    const o = (e: Event) => {
      setOpen(true);
      const d = (e as CustomEvent).detail as { plan?: boolean; seed?: string; label?: string } | undefined;
      if (!d?.plan) return;
      if (contactRef.current) startPlan(d.seed ?? "", d.label);
      else pendingPlan.current = { seed: d.seed ?? "", label: d.label };
    };
    window.addEventListener(OPEN_CHAT_EVENT, o);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, o);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const contactRef = useRef(contact);
  contactRef.current = contact;

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [msgs, open, plan, a.messages.length, a.rec, status]);

  useEffect(() => {
    if (!open && wasOpen.current) (fab.current ?? document.querySelector<HTMLElement>("[data-testid=chat-social]"))?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !ready) return;
    (contact ? input.current : nameInput.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, plan, contact, ready]);

  const submitContact = (e: React.FormEvent) => {
    e.preventDefault();
    const name = cName.trim().replace(/\s+/g, " ");
    const mobile = normalizeWhatsApp(cMobile);
    if (name.length < 2) {
      setCError("Please enter your name.");
      nameInput.current?.focus();
      return;
    }
    if (!mobile) {
      setCError("Enter a valid 10-digit mobile number, e.g. 98765 43210.");
      return;
    }
    setCError("");
    setContact({ name, mobile });
    const first = name.split(" ")[0];
    const pending = pendingPlan.current;
    pendingPlan.current = null;
    if (pending) {
      startPlan(pending.seed, pending.label);
    } else {
      setMsgs((m) => [...m, mk("bot", `Thanks, ${first}! Ask me anything about BCP — or tell me about your celebration and I'll build your package and quotation.`, { chips: STARTER_CHIPS })]);
    }
  };

  const send = (raw: string) => {
    const q = raw.trim();
    if (!q || !contact) return;
    setText("");
    if (plan) {
      setAssistant((s) => respond(s, q));
      return;
    }
    const reply = answer(q);
    lastQuestion.current = q;
    setMsgs((m) => [...m, mk("user", q), mk("bot", reply.text, { actions: reply.actions, chips: reply.chips })]);
  };

  const act = (x: ChatAction) => {
    if (x.plan) startPlan(lastQuestion.current);
    else if (x.href && !x.external) setOpen(false);
  };

  /* ── planner result: the customer's package, priced from the rate card ── */
  const rec = a.rec;
  const accepted = rec ? a.items.filter((i) => !a.removed.includes(i.id)) : [];
  const st =
    rec && contact
      ? (() => {
          const s = stateFromRecommendation(rec, accepted, rec.notes);
          return { ...s, customer: { ...s.customer, name: contact.name, whatsapp: contact.mobile, city: cityOf(rec.events.find((e) => e.venue)?.venue ?? "") || "—" } };
        })()
      : null;
  const q = st ? computeQuote(st) : null;
  const diff = rec?.budget !== undefined && q ? rec.budget - q.total : null;

  const downloadPdf = async () => {
    if (!st) return;
    setPdfBusy(true);
    setStatus("");
    try {
      const { buildQuotationPdf } = await import("@/lib/package/pdf");
      download(await buildQuotationPdf(st), "BCP-Package-Quotation.pdf");
      setStatus("Your quotation has been downloaded.");
    } catch {
      setStatus("Sorry, I couldn't create the PDF. You can still send the package to BCP on WhatsApp.");
    }
    setPdfBusy(false);
  };

  const book = () => {
    if (!st) return;
    window.open(whatsappUrl(st), "_blank", "noopener,noreferrer");
    setStatus("WhatsApp opened with your package. Press send there — BCP will check availability and confirm. Your date is not booked until BCP confirms.");
  };

  const planChips = !rec && a.expecting ? CHIPS[a.expecting] : undefined;

  return (
    <>
      {!open && !onHome && (
        <button
          ref={fab}
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("Chat with the BCP assistant")}
          aria-expanded={false}
          style={{ right: "max(1rem, env(safe-area-inset-right))", bottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
          className="fixed z-[35] grid h-12 w-12 place-items-center rounded-full bg-flame text-white shadow-[0_14px_34px_-12px_rgba(196,32,0,0.75)] transition-transform duration-300 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:h-14 sm:w-14"
          data-testid="chat-fab"
        >
          <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden />
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label={t("BCP assistant")}
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex h-[min(78dvh,640px)] flex-col overflow-hidden rounded-[14px] border border-line bg-paper shadow-[0_30px_80px_-30px_rgba(0,0,0,0.55)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[390px]"
          data-testid="float-chat"
        >
          <header className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-paper">
            <div className="flex min-w-0 items-center gap-2">
              {plan && (
                <button type="button" onClick={() => setPlan(false)} aria-label={t("Back to questions")} className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-paper/10" data-testid="fc-plan-back">
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              <div className="min-w-0">
                <p className="font-sans text-[15px] font-medium leading-tight">{plan ? t("Package planner") : t("BCP Assistant")}</p>
                <p className="text-[11px] leading-snug text-paper/70" data-testid="fc-mode">{t("Rule-based · answers only from BCP's published details")}</p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t("Close chat")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-paper/10" data-testid="fc-close">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={log} className="flex-1 space-y-3 overflow-y-auto bg-bone/50 px-4 py-4" role="log" aria-live="polite" aria-label={t("Conversation")} data-testid="fc-log">
            {!plan &&
              msgs.map((m, i) => (
                <div key={m.id} className={m.from === "user" ? "flex justify-end" : "flex flex-col items-start gap-2"}>
                  <p className={bubble(m.from)} data-testid={m.from === "user" ? "fc-user" : "fc-bot"}>{m.from === "bot" ? t(m.text) : m.text}</p>
                  {m.from === "bot" && m.actions && (
                    <div className="flex flex-wrap gap-2">
                      {m.actions.map((x) => {
                        if (x.plan) return <button key={x.label} type="button" onClick={() => act(x)} className={pill} data-testid="fc-action">{t(x.label)}</button>;
                        if (x.external) return <a key={x.label} href={x.href} target="_blank" rel="noreferrer" className={pill} data-testid="fc-action">{t(x.label)}</a>;
                        return <Link key={x.label} href={x.href as string} onClick={() => act(x)} className={pill} data-testid="fc-action">{t(x.label)}</Link>;
                      })}
                    </div>
                  )}
                  {m.from === "bot" && m.chips && contact && i === msgs.length - 1 && (
                    <div className="flex flex-wrap gap-2">
                      {m.chips.map((c) => (
                        <button key={c} type="button" onClick={() => send(c)} className={chipCls} data-testid="fc-chip">{t(c)}</button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {!plan && ready && !contact && (
              <p className={bubble("bot")} data-testid="fc-bot">{t("Before we start, may I have your name and mobile number? BCP uses them to send your quotation and reply on WhatsApp.")}</p>
            )}

            {plan && (
              <>
                {a.messages.map((m) => (
                  <div key={m.id} className={m.from === "user" ? "flex justify-end" : "flex justify-start"}>
                    <p className={bubble(m.from)} data-testid={m.from === "user" ? "fc-user" : "fc-bot"}>{m.from === "bot" ? t(m.text) : m.text}</p>
                  </div>
                ))}
                {planChips && (
                  <div className="flex flex-wrap gap-2" data-testid="fc-plan-chips">
                    {planChips.map((c) => (
                      <button key={c} type="button" onClick={() => send(c)} className={chipCls} data-testid="fc-chip">{t(c)}</button>
                    ))}
                  </div>
                )}
                {!rec && a.req.events.length > 0 && (
                  <button type="button" onClick={() => setAssistant((s) => respond(s, "that's all"))} className="text-[12px] uppercase tracking-label underline underline-offset-4" data-testid="fc-plan-now">
                    {t("Build my package now")}
                  </button>
                )}
                {rec && q && st && (
                  <div className="space-y-3 rounded-[12px] border border-line bg-white p-4 text-[14px]" data-testid="fc-plan">
                    <p className="label">{t("Your package & quotation")}</p>
                    <p className="text-[13px] text-mute" data-testid="fc-plan-customer">{t("For {n} · +91 {w}").replace("{n}", st.customer.name).replace("{w}", `${st.customer.whatsapp.slice(0, 5)} ${st.customer.whatsapp.slice(5)}`)}</p>
                    <ul className="space-y-2" data-testid="fc-plan-events">
                      {rec.events.map((ev) => (
                        <li key={ev.id}>
                          <p className="font-medium">{t(eventName(rec.events, ev))}</p>
                          <p className="text-[13px] text-mute">{[ev.date && day(ev.date), ev.start && ev.end && `${formatTime(ev.start)} – ${formatTime(ev.end)}`, ev.venue].filter(Boolean).join(" · ") || t("Date and time to be confirmed")}</p>
                          <ul className="mt-1 list-disc pl-5 text-[13px]">
                            {accepted.filter((i) => i.eventId === ev.id).map((i) => <li key={i.id}>{t(serviceById(i.serviceId)?.name ?? "")}{i.qty > 1 ? ` × ${i.qty}` : ""}</li>)}
                          </ul>
                        </li>
                      ))}
                    </ul>
                    {accepted.some((i) => !i.eventId) && (
                      <ul className="list-disc pl-5 text-[13px]" data-testid="fc-plan-extras">
                        {accepted.filter((i) => !i.eventId).map((i) => <li key={i.id}>{t(serviceById(i.serviceId)?.name ?? "")}{i.qty > 1 ? ` × ${i.qty}` : ""}</li>)}
                      </ul>
                    )}
                    <div className="border-t border-line pt-3">
                      <p className="flex items-baseline justify-between">
                        <span className="text-mute">{t("Estimated total")}</span>
                        <span className="font-display text-2xl" data-testid="fc-plan-total" data-value={q.total}>{formatINR(q.total)}</span>
                      </p>
                      <ul className="mt-2 space-y-1 text-[13px] text-mute" data-testid="fc-plan-schedule">
                        {q.schedule.map((s) => (
                          <li key={s.when} className="flex justify-between gap-3"><span>{t(s.when)} ({s.pct}%)</span><span>{formatINR(s.amount)}</span></li>
                        ))}
                      </ul>
                      {diff !== null && (
                        <p className="mt-2 text-[13px]" data-testid="fc-plan-diff">
                          {t(diff >= 0 ? "{a} under your budget of {b}" : "{a} over your budget of {b}").replace("{a}", formatINR(Math.abs(diff))).replace("{b}", formatINR(rec.budget as number))}
                        </p>
                      )}
                    </div>
                    {rec.notes.length > 0 && (
                      <ul className="space-y-1 text-[13px] text-mute" data-testid="fc-plan-notes">
                        {rec.notes.map((n) => <li key={n}>• {t(n)}</li>)}
                      </ul>
                    )}
                    {q.quoteLines.length > 0 && <p className="text-[13px] text-mute">{t("Quoted separately by BCP: {x}.").replace("{x}", q.quoteLines.map((l) => t(l.label)).join(", "))}</p>}
                    <p className="text-[12px] text-mute">{t("Estimate only — not a confirmed booking. BCP confirms availability and the final price.")}</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={downloadPdf} disabled={pdfBusy} className="btn-ghost !min-h-[44px] !px-4 !text-[12px]" data-testid="fc-plan-pdf">
                        <Download className="h-4 w-4" />{pdfBusy ? t("Preparing…") : t("Download quotation")}
                      </button>
                      <button type="button" onClick={book} className="btn-primary !min-h-[44px] !px-4 !text-[12px]" data-testid="fc-plan-book">
                        <MessageCircle className="h-4 w-4" />{t("Book on WhatsApp")}
                      </button>
                      <button type="button" onClick={() => startPlan("")} className="px-2 text-[12px] uppercase tracking-label underline underline-offset-4" data-testid="fc-plan-restart">{t("Start over")}</button>
                    </div>
                    {status && <p className="text-[13px]" role="status" data-testid="fc-plan-status">{t(status)}</p>}
                  </div>
                )}
              </>
            )}
          </div>

          {ready && !contact ? (
            <form onSubmit={submitContact} noValidate className="space-y-2 border-t border-line bg-paper p-3" data-testid="fc-contact">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <label htmlFor="fc-cname" className="sr-only">{t("Your name")}</label>
                  <input ref={nameInput} id="fc-cname" value={cName} onChange={(e) => { setCName(e.target.value); setCError(""); }} placeholder={t("Your name")} autoComplete="name" className="field-box !h-11 w-full" data-testid="fc-contact-name" />
                </div>
                <div className="min-w-0 flex-1">
                  <label htmlFor="fc-cmobile" className="sr-only">{t("Your mobile number")}</label>
                  <input id="fc-cmobile" type="tel" inputMode="numeric" value={cMobile} onChange={(e) => { setCMobile(e.target.value); setCError(""); }} placeholder={t("Mobile number")} autoComplete="tel-national" className="field-box !h-11 w-full" data-testid="fc-contact-mobile" />
                </div>
              </div>
              {cError && <p role="alert" className="text-[13px] text-flame-strong" data-testid="fc-contact-error">{t(cError)}</p>}
              <button type="submit" className="btn-primary !min-h-[44px] w-full" data-testid="fc-contact-submit">{t("Start chat")}</button>
              <p className="text-[11px] leading-snug text-mute">{t("Saved in this browser only and used for your quotation and WhatsApp message.")}</p>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 border-t border-line bg-paper p-3">
              <label htmlFor="fc-input" className="sr-only">{t("Type your message")}</label>
              <input ref={input} id="fc-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={plan ? t("Type your answer…") : t("Ask about packages, booking…")} autoComplete="off" className="field-box !h-11 min-w-0 flex-1" data-testid="fc-input" />
              <button type="submit" aria-label={t("Send")} disabled={!text.trim()} className="btn-primary !min-h-[44px] !px-4" data-testid="fc-send">
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </section>
      )}
    </>
  );
}
