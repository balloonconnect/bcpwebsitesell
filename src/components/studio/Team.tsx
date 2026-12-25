"use client";

import { useState } from "react";
import { allowed, canRemoveMember, ROLES, ROLE_LABEL, type Role } from "@/lib/studio/features/roles";
import { Empty, Err, Field, btn, btnSolid, input, useLoad, type Ctx } from "./ui";

export default function Team({ ctx }: { ctx: Ctx }) {
  const { data, error } = useLoad(() => ctx.api.members(), [ctx.v]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("frontdesk");
  const owner = allowed(ctx.me.role, "staff.manage");
  const list = data || [];
  return (
    <div className="space-y-8">
      <Err text={error} />
      <ul className="divide-y divide-line border-y border-line" aria-label="Team">
        {list.length === 0 && <Empty text="No one yet." />}
        {list.map((m) => (
          <li key={m.email} className="flex flex-wrap items-center gap-3 py-3 text-[15px]">
            <span className="min-w-[200px] flex-1">{m.email}{m.pending && <span className="ml-2 text-[12px] text-mute">invited, not signed in yet</span>}</span>
            <span className="text-mute">{ROLE_LABEL[m.role]}</span>
            {owner && <button className={btn} disabled={!m.pending && !canRemoveMember(list.filter((x) => !x.pending), m.email)} onClick={() => ctx.act(() => ctx.api.removeMember(m.email), "Removed")}>Remove</button>}
          </li>
        ))}
      </ul>
      {owner ? (
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); if (await ctx.act(() => ctx.api.invite(email, role), "Invite saved. They sign in with this email.")) setEmail(""); }}>
          <Field label="Email"><input className={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Role"><select className={input} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
          <div className="flex items-end"><button className={btnSolid}>Invite</button></div>
          <p className="text-[13px] text-mute sm:col-span-3">Owner: everything. Front desk: bookings and payments. Editor: view bookings and manage galleries.</p>
        </form>
      ) : <p className="text-[14px] text-mute">Only an owner can change the team.</p>}
    </div>
  );
}
