import type { AiMessage } from "@/lib/ai";
import {
  buildGradingRepairMessages,
  buildSpeakingGradingMessages,
  buildWritingGradingMessages,
  capByTaskLevel,
  guardPreA1,
  mergeProposals,
  parseGradingAnswer,
  skillLevelFromCriteria,
  verifyEvidence,
  type GradingProposal,
  type SpeakingGradingInput,
  type WritingGradingInput,
} from "./grading";
import {
  buildCourseRepairMessages,
  buildCourseRubricMessages,
  courseRuleProposal,
  finishCourseProposal,
  isEmptyCourseAnswer,
  parseCourseRubricAnswer,
  type CourseRubricJob,
} from "./course/rubric-grading";
import type { CourseRubricProposal } from "./course/types";
import { ruleProposal, ruleVerdict, withLengthFlag, type RuleReason } from "./grading-rules";
import type { TeilRubricProposal } from "./teil/rubric";
import {
  buildTeilRepairMessages,
  buildTeilRubricMessages,
  finishTeilProposal,
  isEmptyTeilAnswer,
  parseTeilRubricAnswer,
  teilEmptyProposal,
  type TeilRubricJob,
} from "./teil/rubric-grading";
import type { ProductiveSection, ResultLevel } from "./types";
import { lengthReference, writingLength } from "./writing-length";

/**
 * One answer in, one proposal out: the whole grading path except the database.
 *
 * The grading job (`runGrading`) and the calibration harness
 * (`scripts/grading-calibration.ts`) both go through here, so what the harness
 * measures is what a candidate's answer meets: the same rules, the same
 * prompt, the same repair attempt, the same checks on the model's answer. Only
 * how the model is called differs, and it is passed in (`ModelCall`).
 */

export type GradingJob =
  | ({ section: "WRITING" } & WritingGradingInput)
  | ({ section: "SPEAKING" } & SpeakingGradingInput);

/** What the model call gives back. `runId` is the audit row, when there is one. */
export type ModelAnswer = { text: string; model: string; runId: string | null };
export type ModelCall = (messages: AiMessage[]) => Promise<ModelAnswer>;

/** The `ai_model` of a proposal that a fixed rule made without a model. */
export const RULE_MODEL = "rule";

export type GradeAnswerResult =
  | {
      status: "PROPOSED";
      /** Who made it: the model (then the code checked it) or a fixed rule (`grading-rules.ts`), with no model call. */
      source: "MODEL" | "RULE";
      /** What is stored. For a model: evidence verified, A0 guarded, capped. */
      proposal: GradingProposal;
      /** The level the skill gets: lower median of the assessable criteria, else the overall level. */
      level: ResultLevel;
      /** The model's proposal as parsed, before any check. For a rule, the same as `proposal`. */
      raw: GradingProposal;
      /** The model's name, or `RULE_MODEL`. */
      model: string;
      runId: string | null;
      /** How many model calls it took (0 for a rule, 2 when the first answer was unusable). */
      calls: number;
      rule?: RuleReason;
    }
  | { status: "UNPARSEABLE"; error: string; model: string | null; runId: string | null; calls: number };

/**
 * The length a written answer is measured against (TOO_SHORT, the few-words rule): the minimum, or the stated
 * length of a "circa N" task; none for a task without a length and for speaking.
 */
const minimumOf = (job: GradingJob): number | undefined => (job.section === "WRITING" ? lengthReference(writingLength(job)) : undefined);

/** The text the answer consists of: the written text or the transcript. */
export function answerText(job: GradingJob): string {
  return job.section === "WRITING" ? job.text : job.transcript;
}

export function messagesFor(job: GradingJob): AiMessage[] {
  return job.section === "WRITING" ? buildWritingGradingMessages(job) : buildSpeakingGradingMessages(job);
}

