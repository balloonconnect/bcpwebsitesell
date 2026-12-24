"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { waLink } from "@/data/catalog";
import { EASE } from "./AnimationWrapper";
import { T, useLang } from "@/lib/i18n";

type Fields = { name: string; email: string; subject: string; message: string };
type Errors = Partial<Record<keyof Fields, string>>;

const SUBJECTS: Record<string, string> = {
  wedding: "Wedding",
  engagement: "Engagement / pre-wedding",
  maternity: "Maternity",
  baby: "Baby, newborn or kids",
  celebration: "Baby shower, puberty or other function",
  albums: "Albums, frames or films",
  other: "Something else",
};

/** Optional: set NEXT_PUBLIC_CONTACT_ENDPOINT (Formspree, Basin, your API…) to also post messages to a form service.
 *  Without it, the message is delivered to BCP through WhatsApp. */
const ENDPOINT = process.env.NEXT_PUBLIC_CONTACT_ENDPOINT || "";

export function validateContact(f: Fields): Errors {
  const e: Errors = {};
  if (f.name.trim().length < 2) e.name = "Please enter your name.";
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = "Please enter a valid email address.";
  if (!f.subject) e.subject = "Please choose a subject.";
  if (f.message.trim().length < 10) e.message = "Your message should be at least 10 characters.";
  return e;
}

export default function ContactForm() {
  const { t } = useLang();
  const [f, setF] = useState<Fields>({ name: "", email: "", subject: "", message: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    if (errors[k]) setErrors((p) => ({ ...p, [k]: undefined }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateContact(f);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`cf-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setState("sending");
    try {
      if (ENDPOINT) {
        const r = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(f) });
        if (!r.ok) throw new Error();
      } else {
        const text = `Hi Balloon Connect Photography, I'd like to enquire about: ${SUBJECTS[f.subject] ?? f.subject}.\n\n${f.message.trim()}\n\nName: ${f.name.trim()}\nEmail: ${f.email.trim()}`;
        window.open(waLink(text), "_blank", "noopener");
      }
      setState("sent");
    } catch {
      setState("failed");
    }
  };

  const Err = ({ k }: { k: keyof Fields }) => (
    <AnimatePresence>
      {errors[k] && (
        <motion.p id={`cf-${k}-err`} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2 text-xs text-clay" role="alert">
          {t(errors[k]!)}
        </motion.p>
      )}
    </AnimatePresence>
  );

  return (
    <AnimatePresence mode="wait">
      {state === "sent" ? (
        <motion.div key="ok" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} className="bg-bone p-10" role="status" data-testid="contact-success">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-paper"><Check size={20} /></span>
          <p className="mt-6 font-display text-4xl">{t("Thank you,")} {f.name.split(" ")[0]}.</p>
          <p className="mt-3 text-[15px] text-mute">
            {t(ENDPOINT ? "Your message has been sent. You'll hear back soon." : "WhatsApp is opening with your message — press send there and BCP will reply soon.")}
          </p>
          <button onClick={() => { setF({ name: "", email: "", subject: "", message: "" }); setState("idle"); }} className="btn-ghost mt-8">
            {t("Send another")}
          </button>
        </motion.div>
      ) : (
        <motion.form key="form" onSubmit={submit} noValidate exit={{ opacity: 0, y: -10 }} className="space-y-8" data-testid="contact-form">
          <div className="grid gap-8 sm:grid-cols-2">
            <div>
              <label htmlFor="cf-name" className="label">{t("Name")}</label>
              <input id="cf-name" className="field" value={f.name} onChange={set("name")} aria-invalid={!!errors.name} aria-describedby="cf-name-err" autoComplete="name" />
              <Err k="name" />
            </div>
            <div>
              <label htmlFor="cf-email" className="label">{t("Email")}</label>
              <input id="cf-email" type="email" className="field" value={f.email} onChange={set("email")} aria-invalid={!!errors.email} aria-describedby="cf-email-err" autoComplete="email" />
              <Err k="email" />
            </div>
          </div>
          <div>
            <label htmlFor="cf-subject" className="label">{t("Subject")}</label>
            <select id="cf-subject" className="field appearance-none" value={f.subject} onChange={set("subject")} aria-invalid={!!errors.subject} aria-describedby="cf-subject-err">
              <option value="">{t("Choose…")}</option>
              {Object.entries(SUBJECTS).map(([v, l]) => (
                <option key={v} value={v}>{t(l)}</option>
              ))}
            </select>
            <Err k="subject" />
          </div>
          <div>
            <label htmlFor="cf-message" className="label">{t("Message")}</label>
            <textarea id="cf-message" rows={6} className="field resize-none" value={f.message} onChange={set("message")} aria-invalid={!!errors.message} aria-describedby="cf-message-err" />
            <Err k="message" />
          </div>
          {state === "failed" && <p className="text-sm text-clay" role="alert">{t("Something went wrong. Please try again or email directly.")}</p>}
          <button className="btn-primary w-full sm:w-auto" disabled={state === "sending"} data-testid="contact-submit">
            {state === "sending" ? (<><Loader2 size={16} className="mr-2 animate-spin" /> {t("Sending…")}</>) : t("Send message")}
          </button>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
