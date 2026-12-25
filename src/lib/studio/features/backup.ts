export type BackupTables = Record<string, Record<string, unknown>[]>;
export type Backup = { version: 1; createdAt: string; studio: string; counts: Record<string, number>; checksum: string; data: BackupTables };

/** Small non-cryptographic checksum (FNV-1a) to catch a damaged or edited file. It is not a signature. */
export function checksum(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const SECRET_KEYS = /(secret|token|password|api_?key|service_?role)/i;
const strip = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => !SECRET_KEYS.test(k)));

/** Build a backup of the given tables. Any column that looks like a secret is left out. */
export function makeBackup(studio: string, data: BackupTables, now = new Date()): Backup {
  const clean: BackupTables = {};
  for (const [t, rows] of Object.entries(data)) clean[t] = rows.map(strip);
  return { version: 1, createdAt: now.toISOString(), studio, counts: Object.fromEntries(Object.entries(clean).map(([t, r]) => [t, r.length])), checksum: checksum(JSON.stringify(clean)), data: clean };
}

export type RestoreCheck = { ok: boolean; problems: string[] };

/** Check a backup file before restoring: shape, studio, row counts and checksum. */
export function validateBackup(b: unknown, expectedStudio: string): RestoreCheck {
  const problems: string[] = [];
  const x = b as Partial<Backup> | null;
  if (!x || typeof x !== "object" || x.version !== 1 || !x.data || typeof x.data !== "object") return { ok: false, problems: ["This is not a backup file from this app."] };
  if (x.studio !== expectedStudio) problems.push(`This backup belongs to "${x.studio}", not "${expectedStudio}".`);
  for (const [t, rows] of Object.entries(x.data)) if (x.counts?.[t] !== rows.length) problems.push(`Row count for ${t} does not match.`);
  if (x.checksum !== checksum(JSON.stringify(x.data))) problems.push("The file was changed or damaged after it was made.");
  return { ok: problems.length === 0, problems };
}

/** What a restore would change, compared with the current data: rows to add and rows that already exist (matched by id). */
export function restorePlan(current: BackupTables, backup: Backup): Record<string, { add: number; existing: number }> {
  const out: Record<string, { add: number; existing: number }> = {};
  for (const [t, rows] of Object.entries(backup.data)) {
    const ids = new Set((current[t] || []).map((r) => String(r.id)));
    const existing = rows.filter((r) => ids.has(String(r.id))).length;
    out[t] = { add: rows.length - existing, existing };
  }
  return out;
}