/** Checks that run on every parsed proposal, in this order. Shared with the unit tests. */
export function finishProposal(raw: GradingProposal, job: GradingJob): GradingProposal {
  const source = answerText(job);
  const checked = capByTaskLevel(guardPreA1(verifyEvidence(raw, source), source), job.taskLevel);
  return withLengthFlag(checked, { section: job.section, text: source, minWords: minimumOf(job) });
}

export type GradeOptions = {
  /**
   * How many independent model answers to take and merge (`mergeProposals`).
   * They are asked for at the same time, so the wait is that of one answer.
   * Default 1.
   */
  samples?: number;
};

export async function gradeAnswer(job: GradingJob, call: ModelCall, options: GradeOptions = {}): Promise<GradeAnswerResult> {
  const section: ProductiveSection = job.section;
  const verdict = ruleVerdict({
    section,
    text: answerText(job),
    taskText: job.task,
    minWords: minimumOf(job),
    register: job.register,
  });
  if (verdict) {
    const proposal = ruleProposal(section, verdict, job.rationaleLocale);
    return {
      status: "PROPOSED",
      source: "RULE",
      proposal,
      level: "A0",
      raw: proposal,
      model: RULE_MODEL,
      runId: null,
      calls: 0,
      rule: verdict.reason,
    };
  }

  const messages = messagesFor(job);
  const typed = job.section === "SPEAKING" && !!job.typed;
  const samples = Math.max(1, Math.floor(options.samples ?? 1));
  let calls = 0;
  const proposed = (raw: GradingProposal, answer: ModelAnswer): GradeAnswerResult => {
    const proposal = finishProposal(raw, job);
    const level = skillLevelFromCriteria(proposal) ?? proposal.overallLevel;
    return { status: "PROPOSED", source: "MODEL", proposal, level, raw, model: answer.model, runId: answer.runId, calls };
  };

  if (samples > 1) {
    // Several answers at once; the ones that parse are merged. If none does, fall through to the repair attempt below.
    // A call that failed is left out as long as another one answered; if every call failed, the first error is thrown.
    const settled = await Promise.allSettled(Array.from({ length: samples }, () => call(messages)));
    calls += samples;
    const answers = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (answers.length === 0) throw (settled[0] as PromiseRejectedResult).reason;
    const parsed = answers.map((a) => parseGradingAnswer(a.text, section, { typed }));
    const good = parsed.flatMap((p) => (p.ok ? [p.proposal] : []));
    if (good.length > 0) return proposed(mergeProposals(good), answers[parsed.findIndex((p) => p.ok)]);
  }

  let attemptMessages = messages;
  let lastError = "";
  let model: string | null = null;
  let runId: string | null = null;
  for (let round = 0; round < 2; round++) {
    const answer = await call(attemptMessages);
    calls += 1;
    model = answer.model;
    runId = answer.runId;
    const parsed = parseGradingAnswer(answer.text, section, { typed });
    if (parsed.ok) return proposed(parsed.proposal, answer);
    lastError = parsed.error;
    attemptMessages = buildGradingRepairMessages(messages, answer.text, parsed.error);
  }
  return { status: "UNPARSEABLE", error: lastError, model, runId, calls };
}

// ---------------------------------------------------------------------------
// Course tests (spec 2026-10-28): rubric points instead of CEFR levels
// ---------------------------------------------------------------------------

export type CourseGradeResult =
  | {
      status: "PROPOSED";
      /** Who made it: the model (then the code checked it) or a fixed rule (nothing written or said), with no model call. */
      source: "MODEL" | "RULE";
      proposal: CourseRubricProposal;
      /** The model's name, or `RULE_MODEL`. */
      model: string;
      runId: string | null;
      /** How many model calls it took (0 for a rule, 2 when the first answer was unusable). */
      calls: number;
    }
  | { status: "UNPARSEABLE"; error: string; model: string | null; runId: string | null; calls: number };

