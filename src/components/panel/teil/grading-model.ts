import {
  TEIL_BAND_MAX,
  TEIL_CRITERION_LABEL_DE,
  TEIL_RUBRIC_CRITERIA,
  TEIL_TEACHER_ONLY_CRITERIA,
  parseTeilBands,
  taskPoints,
  type TeilBands,
  type TeilGradingView,
  type TeilProductiveScoring,
  type TeilRubricProposal,
} from "@/lib/exam/teil/rubric";

/*
 * Grading a Teil exam's writing or speaking answer (plan 2026-12-04, P4.2): bands 0-4 per criterion, which a teacher
 * confirms or sets. Pure and free of server imports, so the server actions check exactly what the grading form offers
 * and the form (a client component) can import it. Points per criterion are band / 4 x the criterion's maximum.
 */

export type TeilGradingStatus = TeilGradingView["status"];

export const isTeilDecidedStatus = (s: TeilGradingStatus): boolean => s === "CONFIRMED" || s === "OVERRIDDEN";

const BAND_PREFIX = "band.";

/** The form field that carries one criterion's band. */
export const bandField = (criterion: string): string => `${BAND_PREFIX}${criterion}`;

/** The minimum length of a reason, as for every other change of a teacher's decision. */
export const MIN_REASON_LENGTH = 3;
export const reasonOk = (reason: string): boolean => reason.trim().length >= MIN_REASON_LENGTH;

const isBand = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= TEIL_BAND_MAX;

/** A whole band 0-4 as typed in a form field; anything else ("", "2.5", "5", " 3") is null. */
export function wholeBand(raw: FormDataEntryValue | null | undefined): number | null {
  if (typeof raw !== "string" || !/^\d$/.test(raw)) return null;
  const n = Number(raw);
  return isBand(n) ? n : null;
}

/** Every criterion's band from a submitted form (`band.<criterion>`); a field for a criterion the scoring kind lacks refuses it. */
export function readTeilBands(scoring: TeilProductiveScoring, form: FormData): { ok: true; bands: TeilBands } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (!key.startsWith(BAND_PREFIX)) continue;
    const id = key.slice(BAND_PREFIX.length);
    // parseTeilBands reads a numeric string; a field that is not one digit is passed on as is and refused there.
    raw[id] = wholeBand(value) ?? (typeof value === "string" && value !== "" ? `invalid:${value}` : value);
  }
  return parseTeilBands(scoring, raw);
}

/** The proposal's band per criterion, and the criteria it left without one (teacher-only ones, or a broken answer). */
export function proposedBands(scoring: TeilProductiveScoring, proposal: TeilRubricProposal | null | undefined): { bands: Partial<TeilBands>; open: string[] } {
  const bands: Partial<TeilBands> = {};
  const open: string[] = [];
  for (const id of TEIL_RUBRIC_CRITERIA[scoring]) {
    const band = proposal?.criteria.find((c) => c.id === id)?.band;
    if (isBand(band)) bands[id] = band;
    else open.push(id);
  }
  return { bands, open };
}

/**
 * Confirming the proposal as it stands (plan P4.2: refused while a teacher-only criterion has no band). A criterion
 * the AI judged keeps its band (a form sending another one is a change: own action, with a reason); a criterion it
 * left open, typically intelligibility, takes the band the teacher sends, which is required.
 */
export function confirmTeilBands(
  scoring: TeilProductiveScoring,
  proposal: TeilRubricProposal | null | undefined,
  form: FormData,
): { ok: true; bands: TeilBands; filled: string[] } | { ok: false; code: "CHANGED" | "OPEN" } {
  const { bands: proposed, open } = proposedBands(scoring, proposal);
  const bands: TeilBands = {};
  for (const id of TEIL_RUBRIC_CRITERIA[scoring]) {
    const raw = form.get(bandField(id));
    if (!open.includes(id)) {
      if (raw !== null && raw !== "" && wholeBand(raw) !== proposed[id]) return { ok: false, code: "CHANGED" };
      bands[id] = proposed[id]!;
      continue;
    }
    const n = wholeBand(raw);
    if (n === null) return { ok: false, code: "OPEN" };
    bands[id] = n;
  }
  return { ok: true, bands, filled: open };
}

