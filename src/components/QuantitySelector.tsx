"use client";

import { Minus, Plus } from "lucide-react";
import { useLang } from "@/lib/i18n";

export default function QuantitySelector({
  value,
  onChange,
  min = 1,
  max = 10,
  size = "md",
  label = "Quantity",
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  size?: "sm" | "md";
  label?: string;
}) {
  const { t } = useLang();
  const h = size === "sm" ? "h-9" : "h-12";
  return (
    <div className={`inline-flex ${h} items-center border border-line`} role="group" aria-label={t(label)}>
      <button
        type="button"
        className="grid h-full w-10 place-items-center transition-colors hover:bg-bone disabled:opacity-30"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={t("Decrease quantity")}
      >
        <Minus size={14} strokeWidth={1.5} />
      </button>
      <span className="w-8 text-center text-sm tabular-nums" aria-live="polite" data-testid="qty-value">
        {value}
      </span>
      <button
        type="button"
        className="grid h-full w-10 place-items-center transition-colors hover:bg-bone disabled:opacity-30"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={t("Increase quantity")}
      >
        <Plus size={14} strokeWidth={1.5} />
      </button>
    </div>
  );
}
