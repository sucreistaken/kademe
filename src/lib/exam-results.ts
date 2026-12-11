import { and, eq, getTableColumns, inArray, isNull, lt, ne, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  assessments,
  attempts,
  examAssessments,
  examResults,
  itemResponses,
  mediaAssets,
  organizations,
  responseGradings,
  sectionRuns,
  transcripts,
} from "@/db/schema";
import type { FinalSkill } from "@/db/schema/exam";
import type { AiProvider } from "@/lib/ai";
import { callJson } from "@/lib/ai-runs";
import { enabledSections, type BlueprintConfig } from "@/lib/exam/blueprint";
import { medianLevel } from "@/lib/exam/cefr";
import { gradeAnswer, gradeCourseAnswer, gradeTeilAnswer, RULE_MODEL, type GradingJob } from "@/lib/exam/grade-answer";
import { ruleProposal } from "@/lib/exam/grading-rules";
import { answerMediaIds, hasDialogAnswer } from "@/lib/exam/dialog-answer";
import { DEFAULT_RATIONALE_LOCALE, GRADING_CALL_OPTIONS, GRADING_JSON_SCHEMA, speakingMetrics, type SpeakingMetrics, type TimedWord } from "@/lib/exam/grading";
import { sectionChance } from "@/lib/exam/chance";
import { buildCourseComputed } from "@/lib/exam/course/computed";
import { effectiveCourseOutcome } from "@/lib/exam/course/decisions";
import { courseRubricSchema, courseRuleProposal, type CourseRubricJob } from "@/lib/exam/course/rubric-grading";
import { blockerErrorCode, finalizeBlockers } from "@/lib/exam/finalize-blockers";
import { hasAnswer } from "@/lib/exam/item-scoring";
import { autoFinalizes, computeResult, type ComputedResult, type Decider, type SectionEvidence } from "@/lib/exam/result";
import { buildTeilComputed } from "@/lib/exam/teil/computed";
import { resolvedTeil, type ResolvedTeilConfig } from "@/lib/exam/teil/config";
import { resolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { capPlacementAtC1 } from "@/lib/exam/teil/placement-estimate";
import { dialogExchange, type DialogExchangeTurn } from "@/lib/exam/teil/dialog";
import { isTeilProductiveScoring } from "@/lib/exam/teil/rubric";
import { teilEmptyProposal, teilRubricSchema, type TeilRubricJob } from "@/lib/exam/teil/rubric-grading";
import { reachedAnswerCap, verificationBands, type TaskEvidence } from "@/lib/exam/verification";
import { writingLength, writingLengthFields } from "@/lib/exam/writing-length";
import { isObjectiveSection, type Cefr, type DialogKey, type ItemAnswer, type ItemSnapshot, type ProductiveSection, type ResultLevel, type Section } from "@/lib/exam/types";
import { enqueueGrading } from "@/lib/queue";
import { loadAcceptances } from "@/server/result-review";

/**
 * Grading and results, server only.
 *
 * The AI never writes a final level. It writes `ai_proposal` and `ai_level`
 * on a grading row; a teacher turns that into `final_level` (CONFIRMED or
 * OVERRIDDEN, with a reason). The exam result is recomputed from those rows
 * every time one of them changes, so there is never a second copy of a level
 * that could disagree with its source.
 */

// ---------------------------------------------------------------------------
// Opening gradings when a writing / speaking section closes
// ---------------------------------------------------------------------------

const TRANSCRIBABLE = ["READY", "INCOMPLETE"] as const;

export async function openGradings(sectionRunId: string) {
  // Each response comes with the mode and the snapshot of its exam: a course test is graded in rubric points and a
  // Teil exam in rubric bands, not levels.
  const responses = await db
    .select({ ...getTableColumns(itemResponses), examMode: examAssessments.mode, examSnapshot: examAssessments.blueprintSnapshot })
    .from(itemResponses)
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .innerJoin(attempts, eq(attempts.id, sectionRuns.attemptId))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .where(eq(itemResponses.sectionRunId, sectionRunId));
  for (const r of responses) {
    const snap = r.itemSnapshot;
    // Only writing and speaking tasks are graded; a Teil form (GAP_FILL inside Schreiben) is key-scored.
    if (snap.type !== "WRITING_PROMPT" && snap.type !== "SPEAKING_PROMPT") continue;
    const answered = hasAnswer(snap.type, r.answer ?? null);
    const teil = resolvedTeil(r.examSnapshot);
    if (!answered && teil) {
      await openEmptyTeilGrading(r.id, snap, teil);
      continue;
    }
    if (!answered && r.examMode === "COURSE_TEST") {
      // A course test task nobody answered (or never reached): 0 in every criterion by rule, for the teacher to confirm.
      await db
        .insert(responseGradings)
        .values({
          itemResponseId: r.id,
          taskLevel: snap.level,
          status: "AI_PROPOSED",
          courseProposal: courseRuleProposal(snap.section as ProductiveSection, snap.rubric?.contentPoints ?? []),
          aiModel: RULE_MODEL,
          proposedAt: new Date(),
        })
        .onConflictDoNothing();
      continue;
    }
    if (!answered) {
      // Nothing was written or said: a fixed rule proposes A0 at once (no model call) and the
      // teacher confirms it. A recording that arrives late reopens it (`reopenGradingForMedia`).
      await db
        .insert(responseGradings)
        .values({
          itemResponseId: r.id,
          taskLevel: snap.level,
          status: "AI_PROPOSED",
          aiProposal: ruleProposal(snap.section as ProductiveSection, { reason: "EMPTY", flags: ["EMPTY"] }, DEFAULT_RATIONALE_LOCALE),
          aiLevel: "A0",
          aiModel: RULE_MODEL,
          proposedAt: new Date(),
        })
        .onConflictDoNothing();
      continue;
    }
    if (teil && dialogKeyOf(snap) && (await dialogRecordingLost(r.id, r.answer ?? null))) {
      // A turn's recording did not arrive: the teacher decides, never a proposal without that turn (review focus 3).
      await db.insert(responseGradings).values({ itemResponseId: r.id, taskLevel: snap.level, status: "AI_FAILED", aiError: RECORDING_NOT_ATTACHED_ERROR }).onConflictDoNothing();
      continue;
    }
    const [grading] = await db
      .insert(responseGradings)
      .values({ itemResponseId: r.id, taskLevel: snap.level, status: "PENDING" })
      .onConflictDoNothing()
      .returning();
    if (!grading) continue;
    if (await gradingInputReady(r.id)) await enqueueGrading(grading.id);
  }
}

/** `ai_error` of a Teil task whose snapshot names no part of the exam's frozen Teil configuration. */
export const TEIL_PART_MISSING_ERROR = "Teil task without its part: the snapshot names no productive part of this exam";

/**
 * `ai_error` of a Teil speaking task closed without its recording although one was started: the upload had not
 * finished, or failed. Never a zero (review focus 4): the teacher decides, and a recording that still arrives reopens
 * the grading (`reopenGradingForMedia`).
 */
export const RECORDING_NOT_ATTACHED_ERROR = "recording not attached: the upload had not finished or failed when the section closed";

/** The script of a dialogue item (plan 2026-12-04 step 6), or null for every other item. */
function dialogKeyOf(snap: ItemSnapshot): DialogKey | null {
  // `key?.`: snapshots of old tests and fixtures may lack a key; a dialogue always has one.
  return snap.key?.kind === "DIALOG" ? snap.key : null;
}

/**
 * True when a dialogue turn's recording was started but is not attached and the turn has no answer instead (no other
 * recording, no typed text): the upload had not finished or failed when the section closed. A take that failed on a
 * turn answered otherwise is no loss. Such a dialogue goes to the teacher as AI_FAILED instead of being graded without
 * that turn; the recording that still arrives reopens it (`reopenGradingForMedia`).
 */
async function dialogRecordingLost(itemResponseId: string, answer: ItemAnswer | null): Promise<boolean> {
  const started = await db.select({ id: mediaAssets.id, dialogTurn: mediaAssets.dialogTurn }).from(mediaAssets).where(eq(mediaAssets.itemResponseId, itemResponseId));
  const attached = new Set(answerMediaIds(answer));
  return started.some((asset) => {
    if (attached.has(asset.id)) return false;
    if (typeof asset.dialogTurn !== "number") return true;
    const turn = answer?.turns?.[asset.dialogTurn];
    return !turn?.mediaAssetId && !turn?.text?.trim();
  });
}

/** The frozen part a Teil item fills, when it is a writing or speaking part of this exam. */
function teilTaskPart(teil: ResolvedTeilConfig, snap: ItemSnapshot) {
  const part = teil.parts.find((p) => p.id === snap.teil?.part);
  return part && isTeilProductiveScoring(part.scoring) && part.criteria ? { ...part, scoring: part.scoring, criteria: part.criteria } : null;
}

/**
 * A Teil writing or speaking task with no answer (plan P2.3): band 0 in every criterion by rule, for the teacher to
 * confirm. Not when a recording was started for it and is not attached: that is a failed or late upload, which goes
 * to the teacher as AI_FAILED, never as a zero. A dialogue with no answered turn takes the same path: every turn closed
 * without anything (or never reached) and no recording is the rule's zero; a turn's recording started and not attached
 * is AI_FAILED (step 6, P2.2).
 */
async function openEmptyTeilGrading(itemResponseId: string, snap: ItemSnapshot, teil: ResolvedTeilConfig) {
  const failed = async (aiError: string) =>
    db.insert(responseGradings).values({ itemResponseId, taskLevel: snap.level, status: "AI_FAILED", aiError }).onConflictDoNothing();
  const part = teilTaskPart(teil, snap);
  if (!part) return void (await failed(TEIL_PART_MISSING_ERROR));
  if (snap.type === "SPEAKING_PROMPT") {
    const [started] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(eq(mediaAssets.itemResponseId, itemResponseId)).limit(1);
    if (started) return void (await failed(RECORDING_NOT_ATTACHED_ERROR));
  }
  await db
    .insert(responseGradings)
    .values({
      itemResponseId,
      taskLevel: snap.level,
      status: "AI_PROPOSED",
      teilProposal: teilEmptyProposal(part.scoring, snap.rubric?.contentPoints ?? []),
      aiModel: RULE_MODEL,
      proposedAt: new Date(),
    })
    .onConflictDoNothing();
}

/**
 * Writing is ready at once; a spoken answer needs its transcript first. A dialogue is ready when some turn is answered
 * and every recorded turn has its transcript (typed and empty turns need none).
 */
async function gradingInputReady(itemResponseId: string): Promise<boolean> {
  const [r] = await db.select().from(itemResponses).where(eq(itemResponses.id, itemResponseId));
  if (!r) return false;
  if (r.itemSnapshot.type === "WRITING_PROMPT") return true;
  const dialog = dialogKeyOf(r.itemSnapshot);
  if (dialog) return hasDialogAnswer(r.answer) && (await dialogAnswerText(dialog, r.answer ?? null)) !== null;
  if (r.answer?.usedTextAlternative && r.answer.text?.trim()) return true;
  if (!r.answer?.mediaAssetId) return false;
  const [t] = await db
    .select({ id: transcripts.id })
    .from(transcripts)
    .where(eq(transcripts.mediaAssetId, r.answer.mediaAssetId))
    .limit(1);
  return !!t;
}

/**
 * A recording that finished after its section closed (slow upload, salvage)
 * reopens a grading that was closed as EMPTY, so it is graded like any other:
 * the failed one of before, or the A0 a rule proposed for an empty answer, as
 * long as no teacher has decided on it.
 */
export async function reopenGradingForMedia(itemResponseId: string) {
  const reopen = { status: "PENDING" as const, aiError: null, aiProposal: null, courseProposal: null, teilProposal: null, aiLevel: null, aiModel: null, proposedAt: null, updatedAt: new Date() };
  await db
    .update(responseGradings)
    .set(reopen)
    .where(and(eq(responseGradings.itemResponseId, itemResponseId), eq(responseGradings.status, "AI_FAILED")));
  await db
    .update(responseGradings)
    .set(reopen)
    .where(
      and(
        eq(responseGradings.itemResponseId, itemResponseId),
        eq(responseGradings.status, "AI_PROPOSED"),
        eq(responseGradings.aiModel, RULE_MODEL),
        isNull(responseGradings.finalLevel),
      ),
    );
}

/**
 * `ai_error` of a speaking grading that was closed because its recording never got a transcript
 * (`failGradingsWithoutTranscript`). The card shows it as "No AI proposal (...). Set the level yourself."
 */
export const NO_TRANSCRIPT_ERROR = "no transcript: the recording could not be transcribed";

/**
 * Called by the transcription job once a recording has a transcript (an empty one too: a recording with
 * no speech in it is graded, by rule, as A0). A grading closed for want of a transcript is reopened by
 * a transcript that arrives after all, unless a teacher has decided on it meanwhile (that is no longer AI_FAILED).
 * A dialogue turn's transcript queues the grading only once the whole exchange is ready (`gradingInputReady`): each
 * turn's transcript calls this, and the grading runs once on the whole exchange.
 */
export async function gradeAfterTranscript(mediaAssetId: string) {
  const [asset] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, mediaAssetId));
  if (!asset?.itemResponseId) return;
  await db
    .update(responseGradings)
    .set({ status: "PENDING", aiError: null, updatedAt: new Date() })
    .where(
      and(
        eq(responseGradings.itemResponseId, asset.itemResponseId),
        eq(responseGradings.status, "AI_FAILED"),
        eq(responseGradings.aiError, NO_TRANSCRIPT_ERROR),
      ),
    );
  const [grading] = await db
    .select()
    .from(responseGradings)
    .where(and(eq(responseGradings.itemResponseId, asset.itemResponseId), eq(responseGradings.status, "PENDING")));
  if (!grading) return;
  if (typeof asset.dialogTurn === "number" && !(await gradingInputReady(asset.itemResponseId))) return;
  await enqueueGrading(grading.id);
}

