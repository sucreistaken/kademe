import type { ComputedResult } from "./result";
import { TEIL_SECTION, type TeilSkill } from "./teil/types";
import { isObjectiveSection, type Section } from "./types";

/**
 * What stands between a result and "finalize", as data. One pure function, so
 * the server (finalizeResult in src/lib/exam-results.ts) and the teacher's
 * result screen read the same rules and can never disagree about whether the
 * button may work.
 */

export type FinalizeBlocker =
  /** The student has not finished the exam. */
  | { code: "RUNNING" }
  /** No result has been computed yet. */
  | { code: "NO_RESULT" }
  /** A writing or speaking task still waits for its AI proposal (a course test: or any section still has no points). */
  | { code: "GRADING" }
  /**
   * These skills carry an AI level (a course test: AI points) the teacher has not
   * confirmed or changed. A course result lists WRITING and SPEAKING in `skills`
   * without a level, so this reads the same for it.
   */
  | { code: "UNDECIDED"; sections: Section[] }
  /** Every skill has a decider but no overall level came out (a course test: no pass / fail), so there is nothing to freeze. */
  | { code: "NO_OVERALL" }
  /** A Teil exam: invited modules were never sat and the teacher has not closed the result as partial or not passed. */
  | { code: "OPEN_MODULES"; skills: TeilSkill[] }
  /** A Teil exam: unmatched short answers could change the outcome or band and the teacher has not checked them. */
  | { code: "SHORT_CHECK"; count: number };

/** Every reason finalize would refuse, in the order the teacher should deal with them. Empty means it may run. */
export function finalizeBlockers(computed: ComputedResult | null | undefined, ended = true): FinalizeBlocker[] {
  if (!ended) return [{ code: "RUNNING" }];
  if (!computed) return [{ code: "NO_RESULT" }];
  const out: FinalizeBlocker[] = [];
  const skills = Object.entries(computed.skills) as Array<[Section, NonNullable<ComputedResult["skills"][Section]>]>;
  if (computed.status === "AWAITING_GRADING" || skills.some(([, s]) => s.pending)) out.push({ code: "GRADING" });
  const undecided = skills.filter(([, s]) => s.decider === "AI").map(([section]) => section);
  if (undecided.length) out.push({ code: "UNDECIDED", sections: undecided });
  const teil = computed.teil ?? null;
  if (teil?.open) out.push({ code: "OPEN_MODULES", skills: [...teil.notSat] });
  if (teil && teil.shortCheck.decisive && !teil.shortCheck.checked) out.push({ code: "SHORT_CHECK", count: teil.shortCheck.unmatched });
  // A Teil exam and a course test freeze a pass or fail (a course test: the points' verdict, or the teacher's override), not a level.
  const frozen = teil ? teil.outcome : computed.course ? computed.course.outcome : computed.overall;
  if (out.length === 0 && !frozen) out.push({ code: "NO_OVERALL" });
  return out;
}

/** The `?error=` code the finalize action puts on the redirect for the first blocker. */
export function blockerErrorCode(b: FinalizeBlocker): "running" | "NOT_READY" | "UNDECIDED" {
  if (b.code === "RUNNING") return "running";
  return b.code === "UNDECIDED" ? "UNDECIDED" : "NOT_READY";
}

export type ChecklistState = "done" | "todo" | "aiPending" | "running";

export type ChecklistRow = {
  section: Section;
  /** AUTO: scored by the engine, nothing to do. TEACHER: writing or speaking, the teacher decides. */
  kind: "AUTO" | "TEACHER";
  state: ChecklistState;
  /** Tasks the teacher still has to decide (TEACHER rows). */
  open: number;
  total: number;
  /** The first task still to decide, for the "Evaluate" link. */
  firstOpenResponseId: string | null;
  /** Of the open tasks, how many still wait for their AI proposal (the teacher may grade them anyway). */
  aiPending: number;
};

export type ChecklistTask = { id: string; status: "PENDING" | "AI_PROPOSED" | "AI_FAILED" | "CONFIRMED" | "OVERRIDDEN"; decided: boolean };

/**
 * One row per section of the exam, from the same computed result the blockers
 * use. A writing or speaking section is done when the computed skill was
 * decided by the teacher (every task confirmed or changed, or a skill
 * override); otherwise it points at the first task that is still open. Only a
 * section whose run is still going is "running". A course result has no skill
 * levels: there an objective section is done once it has points, and a writing
 * or speaking section once the teacher decided all its tasks. A Teil result reads
 * the same way, its objective module done once its skill has raw points and
 * nothing pending.
 */
export function finalizeChecklist(input: {
  sections: readonly string[];
  computed: ComputedResult | null | undefined;
  /** Sections whose run has been handed in. */
  submitted: ReadonlySet<string>;
  /** The graded tasks of each writing or speaking section, in order. */
  tasks: Partial<Record<string, ChecklistTask[]>>;
}): { rows: ChecklistRow[]; done: number; total: number } {
  const course = input.computed?.course ?? null;
  const teil = input.computed?.teil ?? null;
  const rows = input.sections.map((name): ChecklistRow => {
    const section = name as Section;
    const skill = input.computed?.skills[section];
    const tasks = input.tasks[section] ?? [];
    // A Teil writing or speaking module without a skill entry and without a task to grade was sat with nothing for the
    // teacher (the A1 form alone, or its task's set retired after the invite) or not sat at all: it reads like an
    // objective module, never "waiting for the AI".
    if (isObjectiveSection(section) || (teil && !skill && tasks.length === 0)) {
      const teilSkill = teil?.skills.find((s) => TEIL_SECTION[s.skill] === section);
      const scored = teil ? !!teilSkill && teilSkill.raw !== null && !teilSkill.pending : course ? course.sections[section]?.pending === false : !!skill?.level;
      const state: ChecklistState = input.submitted.has(section) && scored ? "done" : "running";
      return { section, kind: "AUTO", state, open: 0, total: 0, firstOpenResponseId: null, aiPending: 0 };
    }
    const open = tasks.filter((t) => !t.decided);
    const decidedByTeacher = (!!skill?.level || !!course || !!teil) && skill?.decider === "TEACHER" && !skill.pending;
    let state: ChecklistState;
    if (decidedByTeacher) state = "done";
    else if (!input.submitted.has(section)) state = "running";
    // The teacher can grade while a proposal is still PENDING, so any open task makes the row "todo".
    // "aiPending" is only the edge where no task exists to grade yet.
    else if (open.length === 0) state = "aiPending";
    else state = "todo";
    const next = open.find((t) => t.status !== "PENDING") ?? open[0] ?? null;
    return { section, kind: "TEACHER", state, open: decidedByTeacher ? 0 : open.length, total: tasks.length, firstOpenResponseId: decidedByTeacher ? null : (next?.id ?? null), aiPending: decidedByTeacher ? 0 : open.filter((t) => t.status === "PENDING").length };
  });
  return { rows, done: rows.filter((r) => r.state === "done").length, total: rows.length };
}

/**
 * The sections the teacher has to act on, one entry each, for the line under
 * the finalize button ("Speaking: 2 tasks are waiting for you"). Sections
 * whose run is still going are not listed: they are not the teacher's move yet.
 */
export function waitingSections(rows: readonly ChecklistRow[]): Array<{ section: Section; open: number }> {
  return rows.filter((r) => r.kind === "TEACHER" && r.state === "todo").map((r) => ({ section: r.section, open: r.open }));
}
