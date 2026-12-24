"use client";

import { animate, useReducedMotion } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { formatINR } from "@/lib/package/engine";
import { T, useLang } from "@/lib/i18n";

/** Price that counts smoothly to its new value (instant when reduced motion is on). */
export function Money({ value, className = "" }: { value: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || from.current === value) {
      setShown(value);
      from.current = value;
      return;
    }
    const c = animate(from.current, value, { duration: 0.45, ease: "easeOut", onUpdate: (v) => setShown(Math.round(v)), onComplete: () => setShown(value) });
    from.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return (
    <span className={`tabular-nums ${className}`} data-value={value}>
      {formatINR(shown)}
    </span>
  );
}

export function Stepper({ value, onChange, min = 1, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-paper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Decrease ${label}`} className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-bone disabled:opacity-30" data-testid="qty-dec">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <output className="min-w-[2ch] px-1 text-center text-[14px] tabular-nums" aria-live="polite" data-testid="qty-value">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Increase ${label}`} className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-bone disabled:opacity-30" data-testid="qty-inc">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function Field({ label, error, optional, children, htmlFor }: { label: string; error?: string; optional?: boolean; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label mb-2 flex items-center gap-2">
        {label}
        {optional && <span className="normal-case tracking-normal text-mute/70"><T>(optional)</T></span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] text-flame-strong" data-testid="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputCls = "field-box !h-12 w-full";

export function useFieldId() {
  return useId();
}

export function SectionHeading({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: string }) {
  const { t } = useLang();
  return (
    <div className="mb-8 max-w-[60ch]">
      {eyebrow && <p className="eyebrow flex items-center gap-3"><span className="diamond" />{t(eyebrow)}</p>}
      <h2 className="display-m mt-3 font-display">{t(title)}</h2>
      {children && <p className="mt-3 text-[15px] leading-relaxed text-mute">{t(children)}</p>}
    </div>
  );
}
