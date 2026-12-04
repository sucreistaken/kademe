import type { OverrideEntry } from "../course/decisions";

/*
 * The teacher's two Teil decisions kept in `exam_results.skill_overrides` (plan D14, D11), in the `FinalSkill` shape
 * like the course outcome override: `level` holds "PARTIAL" / "NOT_PASSED" (closing an open result) or "CHECKED"
 * (the unmatched short answers were looked at). No column or migration needed; other keys of the map are ignored.
 */

export const TEIL_CLOSE_KEY = "TEIL_CLOSE";
export const TEIL_SHORT_CHECKED_KEY = "TEIL_SHORT_CHECKED";

export type TeilClose = { as: "PARTIAL" | "NOT_PASSED"; reason: string; userId: string; at: string };

/** How the teacher closed an open result, or null. */
export function teilCloseOf(overrides: Record<string, OverrideEntry> | null | undefined): TeilClose | null {
  const entry = overrides?.[TEIL_CLOSE_KEY];
  if (!entry || (entry.level !== "PARTIAL" && entry.level !== "NOT_PASSED")) return null;
  return { as: entry.level, reason: entry.reason ?? "", userId: entry.userId ?? "", at: entry.at };
}

/** Whether (and by whom) the unmatched short answers were marked checked, or null. */
export function teilShortsCheckedOf(overrides: Record<string, OverrideEntry> | null | undefined): { userId: string; at: string } | null {
  const entry = overrides?.[TEIL_SHORT_CHECKED_KEY];
  if (!entry || entry.level !== "CHECKED") return null;
  return { userId: entry.userId ?? "", at: entry.at };
}

/** The `skill_overrides[TEIL_CLOSE_KEY]` entry for closing an open result. */
export function teilCloseEntry(input: { as: "PARTIAL" | "NOT_PASSED"; reason: string; userId: string; at?: Date }): OverrideEntry {
  return { level: input.as, decider: "TEACHER", userId: input.userId, reason: input.reason, at: (input.at ?? new Date()).toISOString() };
}

/** The `skill_overrides[TEIL_SHORT_CHECKED_KEY]` entry for "short answers checked". */
export function teilShortsCheckedEntry(input: { userId: string; at?: Date }): OverrideEntry {
  return { level: "CHECKED", decider: "TEACHER", userId: input.userId, reason: null, at: (input.at ?? new Date()).toISOString() };
}