/** Safety net for the cron: pending gradings whose input is ready but that no queue job holds. */
export async function findUngraded(limit = 20) {
  const minuteAgo = new Date(Date.now() - 60_000);
  const rows = await db
    .select({ id: responseGradings.id, itemResponseId: responseGradings.itemResponseId })
    .from(responseGradings)
    .where(and(eq(responseGradings.status, "PENDING"), lt(responseGradings.updatedAt, minuteAgo)))
    .limit(limit);
  const ready: string[] = [];
  for (const r of rows) if (await gradingInputReady(r.itemResponseId)) ready.push(r.id);
  return ready;
}

/**
 * Closes the speaking gradings whose recording is older than `recordedBefore` and still has no
 * transcript: transcription gave up on it (the cron's safety net only looks at the last day), so
 * the grading would sit PENDING for ever behind "the AI proposal is on its way". It becomes AI_FAILED
 * with `NO_TRANSCRIPT_ERROR`: the teacher sees that no proposal is coming, the result moves from
 * "AI is grading" to "waiting for your review", and the teacher sets the level (any, A0 included).
 *
 * This is deliberately not an A0. A failed transcription (provider down, bad key, unreadable file,
 * a file that is not audio) says nothing about the candidate's German. Only a transcript that came
 * back successfully with no speech in it is A0, and that one exists as a row and is graded by rule.
 * A dialogue's recordings are its turns' (`answer.turns[k].mediaAssetId`): one stuck turn closes the whole grading.
 * Returns how many gradings were closed.
 */
