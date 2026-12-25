"use client";

import { useState } from "react";
import { PLANS, planStatus, usageMeters } from "@/lib/studio/plans";
import { validateBackup } from "@/lib/studio/features/backup";
import { allowed } from "@/lib/studio/features/roles";
import { Err, btn, download, useLoad, type Ctx } from "./ui";

export default function Plan({ ctx }: { ctx: Ctx }) {
  const { data: usage, error } = useLoad(() => ctx.api.usage(), [ctx.v]);
  const [check, setCheck] = useState("");
  const st = planStatus({ planEndsAt: ctx.me.studio.planEndsAt });
  const plan = PLANS[ctx.me.studio.plan];
  const meters = usage ? usageMeters({ plan: ctx.me.studio.plan }, usage) : [];
  const owner = allowed(ctx.me.role, "backup.restore");

  return (
    <div className="space-y-10">
      <Err text={error} />
      <section aria-label="Your plan">
        <h3 className="font-display text-xl">{plan.name} plan</h3>
        <p className="mt-1 text-[15px] text-mute">{st.status === "active" ? (Number.isFinite(st.daysLeft) ? `${st.daysLeft} days left.` : "No end date set.") : st.status === "grace" ? "Ended. A short grace period is running, renew now to keep every feature." : "Ended. Only the basics work until you renew."}</p>
        <ul className="mt-4 space-y-3" aria-label="Usage">
          {meters.map((m) => (
            <li key={m.key} data-meter={m.key} data-state={m.state}>
              <div className="flex justify-between text-[14px]"><span>{m.label}</span><span>{m.used} of {Number.isFinite(m.limit) ? m.limit : "unlimited"}</span></div>
              <div className="mt-1 h-2 bg-bone"><div className={`h-2 ${m.state === "ok" ? "bg-ink" : "bg-flame-strong"}`} style={{ width: `${Math.min(100, Math.round(m.ratio * 100))}%` }} /></div>
              {m.upgradeTo && <p className="mt-1 text-[13px] text-flame-strong">{m.state === "full" ? "Limit reached." : "Close to the limit."} Upgrade to {PLANS[m.upgradeTo].name} for more.</p>}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Backup">
        <h3 className="font-display text-xl">Backup</h3>
        <p className="mt-1 text-[14px] text-mute">Download a copy of bookings, customers, payments and expenses. Keep it private: it holds customer phone numbers and payment details.</p>
        {owner ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className={btn} onClick={async () => { await ctx.act(async () => { const b = await ctx.api.backup(); download(`${ctx.me.studio.slug}-backup-${b.createdAt.slice(0, 10)}.json`, JSON.stringify(b), "application/json"); }, "Backup downloaded"); }}>Download backup</button>
            <label className="text-[13px]">Check a backup file <input type="file" accept="application/json" className="ml-2 text-[13px]" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { const r = validateBackup(JSON.parse(await f.text()), ctx.me.studio.slug); setCheck(r.ok ? "This backup is valid for this studio." : r.problems.join(" ")); } catch { setCheck("This is not a backup file from this app."); }
            }} /></label>
          </div>
        ) : <p className="mt-3 text-[14px] text-mute">Only an owner can download backups.</p>}
        {check && <p className="mt-2 text-[14px]" role="status">{check}</p>}
        <p className="mt-2 text-[13px] text-mute">Restoring from a file is not automated yet; the check above only confirms the file is intact.</p>
      </section>
    </div>
  );
}
