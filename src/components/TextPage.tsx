import { SplitText } from "./AnimationWrapper";
import { T } from "@/lib/i18n";

/** Shared layout for the Privacy and Terms pages. */
export default function TextPage({ title, eyebrow, children }: { title: string; eyebrow?: string; children: React.ReactNode }) {
  return (
    <div className="px-[var(--gutter)] pt-[calc(var(--header-h)+3rem)]">
      <div className="mx-auto max-w-[760px]">
        {eyebrow && <p className="eyebrow"><T>{eyebrow}</T></p>}
        <h1 className="display-l mt-3 font-display"><SplitText text={title} /></h1>
        <div className="prose-page mt-8">{children}</div>
      </div>
    </div>
  );
}