export async function failGradingsWithoutTranscript(recordedBefore: Date, limit = 50): Promise<number> {
  // A dialogue with two stuck turns comes twice; the second update finds it no longer PENDING and is not counted.
  const stuck = await db
    .select({ id: responseGradings.id, attemptId: sectionRuns.attemptId })
    .from(responseGradings)
    .innerJoin(itemResponses, eq(itemResponses.id, responseGradings.itemResponseId))
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .innerJoin(
      mediaAssets,
      sql`(${mediaAssets.id}::text = ${itemResponses.answer}->>'mediaAssetId' or ${itemResponses.answer}->'turns' @> jsonb_build_array(jsonb_build_object('mediaAssetId', ${mediaAssets.id}::text)))`,
    )
    .where(
      and(
        eq(responseGradings.status, "PENDING"),
        lt(mediaAssets.createdAt, recordedBefore),
        // A typed answer needs no transcript.
        sql`coalesce(${itemResponses.answer}->>'usedTextAlternative', 'false') <> 'true'`,
        notExists(db.select({ one: sql`1` }).from(transcripts).where(eq(transcripts.mediaAssetId, mediaAssets.id))),
      ),
    )
    .limit(limit);
  const attemptIds = new Set<string>();
  let closed = 0;
  for (const g of stuck) {
    const done = await db
      .update(responseGradings)
      .set({ status: "AI_FAILED", aiError: NO_TRANSCRIPT_ERROR, updatedAt: new Date() })
      .where(and(eq(responseGradings.id, g.id), eq(responseGradings.status, "PENDING")))
      .returning({ id: responseGradings.id });
    if (done.length === 0) continue;
    closed += 1;
    attemptIds.add(g.attemptId);
  }
  for (const attemptId of attemptIds) await recomputeResult(attemptId);
  return closed;
}

// ---------------------------------------------------------------------------
// The grading job
// ---------------------------------------------------------------------------

export type GradingOutcome =
  | { status: "PROPOSED"; level: ResultLevel | null }
  | { status: "SKIPPED"; reason: string }
  | { status: "FAILED"; reason: string };

/** The options of a grading's model call: GRADING_CALL_OPTIONS, and the provider when `runGrading` was handed one. */
type GradingCallOptions = typeof GRADING_CALL_OPTIONS & { provider?: AiProvider };

/** `opts.provider`: the model to ask instead of the configured one (a script that proves the flow without a real call). */
export async function runGrading(gradingId: string, opts: { provider?: AiProvider } = {}): Promise<GradingOutcome> {
  const [row] = await db
    .select({
      grading: responseGradings,
      response: itemResponses,
      run: sectionRuns,
      attempt: attempts,
      assessment: assessments,
      exam: examAssessments,
      org: organizations,
    })
    .from(responseGradings)
    .innerJoin(itemResponses, eq(itemResponses.id, responseGradings.itemResponseId))
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .innerJoin(attempts, eq(attempts.id, sectionRuns.attemptId))
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, assessments.id))
    .innerJoin(organizations, eq(organizations.id, assessments.orgId))
    .where(eq(responseGradings.id, gradingId));
  if (!row) return { status: "SKIPPED", reason: "grading is gone" };
  if (row.grading.status !== "PENDING") return { status: "SKIPPED", reason: `status is ${row.grading.status}` };
  // A Teil exam is graded in rubric bands, a course test in rubric points, each against its own prompt, not in CEFR
  // levels. The Teil configuration is read first: a Teil final is a COURSE_TEST without `course`.
  const teil = resolvedTeil(row.exam?.blueprintSnapshot);
  const callOptions = { ...GRADING_CALL_OPTIONS, ...(opts.provider ? { provider: opts.provider } : {}) };
  if (teil) return runTeilGrading(gradingId, row, teil, callOptions);
  if (row.exam?.mode === "COURSE_TEST") return runCourseGrading(gradingId, row, callOptions);

  const snap = row.response.itemSnapshot;
  const answer = row.response.answer ?? {};
  const section = snap.section as ProductiveSection;
  const taskLevel = row.grading.taskLevel;
  const rubric = snap.rubric ?? { contentPoints: [] };
  // Teachers read the rationale and the printed report is German: every new grading is written in German,
  // whatever language the student sat the exam in.
  const rationaleLocale = DEFAULT_RATIONALE_LOCALE;

  let job: GradingJob;
  if (snap.content.kind === "WRITING") {
    job = {
      section: "WRITING",
      task: gradingTaskText(snap),
      contentPoints: rubric.contentPoints,
      register: rubric.register,
      taskLevel,
      images: snap.content.images,
      ...writingLengthFields(snap.content),
      text: answer.text ?? "",
      rationaleLocale,
    };
  } else {
    // No recording and no typed text is an answer with nothing in it: a rule proposes A0 (EMPTY).
    const spoken = await spokenAnswer(answer);
    if (!spoken) return { status: "SKIPPED", reason: "transcript not ready" };
    job = {
      section: "SPEAKING",
      task: gradingTaskText(snap),
      contentPoints: rubric.contentPoints,
      register: rubric.register,
      taskLevel,
      images: snap.content.kind === "SPEAKING" ? snap.content.images : undefined,
      transcript: spoken.source,
      metrics: speakingMetrics(spoken.words, spoken.durationMs),
      typed: !!answer.usedTextAlternative,
      rationaleLocale,
    };
  }

  const purpose = section === "WRITING" ? "WRITING_GRADING" : "SPEAKING_GRADING";
  const meta = { orgId: row.org.id, purpose, inputRef: `item_response:${row.response.id}` } as const;

  const graded = await gradeAnswer(job, async (messages) => {
    const { response, runId } = await callJson("cefr_grading", GRADING_JSON_SCHEMA, messages, meta, callOptions);
    return { text: response.text, model: response.model, runId };
  });
  if (graded.status === "UNPARSEABLE") {
    await db
      .update(responseGradings)
      .set({ status: "AI_FAILED", aiError: `unparseable: ${graded.error}`.slice(0, 1000), aiRunId: graded.runId, aiModel: graded.model, updatedAt: new Date() })
      .where(eq(responseGradings.id, gradingId));
    await recomputeResult(row.attempt.id);
    return { status: "FAILED", reason: graded.error };
  }

  const { proposal, level } = graded;
  await db
    .update(responseGradings)
    .set({
      status: "AI_PROPOSED",
      aiProposal: { ...proposal, rationaleLocale },
      aiLevel: level,
      aiRunId: graded.runId,
      aiModel: graded.model,
      aiError: null,
      proposedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(responseGradings.id, gradingId), eq(responseGradings.status, "PENDING")));
  await recomputeResult(row.attempt.id);
  return { status: "PROPOSED", level };
}

