import type { TeilScoring } from "./types";

/*
 * Rubric bands for a Teil exam's writing and speaking tasks (plan 2026-12-04, F4): each criterion in bands 0-4, points =
 * band / 4 x the criterion's maximum (the template's `criteria`). The AI proposes bands (purpose TEIL_RUBRIC), a teacher
 * confirms or changes them, as in course tests. Pure and safe for client code.
 *
 * A grading row holds `teil_proposal` (the AI's or a rule's bands) and `teil_bands` (the teacher's, written when the
 * row becomes CONFIRMED or OVERRIDDEN). A task stands at the teacher's band where he set one and the proposal's
 * otherwise; a criterion with no band in either (intelligibility, plan D10) keeps the task, and so the skill, pending.
 */

export type TeilProductiveScoring = Exclude<TeilScoring, "OBJECTIVE_KEY" | "FORM_KEY">;

export const TEIL_RUBRIC_CRITERIA: Record<TeilProductiveScoring, readonly string[]> = {
  W_TEXT: ["task_content", "coherence", "lexis", "grammar", "register"],
  W_SOURCE_SUMMARY: ["source_accuracy_and_coverage", "synthesis_coherence", "lexis", "grammar", "register"],
  S_MONOLOGUE: ["task_content", "coherence_fluency", "lexis", "grammar", "intelligibility"],
  S_DIALOGUE: ["task_content", "interaction", "lexis", "grammar", "intelligibility_fluency"],
  S_SOURCE_SUMMARY: ["source_accuracy", "coherence_fluency", "lexis", "grammar", "intelligibility"],
};

/** Judged from the recording by the teacher only; the AI proposes null (plan D10). */
export const TEIL_TEACHER_ONLY_CRITERIA: readonly string[] = ["intelligibility", "intelligibility_fluency"];

/** The highest band of a criterion. */
export const TEIL_BAND_MAX = 4;

/** German criterion names for the grading prompt, the teacher's editor and the German report. */
export const TEIL_CRITERION_LABEL_DE: Record<string, string> = {
  task_content: "Aufgabenerfüllung und Inhalt",
  coherence: "Kohärenz und Textaufbau",
  lexis: "Wortschatz",
  grammar: "Grammatik",
  register: "Register und Textsorte",
  source_accuracy_and_coverage: "Wiedergabe der Quelle: Genauigkeit und Vollständigkeit",
  synthesis_coherence: "Synthese und Kohärenz",
  coherence_fluency: "Kohärenz und Flüssigkeit",
  intelligibility: "Verständlichkeit und Aussprache",
  interaction: "Interaktion",
  intelligibility_fluency: "Verständlichkeit und Flüssigkeit",
  source_accuracy: "Wiedergabe der Quelle",
};

export const isTeilProductiveScoring = (s: TeilScoring): s is TeilProductiveScoring => s !== "OBJECTIVE_KEY" && s !== "FORM_KEY";

/** Whole bands 0-4 per criterion id. */
export type TeilBands = Record<string, number>;

/** What the AI (or a rule) proposes for one answer (`response_gradings.teil_proposal`). German text. */
export type TeilRubricProposal = {
  kind: "TEIL_RUBRIC";
  scoring: TeilProductiveScoring;
  /** A band per criterion; null when it cannot be judged from a transcript (teacher-only criteria). */
  criteria: Array<{ id: string; band: number | null; rationale: string }>;
  /** Writing only. */
  wordCount?: number;
  /** One row per Leitpunkt of the task. */
  contentPoints?: Array<{ point: string; done: "YES" | "PARTLY" | "NO"; evidence: string }>;
  /** One sentence for the teacher: what to practise first. */
  advice: string;
  /** A rule, not the model, made this proposal (empty or missing answer). */
  byRule?: "EMPTY";
};

/** The fields of a `response_gradings` row that a Teil result reads. */
export type TeilGradingView = {
  status: "PENDING" | "AI_PROPOSED" | "AI_FAILED" | "CONFIRMED" | "OVERRIDDEN";
  teilProposal: TeilRubricProposal | null;
  teilBands: { bands: TeilBands } | null;
};

export const bandPoints = (band: number, criterionMax: number): number => (band / TEIL_BAND_MAX) * criterionMax;

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A task's points: every criterion's band points added up; null while any criterion of `criteria` has no band. */
export function taskPoints(criteria: Record<string, number>, bands: Partial<Record<string, number | null>>): number | null {
  let sum = 0;
  for (const [id, max] of Object.entries(criteria)) {
    const band = bands[id];
    if (!isNumber(band)) return null;
    sum += bandPoints(band, max);
  }
  return sum;
}

