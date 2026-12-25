export const STAGES = ["enquiry", "quote", "advance", "shoot", "album", "delivered"] as const;
export type BoardStage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<BoardStage, string> = { enquiry: "Enquiry", quote: "Quote sent", advance: "Advance paid", shoot: "Shoot done", album: "Album", delivered: "Delivered" };

export type Job = { reference: string; customerName: string; stage: BoardStage; total?: number; eventDate?: string };

export const isStage = (s: string): s is BoardStage => (STAGES as readonly string[]).includes(s);

/** A card may move one step forward, or back to any earlier step. Jumping forward over steps is refused so nothing is skipped by mistake. */
export function canMove(from: BoardStage, to: BoardStage): boolean {
  const a = STAGES.indexOf(from), b = STAGES.indexOf(to);
  return b <= a || b === a + 1;
}

export function groupByStage(jobs: Job[]): Record<BoardStage, Job[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as Job[]])) as Record<BoardStage, Job[]>;
  for (const j of jobs) if (isStage(j.stage)) out[j.stage].push(j);
  return out;
}

export const stageCounts = (jobs: Job[]) => Object.fromEntries(STAGES.map((s) => [s, jobs.filter((j) => j.stage === s).length])) as Record<BoardStage, number>;

/** Value sitting in each column, to show where money is waiting. */
export const stageValue = (jobs: Job[]) => Object.fromEntries(STAGES.map((s) => [s, jobs.filter((j) => j.stage === s).reduce((t, j) => t + (j.total || 0), 0)])) as Record<BoardStage, number>;