/**
 * The task text the CEFR grader reads (plan 2026-12-04-teil-placement, P1.6, conflict 5): the prompt, then each
 * sub-question of a speaking task on its own line, so a Teil speaking set with steps is judged against all of them.
 * Without steps it is the prompt, exactly as before.
 */
export function gradingTaskText(snap: Pick<ItemSnapshot, "prompt" | "content">): string {
  const steps = snap.content.kind === "SPEAKING" ? (snap.content.steps ?? []) : [];
  return steps.length ? [snap.prompt, ...steps.map((st) => st.text)].join("\n") : snap.prompt;
}

/**
 * What was said: the transcript with its word timings and the recording's
 * length, or the text typed when recording failed. An answer with neither is
 * empty. Null while a recording has no transcript yet.
 */
async function spokenAnswer(answer: ItemAnswer): Promise<{ source: string; words: TimedWord[]; durationMs: number } | null> {
  if (answer.usedTextAlternative) return { source: answer.text ?? "", words: [], durationMs: 0 };
  if (!answer.mediaAssetId) return { source: "", words: [], durationMs: 0 };
  const [t] = await db
    .select({ text: transcripts.text, words: transcripts.words, durationMs: mediaAssets.durationMs })
    .from(transcripts)
    .innerJoin(mediaAssets, eq(mediaAssets.id, transcripts.mediaAssetId))
    .where(eq(transcripts.mediaAssetId, answer.mediaAssetId));
  if (!t) return null;
  const words = t.words ?? [];
  return { source: t.text, words, durationMs: t.durationMs ?? (words.length ? words[words.length - 1].endMs : 0) };
}

type CourseGradingContext = {
  response: typeof itemResponses.$inferSelect;
  attempt: typeof attempts.$inferSelect;
  exam: typeof examAssessments.$inferSelect;
  org: typeof organizations.$inferSelect;
};

/**
 * The grading job of a course test answer (spec 2026-10-28): the model proposes
 * rubric points (`course_proposal`, German rationales), a teacher confirms or
 * changes them. A model that cannot be used closes the grading as AI_FAILED so
 * the teacher grades it: never as a zero.
 */
async function runCourseGrading(gradingId: string, row: CourseGradingContext, callOptions: GradingCallOptions): Promise<GradingOutcome> {
  const snap = row.response.itemSnapshot;
  const answer = row.response.answer ?? {};
  const course = row.exam.blueprintSnapshot.course;
  const failed = async (reason: string, model: string | null = null, runId: string | null = null): Promise<GradingOutcome> => {
    await db
      .update(responseGradings)
      .set({ status: "AI_FAILED", aiError: reason.slice(0, 1000), aiRunId: runId, aiModel: model, updatedAt: new Date() })
      .where(and(eq(responseGradings.id, gradingId), eq(responseGradings.status, "PENDING")));
    await recomputeResult(row.attempt.id);
    return { status: "FAILED", reason };
  };
  if (!course) return failed("course test without a course configuration");

  const base = { courseKey: course.key, level: snap.level, task: snap.prompt, leitpunkte: snap.rubric?.contentPoints ?? [], register: snap.rubric?.register };
  let job: CourseRubricJob;
  if (snap.content.kind === "WRITING") {
    // The course grading reads its word bands off a range; every course writing task has one.
    const length = writingLength(snap.content);
    if (length.kind !== "RANGE") return failed("course writing task without a word range");
    job = { section: "WRITING", ...base, images: snap.content.images, minWords: length.min, maxWords: length.max, text: answer.text ?? "" };
  } else {
    const spoken = await spokenAnswer(answer);
    if (!spoken) return { status: "SKIPPED", reason: "transcript not ready" };
    job = {
      section: "SPEAKING",
      ...base,
      images: snap.content.kind === "SPEAKING" ? snap.content.images : undefined,
      answerSeconds: snap.content.kind === "SPEAKING" ? snap.content.answerSeconds : undefined,
      transcript: spoken.source,
      metrics: speakingMetrics(spoken.words, spoken.durationMs),
      typed: !!answer.usedTextAlternative,
    };
  }

  const meta = { orgId: row.org.id, purpose: "COURSE_RUBRIC", inputRef: `item_response:${row.response.id}` } as const;
  const schema = courseRubricSchema(job.section);
  const graded = await gradeCourseAnswer(job, async (messages) => {
    const { response, runId } = await callJson("course_rubric", schema, messages, meta, callOptions);
    return { text: response.text, model: response.model, runId };
  });
  if (graded.status === "UNPARSEABLE") return failed(`unparseable: ${graded.error}`, graded.model, graded.runId);

  await db
    .update(responseGradings)
    .set({
      status: "AI_PROPOSED",
      courseProposal: graded.proposal,
      aiRunId: graded.runId,
      aiModel: graded.model,
      aiError: null,
      proposedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(responseGradings.id, gradingId), eq(responseGradings.status, "PENDING")));
  await recomputeResult(row.attempt.id);
  // A rubric proposal has no CEFR level.
  return { status: "PROPOSED", level: null };
}

/**
 * What a Teil answer says (`teilAnswerText`). A dialogue adds its `exchange` (the lines that played and the answers,
 * turn by turn) and its `metrics`, measured per turn (`dialogSpeakingMetrics`).
 */
