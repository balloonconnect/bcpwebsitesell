import { DEFAULT_STUDIO } from "./defaults";
import type { StudioSettings } from "./types";

type DeepPartial<T> = { [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** Merge an override over the defaults, one level of nested objects deep. Arrays are replaced, not merged. */
export function mergeStudio(base: StudioSettings, over: DeepPartial<StudioSettings>): StudioSettings {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined || v === null) continue;
    const cur = (base as Record<string, unknown>)[k];
    out[k] = cur && typeof cur === "object" && !Array.isArray(cur) && typeof v === "object" && !Array.isArray(v) ? { ...(cur as object), ...(v as object) } : v;
  }
  return out as StudioSettings;
}

/** Read the studio's own settings from `NEXT_PUBLIC_STUDIO_CONFIG` (a JSON string set in the host's environment).
 *  A broken value falls back to the defaults instead of breaking the build. */
export function readStudio(raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_CONFIG): StudioSettings {
  if (!raw) return DEFAULT_STUDIO;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return DEFAULT_STUDIO;
    return mergeStudio(DEFAULT_STUDIO, parsed);
  } catch {
    return DEFAULT_STUDIO;
  }
}

/** The studio this deployment serves. */
export const studio: StudioSettings = readStudio();