/** One row of the grading form. */
export type TeilEditorCriterion = {
  id: string;
  /** German name (TEIL_CRITERION_LABEL_DE). */
  label: string;
  /** The criterion's maximum points (the template's `criteria`). */
  max: number;
  /** The AI's band; null when it did not judge this criterion. */
  proposed: number | null;
  rationale: string | null;
  /** Judged from the recording by the teacher only (plan D10). */
  teacherOnly: boolean;
};

export function teilEditorCriteria(scoring: TeilProductiveScoring, criteria: Record<string, number>, proposal: TeilRubricProposal | null | undefined): TeilEditorCriterion[] {
  const { bands } = proposedBands(scoring, proposal);
  return TEIL_RUBRIC_CRITERIA[scoring].map((id) => ({
    id,
    label: TEIL_CRITERION_LABEL_DE[id] ?? id,
    max: criteria[id] ?? 0,
    proposed: bands[id] ?? null,
    rationale: proposal?.criteria.find((c) => c.id === id)?.rationale || null,
    teacherOnly: TEIL_TEACHER_ONLY_CRITERIA.includes(id),
  }));
}

/** A task's points for the bands as they stand; null while a criterion has none. */
export const bandsPoints = (criteria: Record<string, number>, bands: Partial<Record<string, number | null>>): number | null => taskPoints(criteria, bands);

export type TeilEditorState = {
  scoring: TeilProductiveScoring;
  status: TeilGradingStatus;
  proposal: TeilRubricProposal | null;
  /** The teacher's bands once decided. */
  decided: TeilBands | null;
  /** The pickers as they stand; a criterion nobody picked is absent. */
  picks: Partial<TeilBands>;
  reason: string;
};

export type TeilEditorAction = { kind: "confirm" } | { kind: "change" } | { kind: "none"; why: "INCOMPLETE" | "REASON" | "NO_CHANGE" };

/** The bands the pickers start from: the teacher's when decided, else the AI's (a criterion it left open starts empty). */
export function startingBands(state: Pick<TeilEditorState, "scoring" | "decided" | "proposal">): Partial<TeilBands> {
  return state.decided ? { ...state.decided } : proposedBands(state.scoring, state.proposal).bands;
}

const sameBands = (scoring: TeilProductiveScoring, a: Partial<TeilBands>, b: Partial<TeilBands>): boolean =>
  TEIL_RUBRIC_CRITERIA[scoring].every((id) => (a[id] ?? null) === (b[id] ?? null));

/**
 * What the form's one button does, so the screen never offers a button the server refuses. Confirm: the pickers agree
 * with every band the AI gave (a criterion it left open may be filled in). Any other change needs a reason.
 */
export function teilEditorAction(state: TeilEditorState): TeilEditorAction {
  const ids = TEIL_RUBRIC_CRITERIA[state.scoring];
  if (!ids.every((id) => isBand(state.picks[id]))) return { kind: "none", why: "INCOMPLETE" };
  if (state.decided) {
    if (sameBands(state.scoring, state.picks, state.decided)) return { kind: "none", why: "NO_CHANGE" };
    return reasonOk(state.reason) ? { kind: "change" } : { kind: "none", why: "REASON" };
  }
  const { bands: proposed } = proposedBands(state.scoring, state.proposal);
  const usable = state.status === "AI_PROPOSED" && state.proposal !== null;
  const changed = ids.some((id) => id in proposed && proposed[id] !== state.picks[id]);
  if (usable && !changed) return { kind: "confirm" };
  return reasonOk(state.reason) ? { kind: "change" } : { kind: "none", why: "REASON" };
}

/** Whether the form asks for a reason: no proposal to confirm, or a band that differs from the AI's or the teacher's. */
export function teilNeedsReason(state: TeilEditorState): boolean {
  if (!state.decided && !(state.status === "AI_PROPOSED" && state.proposal)) return true;
  const base = state.decided ?? proposedBands(state.scoring, state.proposal).bands;
  return TEIL_RUBRIC_CRITERIA[state.scoring].some((id) => isBand(base[id]) && state.picks[id] !== base[id]);
}