/**
 * One course test answer in, one rubric proposal out: the path of `gradeAnswer`
 * for the school's marking sheet. An answer with no word in it is 0 in every
 * criterion by rule; otherwise the model proposes the points and the code
 * checks them (`finishCourseProposal`), with one repair attempt when the first
 * answer is unusable. A model that fails altogether throws or comes back
 * UNPARSEABLE: the caller turns that into a grading for the teacher, never a
 * zero.
 */
export async function gradeCourseAnswer(job: CourseRubricJob, call: ModelCall): Promise<CourseGradeResult> {
  if (isEmptyCourseAnswer(job)) {
    return { status: "PROPOSED", source: "RULE", proposal: courseRuleProposal(job.section, job.leitpunkte), model: RULE_MODEL, runId: null, calls: 0 };
  }
  const messages = buildCourseRubricMessages(job);
  let attemptMessages = messages;
  let lastError = "";
  let model: string | null = null;
  let runId: string | null = null;
  let calls = 0;
  for (let round = 0; round < 2; round++) {
    const answer = await call(attemptMessages);
    calls += 1;
    model = answer.model;
    runId = answer.runId;
    const parsed = parseCourseRubricAnswer(answer.text, job);
    if (parsed.ok) {
      return { status: "PROPOSED", source: "MODEL", proposal: finishCourseProposal(parsed.proposal, job), model: answer.model, runId: answer.runId, calls };
    }
    lastError = parsed.error;
    attemptMessages = buildCourseRepairMessages(messages, answer.text, parsed.error);
  }
  return { status: "UNPARSEABLE", error: lastError, model, runId, calls };
}

// ---------------------------------------------------------------------------
// Teil exams (plan 2026-12-04, P2.4): rubric bands 0-4 per criterion
// ---------------------------------------------------------------------------

export type TeilGradeResult =
  | {
      status: "PROPOSED";
      /** Who made it: the model (then the code checked it) or a fixed rule (nothing written or said), with no model call. */
      source: "MODEL" | "RULE";
      proposal: TeilRubricProposal;
      /** The model's name, or `RULE_MODEL`. */
      model: string;
      runId: string | null;
      /** How many model calls it took (0 for a rule, 2 when the first answer was unusable). */
      calls: number;
    }
  | { status: "UNPARSEABLE"; error: string; model: string | null; runId: string | null; calls: number };

/**
 * One Teil exam answer in, one band proposal out: the path of `gradeCourseAnswer` for the Teil rubric. An answer with
 * no word in it is band 0 in every criterion by rule; otherwise the model proposes the bands and the code checks them
 * (`parseTeilRubricAnswer`, `finishTeilProposal`), with one repair attempt when the first answer is unusable. A model
 * that fails altogether throws or comes back UNPARSEABLE: the caller turns that into a grading for the teacher, never
 * a zero.
 */
export async function gradeTeilAnswer(job: TeilRubricJob, call: ModelCall): Promise<TeilGradeResult> {
  if (isEmptyTeilAnswer(job)) {
    return { status: "PROPOSED", source: "RULE", proposal: teilEmptyProposal(job.scoring, job.contentPoints), model: RULE_MODEL, runId: null, calls: 0 };
  }
  const messages = buildTeilRubricMessages(job);
  let attemptMessages = messages;
  let lastError = "";
  let model: string | null = null;
  let runId: string | null = null;
  let calls = 0;
  for (let round = 0; round < 2; round++) {
    const answer = await call(attemptMessages);
    calls += 1;
    model = answer.model;
    runId = answer.runId;
    const parsed = parseTeilRubricAnswer(answer.text, job);
    if (parsed.ok) {
      return { status: "PROPOSED", source: "MODEL", proposal: finishTeilProposal(parsed.proposal, job), model: answer.model, runId: answer.runId, calls };
    }
    lastError = parsed.error;
    attemptMessages = buildTeilRepairMessages(messages, answer.text, parsed.error);
  }
  return { status: "UNPARSEABLE", error: lastError, model, runId, calls };
}
