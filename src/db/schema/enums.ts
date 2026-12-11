import { pgEnum } from "drizzle-orm/pg-core";
import { PROCTOR_EVENT_TYPES } from "../../lib/proctor/taxonomy";
import { CANDIDATE_LOCALES } from "../../i18n/locale";
import { TEIL_SET_SOURCES } from "../../lib/exam/teil/sources";
import { CEFR_LEVELS, EXAM_MODES, ITEM_TYPES, RESULT_LEVELS, SECTIONS } from "../../lib/exam/types";

/**
 * Every fixed status list in the product, in one place. Adding a value is a
 * product decision, not a refactor.
 */

export const userRole = pgEnum("user_role", [
  "OWNER", // everything, including deletion, export and settings
  "MANAGER", // build exams and assessments, run the bank, invite, grade, finalize
  "REVIEWER", // grade and look at evidence only
]);

export const examMode = pgEnum("exam_mode", EXAM_MODES);
export const section = pgEnum("section", SECTIONS);
export const cefrLevel = pgEnum("cefr_level", CEFR_LEVELS);
/**
 * Levels a result can carry: `cefr_level` and A0 (Pre-A1) below A1. Only the
 * result columns use it (computed, AI and teacher levels); items, stimuli, task
 * levels and claimed levels stay `cefr_level`, so nothing can be written for A0.
 */
export const resultLevel = pgEnum("result_level", RESULT_LEVELS);
export const itemType = pgEnum("item_type", ITEM_TYPES);

export const itemStatus = pgEnum("item_status", [
  "DRAFT", // written or generated, not yet approved; never served
  "APPROVED",
  "REJECTED",
  "RETIRED", // was live, taken out of rotation; kept for old reports
]);

export const itemOrigin = pgEnum("item_origin", ["SEED", "TEACHER", "AI"]);

/** Where a Teil set comes from (src/lib/exam/teil/sources.ts). */
export const teilSetSource = pgEnum("teil_set_source", TEIL_SET_SOURCES);

/** A teacher's after-the-fact review of a Teil set version (spec 2026-12-04, ledger 7). */
export const teilSetVerdict = pgEnum("teil_set_verdict", [
  "FINE", // looked at and kept
  "RETIRED", // taken out of Teil draws by a teacher, with a reason
]);

export const blueprintStatus = pgEnum("blueprint_status", ["DRAFT", "PUBLISHED", "ARCHIVED"]);

/**
 * Which solution an invitation belongs to. A new solution adds one value here
 * and nothing else in the core schema.
 */
export const solution = pgEnum("solution", ["LANGUAGE_EXAM", "HIRING"]);

/**
 * RETAKE_AVAILABLE belongs to hiring: a retake reuses the same link and opens
 * a new attempt. The language exam never produces it.
 */
export const linkStatus = pgEnum("link_status", ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "EXPIRED", "RETAKE_AVAILABLE"]);

export const runCompletion = pgEnum("run_completion", [
  "PENDING",
  "COMPLETE",
  "PARTIAL", // submitted with unanswered items
  "SKIPPED",
  "EXPIRED", // closed by the clock
]);

export const mediaStatus = pgEnum("media_status", [
  "UPLOADING",
  "READY",
  "INCOMPLETE", // browser died mid-recording, the parts we have are playable
  "FAILED",
]);

export const gradingStatus = pgEnum("grading_status", [
  "PENDING", // waiting for the answer to be ready or for the AI
  "AI_PROPOSED", // the AI suggested a level; a teacher has not looked yet
  "AI_FAILED", // no proposal; the teacher grades from scratch
  "CONFIRMED", // the teacher accepted the AI proposal
  "OVERRIDDEN", // the teacher set a different level, with a reason
]);

export const decider = pgEnum("decider", ["ENGINE", "AI", "TEACHER"]);

export const resultStatus = pgEnum("result_status", [
  "IN_PROGRESS",
  "AWAITING_GRADING",
  "AWAITING_REVIEW",
  "FINAL",
]);

export const verificationOutcome = pgEnum("verification_outcome", ["PASS", "FAIL", "INCONCLUSIVE"]);

export const integrityOutcome = pgEnum("integrity_outcome", ["VALID", "RETAKE", "INVALID"]);

/**
 * What the AI is used for. Placing a student and grading their writing and
 * speaking are high-risk uses under the EU AI Act (Annex III, education), so
 * every one of these is a proposal a teacher confirms or changes, and every
 * call lands in `ai_runs`. Inferring emotion, personality or identity is a
 * prohibited practice in education and has no purpose here.
 */
