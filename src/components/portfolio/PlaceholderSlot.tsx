import { ImagePlus } from "lucide-react";
import { T, useLang } from "@/lib/i18n";

/** Clearly labelled temporary slot shown where real photos are still to be added. */
export default function PlaceholderSlot({ label, ratio = "aspect-[4/5]" }: { label: string; ratio?: string }) {
  return (
    <div
      className={`${ratio} flex flex-col items-center justify-center gap-3 rounded-[4px] border border-dashed border-ink/20 bg-bone/60 p-6 text-center`}
      data-testid="placeholder-slot"
    >
      <ImagePlus className="h-7 w-7 text-mute" strokeWidth={1.25} />
      <p className="font-display text-lg"><T>{label}</T></p>
      <p className="label"><T>Photos coming soon</T></p>
    </div>
  );
}
