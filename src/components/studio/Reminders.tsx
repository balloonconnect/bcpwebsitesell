"use client";

import { studio } from "@/lib/studio/config";
import { dueReminders, rupees } from "@/lib/studio/features/balance";
import { reviewRequestsDue, reviewText } from "@/lib/studio/features/reviews";
import { allowed } from "@/lib/studio/features/roles";
import { Empty, Err, Locked, btn, todayIST, useLoad, type Ctx } from "./ui";

const wa = (phone: string, text: string) => {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 ? "91" + d : d}?text=${encodeURIComponent(text)}`;
};

export default function Reminders({ ctx }: { ctx: Ctx }) {
  const can = allowed(ctx.me.role, "orders.edit");
  const { data: orders, error } = useLoad(() => ctx.api.orders(), [ctx.v]);
  const { data: sent } = useLoad(() => ctx.api.sentReminders(), [ctx.v]);
  if (!can) return <Locked what="Reminders" />;
  const today = todayIST();
  const settings = { name: ctx.me.studio.name, upi: studio.upi, phone: studio.phone, reminderDays: studio.reminderDays };
  const list = dueReminders((orders || []).filter((o) => o.stage !== "enquiry").map((o) => ({ reference: o.reference, customerName: o.customerName, phone: o.phone, eventDate: o.eventDate, total: o.total, paid: o.paid })), today, settings, sent || new Set());
  const reviews = reviewRequestsDue((orders || []).map((o) => ({ reference: o.reference, customerName: o.customerName, phone: o.phone, deliveredAt: o.deliveredAt, reviewSentAt: o.reviewSentAt })), today);
  const idOf = (ref: string) => (orders || []).find((o) => o.reference === ref)!.id;

  return (
    <div className="space-y-10">
      <Err text={error} />
      <section aria-label="Balance reminders">
        <h3 className="font-display text-xl">Balance reminders ({list.length})</h3>
        <p className="mt-1 text-[14px] text-mute">Sent {studio.reminderDays.filter((d) => d > 0).join(", ")} days before, on the day, and every day after the event while a balance is pending. You send them from your own WhatsApp.</p>
        {list.length === 0 && <Empty text="No balance reminders are due today." />}
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {list.map((r) => (
            <li key={r.reference} className="flex flex-wrap items-center gap-3 py-3 text-[15px]" data-reminder={r.reference}>
              <div className="min-w-[220px] flex-1">
                <p className="font-medium">{r.customerName} <span className="text-mute">· {r.reference}</span></p>
                <p className="text-[13px] text-mute">{rupees(r.balance)} pending · {r.kind === "overdue" ? `${-r.daysLeft} day(s) after the event` : r.kind === "today" ? "event today" : `event in ${r.daysLeft} day(s)`}</p>
              </div>
              {r.whatsappUrl ? <a className={btn} href={r.whatsappUrl} target="_blank" rel="noopener noreferrer">Open WhatsApp</a> : <span className="text-[13px] text-mute">No phone number</span>}
              <button className={btn} onClick={() => ctx.act(() => ctx.api.markReminderSent(idOf(r.reference), r.daysLeft < 0 ? `overdue-${today}` : String(r.daysLeft)), "Marked as sent")}>Mark sent</button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Review requests">
        <h3 className="font-display text-xl">Review requests ({reviews.length})</h3>
        <p className="mt-1 text-[14px] text-mute">Ask for a Google review 3 days after delivery.</p>
        {!studio.reviewUrl && <p className="mt-2 text-[14px] text-flame-strong">Add your Google review link in the setup wizard to enable these messages.</p>}
        {reviews.length === 0 && <Empty text="No review requests are due." />}
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {studio.reviewUrl && reviews.map((j) => (
            <li key={j.reference} className="flex flex-wrap items-center gap-3 py-3 text-[15px]" data-review={j.reference}>
              <p className="min-w-[220px] flex-1">{j.customerName} <span className="text-mute">· {j.reference} · delivered {j.deliveredAt}</span></p>
              <a className={btn} href={wa(j.phone, reviewText({ name: ctx.me.studio.name }, j, studio.reviewUrl))} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
              <button className={btn} onClick={() => ctx.act(() => ctx.api.markReviewSent(idOf(j.reference)), "Marked as sent")}>Mark sent</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