export type TeilAnswerText = { text: string; words: TimedWord[]; durationMs: number; exchange?: DialogExchangeTurn[]; metrics?: SpeakingMetrics };

/**
 * What a Teil writing or speaking answer says, the one place the grading reads it from (plan P2.4; step 6 joins a
 * dialogue's turns here): the written text, or the transcript with its word timings and the recording's length, or the
 * text typed when recording failed. Null while a recording has no transcript yet.
 */
export async function teilAnswerText(response: { itemSnapshot: ItemSnapshot; answer: ItemAnswer | null }): Promise<TeilAnswerText | null> {
  const answer = response.answer ?? {};
  if (response.itemSnapshot.content.kind === "WRITING") return { text: answer.text ?? "", words: [], durationMs: 0 };
  const dialog = dialogKeyOf(response.itemSnapshot);
  if (dialog) return dialogAnswerText(dialog, response.answer);
  const spoken = await spokenAnswer(answer);
  return spoken ? { text: spoken.source, words: spoken.words, durationMs: spoken.durationMs } : null;
}

/**
 * A dialogue's answer (plan 2026-12-04 step 6, P2.1): the transcripts of every turn's recording, laid out as the
 * exchange. Null while a recorded turn has no transcript. `text` is the candidate's turns only, joined by line breaks
 * (typed text included, empty turns left out); `words` are the recorded turns' words, each turn shifted by the earlier
 * turns' durations; `durationMs` is the sum of the recordings' lengths.
 */
async function dialogAnswerText(key: DialogKey, answer: ItemAnswer | null): Promise<TeilAnswerText | null> {
  const ids = answerMediaIds(answer);
  const rows = ids.length
    ? await db
        .select({ mediaAssetId: transcripts.mediaAssetId, text: transcripts.text, words: transcripts.words, durationMs: mediaAssets.durationMs })
        .from(transcripts)
        .innerJoin(mediaAssets, eq(mediaAssets.id, transcripts.mediaAssetId))
        .where(inArray(transcripts.mediaAssetId, ids))
    : [];
  const recorded = new Map(
    rows.map((t) => {
      const words = t.words ?? [];
      return [t.mediaAssetId, { text: t.text, words, durationMs: t.durationMs ?? (words.length ? words[words.length - 1].endMs : 0) }] as const;
    }),
  );
  const { turns, complete } = dialogExchange(key, answer, (id) => recorded.get(id) ?? null);
  if (!complete) return null;
  const timed = turns.flatMap((t) => {
    const r = t.mediaAssetId ? recorded.get(t.mediaAssetId) : undefined;
    return r ? [{ words: r.words, durationMs: r.durationMs }] : [];
  });
  const words: TimedWord[] = [];
  let offset = 0;
  for (const t of timed) {
    for (const w of t.words) words.push({ ...w, startMs: w.startMs + offset, endMs: w.endMs + offset });
    offset += t.durationMs;
  }
  return {
    text: turns
      .filter((t) => !t.empty)
      .map((t) => t.answer.trim())
      .join("\n"),
    words,
    durationMs: offset,
    exchange: turns,
    metrics: dialogSpeakingMetrics(timed),
  };
}

/**
 * The speaking metrics of a dialogue's recorded turns: each turn's words laid right after the previous turn's last
 * word, so the time between two turns (the end of one recording, the partner's line, the start of the next) is no pause
 * of the candidate, while the pauses inside a turn, the words per minute (over the recordings' total length) and the
 * share of speech stay as they were measured.
 */
export function dialogSpeakingMetrics(turns: ReadonlyArray<{ words: readonly TimedWord[]; durationMs: number }>): SpeakingMetrics {
  const packed: TimedWord[] = [];
  let cursor = 0;
  for (const t of turns) {
    const spoken = t.words.filter((w) => w.text.trim().length > 0 && w.endMs >= w.startMs);
    if (spoken.length === 0) continue;
    const shift = cursor - Math.min(...spoken.map((w) => w.startMs));
    for (const w of spoken) packed.push({ text: w.text, startMs: w.startMs + shift, endMs: w.endMs + shift });
    cursor = Math.max(...packed.map((w) => w.endMs));
  }
  return speakingMetrics(packed, turns.reduce((sum, t) => sum + t.durationMs, 0));
}

/**
 * The grading job of a Teil exam answer (plan P2.5): the model proposes rubric bands (`teil_proposal`, German
 * rationales; purpose TEIL_RUBRIC), a teacher confirms or changes them. A model that cannot be used, or a task the
 * exam cannot place, closes the grading as AI_FAILED so the teacher grades it: never as a zero. A provider failure
 * is thrown, so the queue retries and the grading stays pending.
 */
