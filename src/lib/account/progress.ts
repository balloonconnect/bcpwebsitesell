import type { Order } from "./api";

export type StepState = "done" | "current" | "upcoming";
export type Step = { key: string; title: string; note: string; state: StepState };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parses the dates the portal returns: "dd MMM yyyy", "dd/mm/yyyy" and "yyyy-mm-dd". Returns null for anything else (free text in the sheet). */
export function parseEventDate(s: string): Date | null {
  const t = (s || "").trim();
  let m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(t);
  if (m) {
    const mi = MONTHS.indexOf(m[2].toLowerCase());
    return mi < 0 ? null : new Date(Number(m[3]), mi, Number(m[1]));
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

/** The studio's project stages, in order. A blank stage means the project is at "Booked". */
export const STAGES: { key: string; title: string; note: string }[] = [
  { key: "Booked", title: "Booked", note: "Your booking is confirmed with Balloon Connect Photography." },
  { key: "Shoot done", title: "Shoot done", note: "Your shoot is complete." },
  { key: "Copy files", title: "Copy files", note: "Files are copied and backed up safely." },
  { key: "Culling", title: "Culling", note: "We are picking the best frames." },
  { key: "Editing", title: "Editing", note: "Your selected photos are being edited." },
  { key: "Instagram prep", title: "Instagram prep", note: "Preparing your social-ready edits." },
  { key: "Album design", title: "Album design", note: "Your album layout is being designed." },
  { key: "Customer review", title: "Customer review", note: "Your album is ready for your review — approve it or send comments." },
  { key: "Delivered", title: "Delivered", note: "Everything is delivered. Thank you!" },
];

/** Project progress from the stage the studio sets. Nothing is guessed from dates or payments. */
export function deriveProgress(o: Order): Step[] {
  const idx = Math.max(0, STAGES.findIndex((s) => s.key === (o.stage || "Booked")));
  return STAGES.map((s, i) => ({
    key: s.key,
    title: s.title,
    note: s.note,
    state: i < idx || (i === idx && s.key === "Delivered") ? ("done" as const) : i === idx ? ("current" as const) : ("upcoming" as const),
  }));
}