const isTeacherStatus = (status: TeilGradingView["status"]): boolean => status === "CONFIRMED" || status === "OVERRIDDEN";

/** The proposal's bands by criterion; a criterion the AI could not judge is null. */
function proposalBands(proposal: TeilRubricProposal | null | undefined): Partial<Record<string, number | null>> {
  const out: Partial<Record<string, number | null>> = {};
  for (const c of proposal?.criteria ?? []) out[c.id] = isNumber(c.band) ? c.band : null;
  return out;
}

/**
 * Where a task stands (course/decisions.ts `resolveCourseTask`, in bands): per criterion the teacher's band, else the
 * proposal's, else null. `proposed`: the row has a proposal or a teacher's decision a person can act on; `decided`: a
 * teacher confirmed or changed it and nothing is left open.
 */
export function resolveTeilTask(
  scoring: TeilProductiveScoring,
  g: TeilGradingView | null | undefined,
): { bands: Partial<Record<string, number | null>>; complete: boolean; proposed: boolean; decided: boolean } {
  const teacher = !!g && isTeacherStatus(g.status);
  // A proposal only counts once it exists as one: a pending or failed row has none.
  const standing = !!g && (g.status === "AI_PROPOSED" || teacher);
  const proposed = standing ? proposalBands(g?.teilProposal) : {};
  const mine: Partial<Record<string, number>> = teacher ? (g?.teilBands?.bands ?? {}) : {};
  const bands: Partial<Record<string, number | null>> = {};
  for (const id of TEIL_RUBRIC_CRITERIA[scoring]) {
    const t = mine[id];
    const ai = proposed[id];
    bands[id] = isNumber(t) ? t : isNumber(ai) ? ai : null;
  }
  const complete = TEIL_RUBRIC_CRITERIA[scoring].every((id) => isNumber(bands[id]));
  return { bands, complete, proposed: standing, decided: teacher && complete };
}

/** Bands a teacher entered: every criterion of the scoring kind, a whole number 0-4 (a numeric string too), nothing else. */
export function parseTeilBands(scoring: TeilProductiveScoring, raw: Partial<Record<string, unknown>>): { ok: true; bands: TeilBands } | { ok: false; error: string } {
  const ids = TEIL_RUBRIC_CRITERIA[scoring];
  const bands: TeilBands = {};
  for (const id of ids) {
    const value = raw[id];
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (!isNumber(n) || !Number.isInteger(n) || n < 0 || n > TEIL_BAND_MAX) return { ok: false, error: `${id} must be a whole band from 0 to ${TEIL_BAND_MAX}` };
    bands[id] = n;
  }
  const unknown = Object.keys(raw).filter((k) => !ids.includes(k) && raw[k] !== undefined && raw[k] !== null && raw[k] !== "");
  if (unknown.length) return { ok: false, error: `unknown criteria: ${unknown.join(", ")}` };
  return { ok: true, bands };
}

/** What "confirm" decides on: the proposal's bands as they stand; null while a criterion has none (intelligibility). */
export function confirmableBands(scoring: TeilProductiveScoring, p: TeilRubricProposal | null | undefined): TeilBands | null {
  const proposed = proposalBands(p);
  const out: TeilBands = {};
  for (const id of TEIL_RUBRIC_CRITERIA[scoring]) {
    const band = proposed[id];
    if (!isNumber(band)) return null;
    out[id] = band;
  }
  return out;
}

const EMPTY_REASON = {
  W: "Es wurde kein Text geschrieben.",
  S: "Es konnte keine gesprochene Antwort transkribiert werden.",
} as const;

const EMPTY_NOTE = "Dieser Vorschlag ergibt sich aus einer festen Regel, nicht aus dem Modell. Die Lehrkraft entscheidet.";

/**
 * The proposal for a task nobody answered: every criterion band 0, teacher-only ones too (with nothing said there is
 * nothing to understand, and a task left pending would never end), made by a rule with no model call. A teacher
 * still confirms it.
 */
export function teilRuleProposal(scoring: TeilProductiveScoring): TeilRubricProposal {
  const reason = EMPTY_REASON[scoring.startsWith("W_") ? "W" : "S"];
  return {
    kind: "TEIL_RUBRIC",
    scoring,
    criteria: TEIL_RUBRIC_CRITERIA[scoring].map((id) => ({ id, band: 0, rationale: `${reason} ${TEIL_CRITERION_LABEL_DE[id] ?? id}: Band 0.` })),
    ...(scoring.startsWith("W_") ? { wordCount: 0 } : {}),
    advice: `${reason} ${EMPTY_NOTE}`,
    byRule: "EMPTY",
  };
}