async function runTeilGrading(gradingId: string, row: CourseGradingContext, teil: ResolvedTeilConfig, callOptions: GradingCallOptions): Promise<GradingOutcome> {
  const snap = row.response.itemSnapshot;
  const answer = row.response.answer ?? {};
  const failed = async (reason: string, model: string | null = null, runId: string | null = null): Promise<GradingOutcome> => {
    await db
      .update(responseGradings)
      .set({ status: "AI_FAILED", aiError: reason.slice(0, 1000), aiRunId: runId, aiModel: model, updatedAt: new Date() })
      .where(and(eq(responseGradings.id, gradingId), eq(responseGradings.status, "PENDING")));
    await recomputeResult(row.attempt.id);
    return { status: "FAILED", reason };
  };
  const part = teilTaskPart(teil, snap);
  if (!part) return failed(TEIL_PART_MISSING_ERROR);
  // A dialogue reopened by one late recording while another turn's recording is still missing goes back to the teacher.
  if (dialogKeyOf(snap) && (await dialogRecordingLost(row.response.id, row.response.answer ?? null))) return failed(RECORDING_NOT_ATTACHED_ERROR);

  const stimulusImages = snap.stimulus?.images ?? [];
  const contentImages = snap.content.kind === "WRITING" || snap.content.kind === "SPEAKING" ? (snap.content.images ?? []) : [];
  const base = {
    scoring: part.scoring,
    level: teil.level,
    part: part.id,
    criteria: part.criteria,
    task: snap.prompt,
    ...(snap.teil?.instruction ? { instruction: snap.teil.instruction } : {}),
    contentPoints: snap.rubric?.contentPoints ?? [],
    ...(snap.rubric?.register ? { register: snap.rubric.register } : {}),
    ...(snap.stimulus?.body?.trim() ? { source: snap.stimulus.body } : {}),
    images: [...contentImages, ...stimulusImages],
  };
  const spoken = await teilAnswerText(row.response);
  if (!spoken) return { status: "SKIPPED", reason: "transcript not ready" };
  let job: TeilRubricJob;
  if (snap.content.kind === "WRITING") {
    job = { section: "WRITING", ...base, ...writingLengthFields(snap.content), text: spoken.text };
  } else if (snap.content.kind === "SPEAKING") {
    const steps = snap.content.steps?.map((s) => s.text);
    const exchange = spoken.exchange;
    job = {
      section: "SPEAKING",
      ...base,
      ...(steps?.length ? { steps } : {}),
      answerSeconds: snap.content.answerSeconds,
      transcript: spoken.text,
      metrics: spoken.metrics ?? speakingMetrics(spoken.words, spoken.durationMs),
      // A dialogue counts as typed only when no turn was recorded: then there is no sound and no timing at all.
      typed: exchange ? exchange.every((t) => t.mediaAssetId === null) && exchange.some((t) => t.typed) : !!answer.usedTextAlternative,
      ...(exchange
        ? {
            exchange: exchange.map((t) => ({ partner: t.partner, answer: t.answer, typed: t.typed, empty: t.empty })),
            ...(snap.content.dialog?.partner ? { partnerName: snap.content.dialog.partner } : {}),
            ...(answer.dialogLive?.on ? { livePartner: true } : {}),
          }
        : {}),
    };
  } else {
    return failed(TEIL_PART_MISSING_ERROR);
  }

  const meta = { orgId: row.org.id, purpose: "TEIL_RUBRIC", inputRef: `item_response:${row.response.id}` } as const;
  const schema = teilRubricSchema(part.scoring);
  const graded = await gradeTeilAnswer(job, async (messages) => {
    const { response, runId } = await callJson("teil_rubric", schema, messages, meta, callOptions);
    return { text: response.text, model: response.model, runId };
  });
  if (graded.status === "UNPARSEABLE") return failed(`unparseable: ${graded.error}`, graded.model, graded.runId);

  await db
    .update(responseGradings)
    .set({
      status: "AI_PROPOSED",
      teilProposal: graded.proposal,
      aiRunId: graded.runId,
      aiModel: graded.model,
      aiError: null,
      proposedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(responseGradings.id, gradingId), eq(responseGradings.status, "PENDING")));
  await recomputeResult(row.attempt.id);
  // A rubric proposal has no CEFR level.
  return { status: "PROPOSED", level: null };
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

type GradingRow = typeof responseGradings.$inferSelect;

/** The level a grading stands at now, and who put it there. */
export function gradingLevel(g: GradingRow): { level: ResultLevel | null; decider: Decider | null } {
  if (g.finalLevel) return { level: g.finalLevel, decider: "TEACHER" };
  if (g.status === "AI_PROPOSED" && g.aiLevel) return { level: g.aiLevel, decider: "AI" };
  return { level: null, decider: null };
}

/**
 * The speaking answers of these runs whose recording reached the answer time cap
 * (verification.ts: reachedAnswerCap): the timer cut them off, so a teacher
 * judges the take, never the engine.
 */
async function truncatedSpeakingTasks(runIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (runIds.length === 0) return out;
  const rows = await db
    .select({ id: itemResponses.id, itemSnapshot: itemResponses.itemSnapshot, answer: itemResponses.answer })
    .from(itemResponses)
    .where(inArray(itemResponses.sectionRunId, runIds));
  const mediaIds = rows.flatMap((r) => (r.answer?.mediaAssetId ? [r.answer.mediaAssetId] : []));
  if (mediaIds.length === 0) return out;
  const media = await db.select({ id: mediaAssets.id, durationMs: mediaAssets.durationMs }).from(mediaAssets).where(inArray(mediaAssets.id, mediaIds));
  const durationOf = new Map(media.map((m) => [m.id, m.durationMs]));
  for (const r of rows) {
    const content = r.itemSnapshot.content;
    if (content.kind !== "SPEAKING" || !r.answer?.mediaAssetId) continue;
    if (reachedAnswerCap(durationOf.get(r.answer.mediaAssetId), content.answerSeconds)) out.add(r.id);
  }
  return out;
}

/**
 * Recomputes the stored result of an attempt from its rows. `dryRun` computes without writing
 * (the recompute script's preview); `finalize: false` leaves an auto-finalizable result open.
 * Returns the computed result and its status, or undefined when there is nothing to compute.
 */
export async function recomputeResult(attemptId: string, options: { dryRun?: boolean; finalize?: boolean } = {}) {
  const [row] = await db
    .select({ attempt: attempts, exam: examAssessments })
    .from(attempts)
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .where(eq(attempts.id, attemptId));
  if (!row) return;
  // A Teil exam is scored by the 200-point rule (checked before the mode: a Teil final is a COURSE_TEST without `course`).
  const teil = resolvedTeil(row.exam.blueprintSnapshot);
  if (teil) return recomputeTeilResult(row, teil, options);
  // A course test is scored by raw points and fixed cut scores, not by the ability estimate.
  if (row.exam.mode === "COURSE_TEST") {
    if (options.dryRun) return;
    return void (await recomputeCourseResult(row));
  }
  const cfg = row.exam.blueprintSnapshot;
  const runs = await db.select().from(sectionRuns).where(eq(sectionRuns.attemptId, attemptId));
  const runIds = runs.map((r) => r.id);
  const gradings = runIds.length
    ? await db
        .select({ grading: responseGradings, sectionRunId: itemResponses.sectionRunId })
        .from(responseGradings)
        .innerJoin(itemResponses, eq(itemResponses.id, responseGradings.itemResponseId))
        .where(inArray(itemResponses.sectionRunId, runIds))
    : [];
  // The objective answers, for the chance rule (chance.ts): a section not credibly above guessing is A0.
  const objectiveRunIds = runs.filter((r) => isObjectiveSection(r.section)).map((r) => r.id);
  const objectiveAnswers = objectiveRunIds.length
    ? await db
        .select({ sectionRunId: itemResponses.sectionRunId, itemSnapshot: itemResponses.itemSnapshot, score: itemResponses.score, answer: itemResponses.answer })
        .from(itemResponses)
        .where(inArray(itemResponses.sectionRunId, objectiveRunIds))
    : [];

  // A verification judges a speaking take cut by the timer by hand: which tasks hit their answer cap.
  const verifying = row.exam.mode === "LEVEL_VERIFICATION" && !!row.exam.claimedLevel;
  const truncatedTasks = verifying ? await truncatedSpeakingTasks(runs.filter((r) => r.section === "SPEAKING").map((r) => r.id)) : new Set<string>();

  const evidence: SectionEvidence[] = [];
  let anyPending = false;
  let anyUndecided = false;
  // False while any enabled section has not produced its evidence yet: not
  // run, still closing (submitted but theta not written), or skipped. Nothing
  // is finalized automatically on partial evidence.
  let evidenceComplete = true;
  for (const s of enabledSections(cfg)) {
    const run = runs.find((r) => r.section === s.section);
    if (!run?.submittedAt || run.completion === "SKIPPED") {
      evidenceComplete = false;
      continue;
    }
    if (isObjectiveSection(s.section)) {
      if (run.thetaMean === null || run.thetaSd === null) {
        evidenceComplete = false;
        continue;
      }
      if (run.stopReason === "INSUFFICIENT") evidenceComplete = false;
      evidence.push({
        section: s.section,
        kind: "OBJECTIVE",
        posterior: { mean: run.thetaMean, sd: run.thetaSd },
        answered: 0,
        insufficient: run.stopReason === "INSUFFICIENT",
        chance: sectionChance(objectiveAnswers.filter((a) => a.sectionRunId === run.id)),
        ...(verifying ? { bands: verificationBands(objectiveAnswers.filter((a) => a.sectionRunId === run.id), row.exam.claimedLevel as Cefr) } : {}),
      });
      continue;
    }
    const mine = gradings.filter((g) => g.sectionRunId === run.id).map((g) => g.grading);
    if (mine.length === 0) continue;
    const levels = mine.map(gradingLevel);
    if (mine.some((g) => g.status === "PENDING")) anyPending = true;
    if (mine.some((g) => !g.finalLevel)) anyUndecided = true;
    const known = levels.map((l) => l.level).filter((l): l is ResultLevel => !!l);
    const complete = known.length === levels.length;
    evidence.push({
      section: s.section,
      kind: "PRODUCTIVE",
      level: complete ? medianLevel(known) : null,
      decider: complete ? (levels.every((l) => l.decider === "TEACHER") ? "TEACHER" : "AI") : null,
      ...(verifying
        ? {
            tasks: mine.map((g, i): TaskEvidence => ({ level: levels[i].level, decider: levels[i].decider, truncated: truncatedTasks.has(g.itemResponseId) })),
          }
        : {}),
    });
  }

  const [existing] = await db.select().from(examResults).where(eq(examResults.attemptId, attemptId));
  const overrides = {
    overall: existing?.overallOverride ?? null,
    skills: Object.fromEntries(
      Object.entries(existing?.skillOverrides ?? {}).map(([k, v]) => [k, v.level as ResultLevel]),
    ) as Partial<Record<Section, ResultLevel>>,
  };
  const computed = cappedForTeilPlacement(
    cfg,
    computeResult({
      mode: row.exam.mode,
      claimed: row.exam.claimedLevel,
      sections: evidence,
      rules: cfg.passRules,
      overrides,
    }),
    existing,
  );

  let status: "IN_PROGRESS" | "AWAITING_GRADING" | "AWAITING_REVIEW" | "FINAL";
  if (existing?.status === "FINAL") status = "FINAL";
  else if (!row.attempt.completedAt && !row.attempt.terminatedAt) status = "IN_PROGRESS";
  else if (anyPending) status = "AWAITING_GRADING";
  else status = "AWAITING_REVIEW";

  if (options.dryRun) return { computed, status };
  const values = { attemptId, status, computed, updatedAt: new Date() };
  await db
    .insert(examResults)
    .values(values)
    .onConflictDoUpdate({ target: examResults.attemptId, set: { status, computed, updatedAt: new Date() } });

  // An exam with no writing or speaking has nothing for a teacher to judge,
  // so a clear engine result is final the moment the attempt ends. A borderline
  // or imprecise one stays AWAITING_REVIEW: a teacher decides.
  const hasProductive = enabledSections(cfg).some((s) => !isObjectiveSection(s.section));
  const clean = evidenceComplete && !row.attempt.terminatedAt && row.attempt.integrityOutcome !== "INVALID";
  if (options.finalize !== false && autoFinalizes({ status, hasProductive, anyUndecided, clean, computed })) {
    await finalizeResult(attemptId, null, null);
  }
  return { computed, status };
}

/**
 * A Teil placement measures nothing above C1 (plan 2026-12-04-teil-placement, P1.5, T8): the engine's and the AI's
 * levels above C1 read C1 (`capPlacementAtC1`); a teacher's skill or overall level stands. Every other exam's result
 * is returned as it is.
 */
function cappedForTeilPlacement(cfg: BlueprintConfig, computed: ComputedResult, existing: { overallOverride: ResultLevel | null } | undefined): ComputedResult {
  if (!resolvedTeilPlacement(cfg)) return computed;
  return capPlacementAtC1(computed, { overallOverridden: !!existing?.overallOverride });
}

/**
 * A course test's result (spec 2026-10-28): the same rows and the same upsert as
 * any exam, but the numbers are raw points and the verdict is the school's cut
 * scores (`buildCourseComputed`). There is no CEFR estimate, and a course test is
 * never finalized by the engine: a teacher confirms every writing and speaking
 * task and then finalizes.
 */
async function recomputeCourseResult(row: { attempt: typeof attempts.$inferSelect; exam: typeof examAssessments.$inferSelect }) {
  const attemptId = row.attempt.id;
  const cfg = row.exam.blueprintSnapshot;
  if (!cfg.course) {
    console.error(`[exam-results] course test attempt ${attemptId} has no course configuration; result left as it was`);
    return;
  }
  const [owner] = await db.select({ orgId: assessments.orgId }).from(assessments).where(eq(assessments.id, row.attempt.assessmentId));
  const runs = await db.select().from(sectionRuns).where(eq(sectionRuns.attemptId, attemptId));
  const runIds = runs.map((r) => r.id);
  const responses = runIds.length
    ? await db
        .select({
          id: itemResponses.id,
          sectionRunId: itemResponses.sectionRunId,
          sequence: itemResponses.sequence,
          itemSnapshot: itemResponses.itemSnapshot,
          answer: itemResponses.answer,
          score: itemResponses.score,
        })
        .from(itemResponses)
        .where(inArray(itemResponses.sectionRunId, runIds))
    : [];
  const sectionOf = new Map(runs.map((r) => [r.id, r.section]));
  const productiveIds: string[] = [];
  const objectiveIds: string[] = [];
  for (const r of responses) {
    const section = sectionOf.get(r.sectionRunId);
    if (section) (isObjectiveSection(section) ? objectiveIds : productiveIds).push(r.id);
  }
  const gradings = productiveIds.length
    ? await db
        .select({
          itemResponseId: responseGradings.itemResponseId,
          status: responseGradings.status,
          courseProposal: responseGradings.courseProposal,
          coursePoints: responseGradings.coursePoints,
        })
        .from(responseGradings)
        .where(inArray(responseGradings.itemResponseId, productiveIds))
    : [];
  const acceptances = owner && objectiveIds.length ? await loadAcceptances(owner.orgId, objectiveIds) : {};

  const ended = !!row.attempt.completedAt || !!row.attempt.terminatedAt;
  const computed = buildCourseComputed({
    config: cfg.course,
    sections: enabledSections(cfg).map((s) => s.section),
    runs,
    responses,
    gradings,
    acceptances,
    ended,
  });

  const [existing] = await db.select().from(examResults).where(eq(examResults.attemptId, attemptId));
  let status: "IN_PROGRESS" | "AWAITING_GRADING" | "AWAITING_REVIEW" | "FINAL";
  if (existing?.status === "FINAL") status = "FINAL";
  else if (!ended) status = "IN_PROGRESS";
  else if (gradings.some((g) => g.status === "PENDING")) status = "AWAITING_GRADING";
  else status = "AWAITING_REVIEW";
  await db
    .insert(examResults)
    .values({ attemptId, status, computed, updatedAt: new Date() })
    .onConflictDoUpdate({ target: examResults.attemptId, set: { status, computed, updatedAt: new Date() } });
}

/**
 * A Teil exam's result (plan P2.2): the rows of the course path plus `not_reached` and the teacher's decisions in
 * `skill_overrides` (closing an open result, short answers checked), through `buildTeilComputed`. Never finalized here
 * (D9: no Teil result is final without a teacher), and a FINAL result is never rewritten (D16): the signed numbers stay
 * what the panel, the report and the CRM show. Returns undefined for a FINAL result.
 */
async function recomputeTeilResult(
  row: { attempt: typeof attempts.$inferSelect; exam: typeof examAssessments.$inferSelect },
  teil: ResolvedTeilConfig,
  options: { dryRun?: boolean },
) {
  const attemptId = row.attempt.id;
  const [existing] = await db.select().from(examResults).where(eq(examResults.attemptId, attemptId));
  if (existing?.status === "FINAL") return;
  const [owner] = await db.select({ orgId: assessments.orgId }).from(assessments).where(eq(assessments.id, row.attempt.assessmentId));
  const runs = await db.select().from(sectionRuns).where(eq(sectionRuns.attemptId, attemptId));
  const runIds = runs.map((r) => r.id);
  const responses = runIds.length
    ? await db
        .select({
          id: itemResponses.id,
          sectionRunId: itemResponses.sectionRunId,
          sequence: itemResponses.sequence,
          itemSnapshot: itemResponses.itemSnapshot,
          answer: itemResponses.answer,
          score: itemResponses.score,
          notReached: itemResponses.notReached,
        })
        .from(itemResponses)
        .where(inArray(itemResponses.sectionRunId, runIds))
    : [];
  const isTask = (r: (typeof responses)[number]) => r.itemSnapshot.type === "WRITING_PROMPT" || r.itemSnapshot.type === "SPEAKING_PROMPT";
  const productiveIds = responses.filter(isTask).map((r) => r.id);
  const objectiveIds = responses.filter((r) => !isTask(r)).map((r) => r.id);
  const gradings = productiveIds.length
    ? await db
        .select({
          itemResponseId: responseGradings.itemResponseId,
          status: responseGradings.status,
          teilProposal: responseGradings.teilProposal,
          teilBands: responseGradings.teilBands,
        })
        .from(responseGradings)
        .where(inArray(responseGradings.itemResponseId, productiveIds))
    : [];
  const acceptances = owner && objectiveIds.length ? await loadAcceptances(owner.orgId, objectiveIds) : {};

  const ended = !!row.attempt.completedAt || !!row.attempt.terminatedAt;
  const computed = buildTeilComputed({ teil, runs, responses, gradings, acceptances, skillOverrides: existing?.skillOverrides ?? null, ended });

  let status: "IN_PROGRESS" | "AWAITING_GRADING" | "AWAITING_REVIEW";
  if (!ended) status = "IN_PROGRESS";
  else if (gradings.some((g) => g.status === "PENDING")) status = "AWAITING_GRADING";
  else status = "AWAITING_REVIEW";
  if (options.dryRun) return { computed, status };
  await db
    .insert(examResults)
    .values({ attemptId, status, computed, updatedAt: new Date() })
    // A teacher who finalized between the read above and this write keeps the signed result (D16).
    .onConflictDoUpdate({ target: examResults.attemptId, set: { status, computed, updatedAt: new Date() }, setWhere: ne(examResults.status, "FINAL") });
  return { computed, status };
}

/** Freezes the current computed result as final. `userId` null means the engine did it. */
export async function finalizeResult(attemptId: string, userId: string | null, reason: string | null) {
  const [result] = await db.select().from(examResults).where(eq(examResults.attemptId, attemptId));
  if (!result?.computed) return { ok: false as const, code: "NOT_READY" };
  const [assessment] = await db
    .select({ config: examAssessments.blueprintSnapshot })
    .from(attempts)
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .where(eq(attempts.id, attemptId));
  const c = result.computed;
  if (result.finalizedAt) return { ok: false as const, code: "ALREADY_FINAL" };
  // The same rules the teacher's result screen shows as its checklist.
  const [blocker] = finalizeBlockers(c);
  if (blocker) return { ok: false as const, code: blockerErrorCode(blocker) };
  // A Teil exam freezes the 200-point rule's pass / fail (the teacher's close is already in it), never a level, and
  // only by a teacher (D9): the engine never finalizes one.
  const teil = c.teil ?? null;
  if (teil && userId === null) return { ok: false as const, code: "NOT_READY" };
  const overall = teil ? null : c.overall;
  // A course test freezes its pass / fail, not a level.
  const courseOutcome = c.course ? effectiveCourseOutcome(c.course, result.skillOverrides) : null;
  if (teil ? !teil.outcome : c.course ? !courseOutcome : !overall) return { ok: false as const, code: "NOT_READY" };

  const at = new Date().toISOString();
  const finalSkills: Record<string, FinalSkill> = {};
  for (const [section, s] of Object.entries(c.skills)) {
    if (!s?.level || teil) continue;
    const override = result.skillOverrides[section];
    finalSkills[section] = override ?? {
      level: s.level,
      decider: s.decider ?? "ENGINE",
      userId: s.decider === "TEACHER" ? userId : null,
      reason: null,
      at,
    };
  }
  const now = new Date();
  const [att] = await db.select().from(attempts).where(eq(attempts.id, attemptId));
  // Automatic release only for a clean attempt: a teacher releases the rest by hand.
  const release =
    (assessment?.config.autoRelease ?? false) &&
    att?.integrityOutcome !== "INVALID" &&
    att?.integritySummary?.level !== "ATTENTION" &&
    !att?.terminatedAt;
  const frozen = await db
    .update(examResults)
    .set({
      status: "FINAL",
      finalOverall: overall,
      finalSkills,
      finalOutcome: teil ? teil.outcome : c.course ? courseOutcome : (c.verification?.outcome ?? null),
      finalizedBy: userId,
      finalizedAt: now,
      ...(release ? { releasedAt: now, releasedBy: userId } : {}),
      updatedAt: now,
    })
    .where(and(eq(examResults.attemptId, attemptId), isNull(examResults.finalizedAt)))
    .returning({ id: examResults.id });
  void reason;
  // Nothing updated: someone finalized it between the read above and this write.
  if (frozen.length === 0) return { ok: false as const, code: "ALREADY_FINAL" };
  return { ok: true as const };
}

/** Rows the grading cron should look at, oldest first. */
export async function pendingGradingCount() {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(responseGradings)
    .where(eq(responseGradings.status, "PENDING"));
  return row?.n ?? 0;
}

export { TRANSCRIBABLE };
