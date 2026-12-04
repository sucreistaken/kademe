import type { CandidateState, SectionSummary } from "@/lib/exam-flow";
import { dialogShape } from "@/lib/exam/teil/dialog";
import type { NavEntry } from "@/lib/exam/navigation";
import type { Section } from "@/lib/exam/types";

/**
 * What the candidate screens of a Teil exam decide without a browser (plan 2026-12-04, P3): which sitting a module
 * belongs to, the minutes per sitting, where a part begins in the progress strip and how a long think time is said.
 * `CandidateState.teil` marks a Teil exam; every screen tests it instead of `mode` (a Teil Abschlusstest is a
 * COURSE_TEST and must not look like the course test).
 */

/** True for a Teil exam's state. */
export const isTeil = (state: Pick<CandidateState, "teil">): boolean => !!state.teil;

/**
 * The sitting a module belongs to when the exam has two: L, SB and H first, W and S second. The same split as
 * `SITTING_OF` in src/lib/exam/teil/config.ts (kept apart because that module reads the whole template; the test
 * pins the two together).
 */
export function teilSittingOf(section: Section): 1 | 2 {
  return section === "WRITING" || section === "SPEAKING" ? 2 : 1;
}

export type SittingSummary = { sitting: 1 | 2; minutes: number; sections: Section[] };

/** The sittings of a two-sitting exam with their modules and minutes, in order; one entry for a one-sitting exam. */
export function sittingSummary(sections: ReadonlyArray<Pick<SectionSummary, "section" | "minutes">>, sittings: 1 | 2): SittingSummary[] {
  if (sittings === 1) return [{ sitting: 1, minutes: sections.reduce((a, s) => a + s.minutes, 0), sections: sections.map((s) => s.section) }];
  return ([1, 2] as const)
    .map((sitting) => {
      const own = sections.filter((s) => teilSittingOf(s.section) === sitting);
      return { sitting, minutes: own.reduce((a, s) => a + s.minutes, 0), sections: own.map((s) => s.section) };
    })
    .filter((s) => s.sections.length > 0);
}

/** The sitting the section on screen belongs to: the server's word when it gave one, else the module's split. */
export function currentSitting(state: Pick<CandidateState, "teil">, section: Section): 1 | 2 {
  if (!state.teil || state.teil.sittings === 1) return 1;
  return state.teil.sitting ?? teilSittingOf(section);
}

/** The second sitting still to sit, for its check page: its modules not yet done and their minutes. Null otherwise. */
export function sittingTwoAhead(state: Pick<CandidateState, "teil" | "sections">): { sections: Section[]; minutes: number } | null {
  if (!state.teil || state.teil.sittings !== 2 || state.teil.sitting !== 2) return null;
  const ahead = state.sections.filter((s) => teilSittingOf(s.section) === 2 && !s.done);
  if (ahead.length === 0) return null;
  return { sections: ahead.map((s) => s.section), minutes: ahead.reduce((a, s) => a + s.minutes, 0) };
}

/** How a duration is said: plain seconds below two minutes, minutes (and the odd seconds) from two minutes on. */
export type DurationParts = { kind: "SECONDS"; seconds: number } | { kind: "MINUTES"; minutes: number } | { kind: "MINUTES_SECONDS"; minutes: number; seconds: number };

export const MINUTES_FROM_SECONDS = 120;

export function durationParts(totalSeconds: number): DurationParts {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < MINUTES_FROM_SECONDS) return { kind: "SECONDS", seconds: s };
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return seconds === 0 ? { kind: "MINUTES", minutes } : { kind: "MINUTES_SECONDS", minutes, seconds };
}

/** A progress-strip entry; a Teil exam's entries name their part (`NavEntry.part`, the part id). */
export type PartNavEntry = NavEntry;

/**
 * The sequences that open a new part in the progress strip (every one after the first part's first): where a divider
 * goes. Empty when the entries name no parts (every exam that is not a Teil exam).
 */
export function partStarts(entries: readonly PartNavEntry[]): Set<number> {
  const out = new Set<number>();
  for (let i = 1; i < entries.length; i++) {
    const part = entries[i].part;
    if (part && entries[i - 1].part && part !== entries[i - 1].part) out.add(entries[i].sequence);
  }
  return out;
}

/**
 * The German words a dialogue part carries in the section intro's part list (D14), after its label: "Sprechen 3:
 * Gespräch mit einer Computerstimme". German in every interface language, like the part labels; the explanation under
 * the list is in the candidate's language.
 */
export const DIALOG_PART_NAME = "Gespräch mit einer Computerstimme";

/**
 * A part as the section intro lists it: its German label, and for a dialogue part of the level (the shapes table of
 * src/lib/exam/teil/dialog.ts, exactly the template's DIALOG parts) the dialogue words after it.
 */
export function teilPartChip(level: string | undefined, part: { id: string; label: string }): { label: string; dialog: boolean } {
  const dialog = !!level && dialogShape(level, part.id) !== null;
  return { label: dialog ? `${part.label}: ${DIALOG_PART_NAME}` : part.label, dialog };
}
