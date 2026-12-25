"use client";

import { useCallback, useEffect, useState } from "react";
import { friendlyError } from "@/lib/studio/api/errors";
import type { Me, StudioApi } from "@/lib/studio/api/types";

export type Ctx = {
  api: StudioApi;
  me: Me;
  /** Bumps whenever data changes, so tabs reload. */
  v: number;
  /** Run a change, show a message, and reload. Returns true on success. */
  act: (fn: () => Promise<unknown>, done: string) => Promise<boolean>;
};

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  useEffect(() => {
    let live = true;
    run().then((d) => { if (live) { setData(d); setError(""); } }).catch((e) => { if (live) setError(friendlyError(e)); });
    return () => { live = false; };
  }, [run]);
  return { data, error };
}

export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export const input = "w-full border border-line bg-paper px-3 py-2 text-[15px] outline-none focus:border-ink";
export const btn = "border border-ink px-4 py-2 text-[12px] uppercase tracking-label hover:bg-ink hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink";
export const btnSolid = "bg-ink px-4 py-2 text-[12px] uppercase tracking-label text-paper hover:opacity-85 disabled:opacity-40";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[13px] font-medium">
      {label}
      <span className="mt-1 block font-normal">{children}</span>
    </label>
  );
}

export function Locked({ what, plan }: { what: string; plan?: string }) {
  return (
    <div className="border border-line bg-bone p-6 text-[15px]" role="note">
      <p className="font-medium">{what} is not available.</p>
      <p className="mt-1 text-mute">{plan ? `It comes with the ${plan} plan.` : "Your role does not include it."}</p>
    </div>
  );
}

export const Err = ({ text }: { text: string }) => (text ? <p className="text-[14px] text-flame-strong" role="alert">{text}</p> : null);
export const Empty = ({ text }: { text: string }) => <p className="py-6 text-[15px] text-mute">{text}</p>;

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