export const aiPurpose = pgEnum("ai_purpose", [
  "ITEM_GENERATION", // draft questions; a teacher approves each before use
  "TTS", // listening audio from a script
  "TRANSCRIPTION", // speech to text for speaking answers
  "WRITING_GRADING", // proposed CEFR level with quoted evidence
  "SPEAKING_GRADING", // same, from the transcript
  "PROCTOR_REVIEW", // observable facts in proctoring frames, never intent
  "ANCHOR_DRAFT", // proposed 1-5 behavioural anchors for a competency; a person accepts or edits them
  "HIRING_DRAFT", // a hiring assessment proposed from a job ad; a person accepts each card
  "QUESTION_CHECK", // flags leading, double, vague or protected-trait questions; suggestions only
  "CREATE_ROUTER", // routes one sentence from the Advanced box to a creator; it writes only its own draft row
  "HIRING_ROLE_BRIEF", // asks the manager about a role, then writes a summary and a job ad they can correct
  "HIRING_REVISE", // rewrites a draft assessment (or one question) on the manager's instruction; undoable
  "STUDENT_FEEDBACK", // a short note for the student on a finished exam; a teacher edits and approves it before the report shows it
  "COURSE_RUBRIC", // proposed rubric points for a course test's writing or speaking answer; a teacher confirms or changes them
  "TEIL_RUBRIC", // proposed rubric bands for a Teil exam's writing or speaking answer; a teacher confirms or changes them
  "DIALOG_BRANCH", // a dialogue turn's answer transcribed during the exam to choose the partner's next line
  "DIALOG_PARTNER", // the live dialogue partner: one model call (next move) or one voiced line, during the exam
]);

export const proctorEventType = pgEnum("proctor_event_type", PROCTOR_EVENT_TYPES);
export const proctorSeverity = pgEnum("proctor_severity", ["INFO", "LOW", "MEDIUM", "HIGH"]);
export const proctorSource = pgEnum("proctor_source", ["BROWSER", "MODEL", "SERVER"]);
export const evidenceKind = pgEnum("evidence_kind", ["WEBCAM_FRAME", "SCREEN_FRAME", "CLIP_VIDEO", "CLIP_AUDIO"]);
export const evidenceTrigger = pgEnum("evidence_trigger", ["REFERENCE", "PERIODIC", "VIOLATION"]);
export const aiReviewStatus = pgEnum("ai_review_status", ["QUEUED", "DONE", "FAILED", "SKIPPED"]);
export const aiVerdict = pgEnum("ai_verdict", ["CONFIRMED", "NOT_CONFIRMED", "UNCLEAR"]);
export const teacherFlagStatus = pgEnum("teacher_flag_status", ["OPEN", "CONFIRMED", "DISMISSED"]);

/** Candidate locales (tr, en for everyone; de, es, ar only for exam students). */
export const locale = pgEnum("locale", CANDIDATE_LOCALES);

/** Observation tags under a competency: evidence for (+) or against (-). */
export const observationPolarity = pgEnum("observation_polarity", ["POSITIVE", "NEGATIVE"]);

/** Hiring (hiring solution design 2). A published version is frozen by triggers (migration 0006). */
export const hiringOpeningStatus = pgEnum("hiring_opening_status", ["DRAFT", "OPEN", "CLOSED"]);
export const hiringVersionStatus = pgEnum("hiring_version_status", ["DRAFT", "PUBLISHED"]);
export const hiringProctorLevel = pgEnum("hiring_proctor_level", ["OFF", "BASIC", "STANDARD", "STRICT"]);
export const hiringActivityType = pgEnum("hiring_activity_type", [
  "VIDEO",
  "AUDIO",
  "LONG_TEXT",
  "SHORT_TEXT",
  "SINGLE_CHOICE",
  "MULTI_CHOICE",
  "FILE_UPLOAD",
]);
export const hiringStageTimeout = pgEnum("hiring_stage_timeout", ["AUTO_SUBMIT", "AUTO_CLOSE", "ALLOW_GRACE", "ALLOW_LATE"]);
export const hiringMemberRole = pgEnum("hiring_member_role", ["EVALUATOR"]);

/**
 * Advanced "create" (spec 2026-10-06-advanced-ai-create-design 5.3): what a
 * draft builds and where it stands. A new creator kind is a migration.
 */
export const CREATION_KINDS = ["EXAM", "QUESTION_SET", "POSITION"] as const;
export const creationKind = pgEnum("creation_kind", CREATION_KINDS);
export const CREATION_STATUSES = ["ASKING", "DRAFTED", "APPLIED", "DISCARDED", "FAILED"] as const;
export const creationStatus = pgEnum("creation_status", CREATION_STATUSES);
