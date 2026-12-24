/** The delivery checklist is the package's own inclusion list: one step per line, word for word. */
export type Step = { t: string; d: boolean };

/** Steps that earlier versions added by default; they are replaced by the package lines. */
const LEGACY = [
  "Booking confirmed", "Shoot completed", "Photos culled and edited", "Photo gallery delivered", "Album selection received",
  "Album design shared for approval", "Album approved and sent to print", "Album delivered",
];

export const packageLines = (details: string[]) =>
  details.map((l) => l.replace(/^[\s\-•*✓✔]+/, "").trim().slice(0, 120)).filter(Boolean).filter((l, i, a) => a.indexOf(l) === i);

/** True when the list still holds old default steps or lacks a package line. */
export function needsSync(details: string[], existing: Step[]): boolean {
  const lines = packageLines(details);
  if (!lines.length) return false;
  const have = new Set(existing.map((x) => x.t.toLowerCase()));
  return existing.some((x) => LEGACY.includes(x.t)) || lines.some((l) => !have.has(l.toLowerCase()));
}

/** Package lines first (keeping what is already ticked), then any step the studio added by hand. Old default steps are dropped. */
export function checklistFromPackage(details: string[], existing: Step[] = []): Step[] {
  const lines = packageLines(details);
  const done = new Map(existing.map((x) => [x.t.toLowerCase(), x.d]));
  const fromPackage = lines.map((t) => ({ t, d: done.get(t.toLowerCase()) || false }));
  const taken = new Set(lines.map((l) => l.toLowerCase()));
  const manual = existing.filter((x) => !LEGACY.includes(x.t) && !taken.has(x.t.toLowerCase()));
  return [...fromPackage, ...manual];
}
