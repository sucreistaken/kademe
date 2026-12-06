import { adaptiveLevels } from "./blueprint";
import { levelIndex } from "./cefr";
import type { Cefr, ExamMode } from "./types";

/**
 * How often a listening clip may be played: the exam-wide setting, lowered by
 * the clip's own limit when it has one (real B2+ exams play some recordings
 * only once). Never below 1; a missing or invalid clip limit means the exam
 * setting, which is also what snapshots taken before the field existed mean.
 */
export function playsAllowed(examMax: number, clipMax: number | null | undefined): number {
  const clip = typeof clipMax === "number" && Number.isFinite(clipMax) ? clipMax : examMax;
  return Math.max(1, Math.min(examMax, clip));
}

/**
 * One more play of a recording, counted on each of its ids: the recording itself and its twins (a Teil part page plays
 * a recording two sets share once, page-group.ts). It has been played as often as its most played id; past `max` the
 * play is refused (null). Returns the play's number and the section run's new counts.
 */
export function countPlay(plays: Readonly<Record<string, number>>, ids: readonly string[], max: number): { used: number; plays: Record<string, number> } | null {
  const own = [...new Set(ids)];
  const before = Math.max(0, ...own.map((id) => plays[id] ?? 0));
  if (before >= max) return null;
  return { used: before + 1, plays: { ...plays, ...Object.fromEntries(own.map((id) => [id, before + 1])) } };
}

/**
 * Whether the listening section intro must stop promising the exam-wide number
 * for every recording. Only clips of B2 and above can play once (A1-B1 clips
 * never do), so the hint is shown when the exam setting is above 1 and the
 * levels the section can draw from (see adaptiveLevels: all levels in
 * PLACEMENT, the claimed level and its neighbours in verification) reach B2.
 */
export function introNeedsMixedPlaysRule(examMax: number, mode: ExamMode, claimed: Cefr | null): boolean {
  return examMax > 1 && adaptiveLevels(mode, claimed).some((l) => levelIndex(l) >= levelIndex("B2"));
}
