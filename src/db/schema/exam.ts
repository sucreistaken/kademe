import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { BlueprintConfig } from "@/lib/exam/blueprint";
import type { CommonWritingError, CoursePoints, CourseRubricProposal } from "@/lib/exam/course/types";
import type { GradingProposal } from "@/lib/exam/grading";
import type { ComputedResult } from "@/lib/exam/result";
import type { TeilBands, TeilRubricProposal } from "@/lib/exam/teil/rubric";
import type { StudentFeedbackStore } from "@/lib/exam/student-feedback";
import type { ItemContent, ItemKey, ItemRubric, StimulusImageRef } from "@/lib/exam/types";
import { assessments, attempts, itemResponses } from "./assessment";
import { aiRuns } from "./compliance";
import {
  blueprintStatus,
  cefrLevel,
  decider,
  examMode,
  gradingStatus,
  itemOrigin,
  itemStatus,
  itemType,
  locale,
  resultLevel,
  resultStatus,
  section,
  teilSetSource,
  teilSetVerdict,
  verificationOutcome,
} from "./enums";
import { organizations, users } from "./org";

/**
 * An exam a school can send: which sections, how long, adaptive or fixed, who
 * sees what, how strict the proctoring is. Invites copy the config onto the
 * assessment, so editing a blueprint never touches a running exam.
 */
export const examBlueprints = pgTable(
  "exam_blueprints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    mode: examMode("mode").notNull(),
    status: blueprintStatus("status").notNull().default("DRAFT"),
    config: jsonb("config").$type<BlueprintConfig>().notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /**
     * The ready template (src/lib/exam/templates) this exam was published from
     * by the invite form, unchanged. Null for every exam a manager built or
     * edited. At most one published exam per organisation and template.
     */
    templateKey: text("template_key"),
  },
  (t) => [
    index("blueprints_org_idx").on(t.orgId),
    uniqueIndex("blueprints_one_published_template").on(t.orgId, t.templateKey).where(sql`status = 'PUBLISHED' AND template_key IS NOT NULL`),
  ],
);

/**
 * The language exam's half of an invitation. The blueprint is copied here at
 * invite time, so the exam this student takes never changes under them. The
 * core `assessments` row knows nothing about this table.
 */
export const examAssessments = pgTable(
  "exam_assessments",
  {
    assessmentId: uuid("assessment_id")
      .primaryKey()
      .references(() => assessments.id, { onDelete: "cascade" }),
    blueprintId: uuid("blueprint_id")
      .notNull()
      .references(() => examBlueprints.id, { onDelete: "restrict" }),
    blueprintName: text("blueprint_name").notNull(),
    blueprintSnapshot: jsonb("blueprint_snapshot").$type<BlueprintConfig>().notNull(),
    mode: examMode("mode").notNull(),
    /** The level the student says they hold. Required for a verification exam. */
    claimedLevel: cefrLevel("claimed_level"),
  },
  (t) => [
    index("exam_assessments_blueprint_idx").on(t.blueprintId),
    check(
      "claimed_for_verification",
      sql`${t.mode} <> 'LEVEL_VERIFICATION' OR ${t.claimedLevel} IS NOT NULL`,
    ),
  ],
);

/**
 * A fixed part ("Teil") of an exam as one unit: stimuli and items that are
 * served whole (spec 2026-12-04). Rows are never edited in place: a changed file, or
 * an edit in the panel, becomes a new version.
 */
export const teilSets = pgTable(
  "teil_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Natural key of the set file, e.g. "official/telc-b1-uebungstest-1/lesen-1". */
    key: text("key").notNull(),
    version: integer("version").notNull().default(1),
    level: cefrLevel("level").notNull(),
    /** Part id in the template, e.g. "L3". */
    part: text("part").notNull(),
    /** One TeilFormat: a set fills one component of its part. */
    format: text("format").notNull(),
    source: teilSetSource("source").notNull(),
    /** "goethe" | "telc" | "oesd" | "testdaf" | a publisher name. */
    provider: text("provider"),
    sourceRef: jsonb("source_ref").$type<{ file: string; exam: string; part: string; pages?: string }>(),
    licenseNote: text("license_note").notNull().default(""),
    title: text("title").notNull(),
    instruction: text("instruction").notNull().default(""),
    status: itemStatus("status").notNull().default("DRAFT"),
    /** sha256 of the canonical set file content. */
    contentHash: text("content_hash").notNull(),
    blind: jsonb("blind").$type<{ agreed: boolean; solver: string; notes?: string }>(),
    /**
     * The teacher's after-the-fact review of this version (review list, plan 2026-12-04-teil-review-list R1): FINE,
     * or RETIRED with the reason in `reviewNote` (the set is then RETIRED too). A new version starts unreviewed.
     */
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewVerdict: teilSetVerdict("review_verdict"),
    reviewNote: text("review_note"),
    /**
     * Who wrote this version in the panel and when (the set editor, spec 2026-12-10-teil-set-editor): an edit or a
     * restored older version. Null for a version from a file import or the audit. The import refuses to replace such a
     * version (EDITED_IN_PANEL) unless told to.
     */
    editedBy: uuid("edited_by").references(() => users.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("teil_sets_org_key_version").on(t.orgId, t.key, t.version),
    index("teil_sets_org_level_part_idx").on(t.orgId, t.level, t.part, t.status),
    index("teil_sets_review_idx").on(t.orgId, t.source, t.reviewVerdict),
  ],
);

/** A reading passage or a listening clip that several items share. */
export const stimuli = pgTable(
  "stimuli",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    section: section("section").notNull(),
    level: cefrLevel("level").notNull(),
    title: text("title").notNull(),
    /** Reading: the passage. Listening: the script, which never reaches the student. */
    body: text("body").notNull(),
    topic: text("topic").notNull().default(""),
    speakers: jsonb("speakers").$type<Array<{ label: string; voice: "A" | "B" | "C" | "D" }>>(),
    audioKey: text("audio_key"),
    audioMime: text("audio_mime"),
    audioDurationMs: integer("audio_duration_ms"),
    /** Hash of script + voices the audio was made from, so a script edit is noticed. */
    audioSourceHash: text("audio_source_hash"),
    /**
     * Listening plays allowed for this clip. Null means the exam setting applies;
     * the effective value is the smaller of the two.
     */
    maxPlays: smallint("max_plays"),
    origin: itemOrigin("origin").notNull().default("TEACHER"),
    aiRunId: uuid("ai_run_id").references(() => aiRuns.id, { onDelete: "set null" }),
    /** Seed key, so re-seeding and the TTS script can find the row. */
    seedKey: text("seed_key"),
    /** A course test form this text belongs to ("B1.1:A", spec 2026-10-28); null for the bank. */
    courseForm: text("course_form"),
    /** The Teil set this text belongs to (spec 2026-12-04); null for the bank. */
    teilSetId: uuid("teil_set_id").references(() => teilSets.id, { onDelete: "restrict" }),
    teilOrder: integer("teil_order"),
    /** Pictures of the text (signs, notices, charts), in reading order; `card` places one inside a card of the body. */
    images: jsonb("images").$type<StimulusImageRef[]>(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stimuli_org_section_level_idx").on(t.orgId, t.section, t.level),
    check("stimuli_max_plays_range", sql`${t.maxPlays} IS NULL OR ${t.maxPlays} BETWEEN 1 AND 3`),
  ],
);

/** One question in the bank. `content` is what a student may see; the rest is not. */
export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    section: section("section").notNull(),
    level: cefrLevel("level").notNull(),
    /** Rasch difficulty in logits, set from the level band until real data calibrates it. */
    difficulty: real("difficulty").notNull(),
    type: itemType("type").notNull(),
    skillTag: text("skill_tag").notNull(),
    stimulusId: uuid("stimulus_id").references(() => stimuli.id, { onDelete: "restrict" }),
    orderInStimulus: integer("order_in_stimulus").notNull().default(0),
    prompt: text("prompt").notNull(),
    content: jsonb("content").$type<ItemContent>().notNull(),
    answerKey: jsonb("answer_key").$type<ItemKey>().notNull(),
    rubric: jsonb("rubric").$type<ItemRubric>(),
    explanation: text("explanation"),
    points: integer("points").notNull().default(1),
    status: itemStatus("status").notNull().default("DRAFT"),
    origin: itemOrigin("origin").notNull().default("TEACHER"),
    aiRunId: uuid("ai_run_id").references(() => aiRuns.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    exposureCount: integer("exposure_count").notNull().default(0),
    /** Seed key (see seed-bank/seed-key.ts), so the bank top-up knows which starter items an org has. */
    seedKey: text("seed_key"),
    /**
     * A course test form this item belongs to ("B1.1:A", spec 2026-10-28) and
     * its position in its section. Null for the bank: random draws, coverage
     * and the bank screen never see course items, a course form serves only them.
     */
    courseForm: text("course_form"),
    courseOrder: integer("course_order"),
    /** The Teil set this item belongs to and its position in the set (spec 2026-12-04); null for the bank. */
    teilSetId: uuid("teil_set_id").references(() => teilSets.id, { onDelete: "restrict" }),
    teilOrder: integer("teil_order"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("items_pool_idx").on(t.orgId, t.section, t.level, t.status),
    index("items_stimulus_idx").on(t.stimulusId),
    uniqueIndex("items_seed_key_per_org").on(t.orgId, t.seedKey),
    index("items_course_form_idx").on(t.orgId, t.courseForm, t.section, t.courseOrder),
    index("items_teil_set_idx").on(t.teilSetId, t.teilOrder),
  ],
);

/**
 * A grader's view of one writing or speaking answer: the AI proposal as it
 * came back, and the teacher's decision next to it. Both stay, so the report
 * can say "AI proposed B1, confirmed by X" or "changed to A2 by X because ...".
 */
export const responseGradings = pgTable(
  "response_gradings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemResponseId: uuid("item_response_id")
      .notNull()
      .references(() => itemResponses.id, { onDelete: "cascade" })
      .unique(),
    status: gradingStatus("status").notNull().default("PENDING"),
    /** Level the task was written for. An answer can show at most one level above. */
    taskLevel: cefrLevel("task_level").notNull(),
    aiProposal: jsonb("ai_proposal").$type<GradingProposal>(),
    /** Result levels (A0 to C2): an answer with no German to score can be A0. */
    aiLevel: resultLevel("ai_level"),
    aiRunId: uuid("ai_run_id").references(() => aiRuns.id, { onDelete: "set null" }),
    aiModel: text("ai_model"),
    aiError: text("ai_error"),
    proposedAt: timestamp("proposed_at", { withTimezone: true }),
    finalLevel: resultLevel("final_level"),
    /** Per-criterion teacher levels, when the teacher changed them individually. */
    finalCriteria: jsonb("final_criteria").$type<Record<string, string>>(),
    /** Course tests (spec 2026-10-28): the AI's rubric points proposal (purpose COURSE_RUBRIC). Null otherwise. */
    courseProposal: jsonb("course_proposal").$type<CourseRubricProposal>(),
    /** Course tests: the decided points per criterion and the ticked common errors. Null until decided. */
    coursePoints: jsonb("course_points").$type<{ points: CoursePoints; commonErrors?: CommonWritingError[] }>(),
    /** Teil exams (plan 2026-12-04): the AI's (or a rule's) rubric bands 0-4 per criterion (purpose TEIL_RUBRIC). Null otherwise. */
    teilProposal: jsonb("teil_proposal").$type<TeilRubricProposal>(),
    /** Teil exams: the decided bands per criterion. Null until a teacher confirms or changes them. */
    teilBands: jsonb("teil_bands").$type<{ bands: TeilBands }>(),
    decider: decider("decider"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    reason: text("reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("gradings_status_idx").on(t.status)],
);

export const responseGradingRevisions = pgTable(
  "response_grading_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gradingId: uuid("grading_id")
      .notNull()
      .references(() => responseGradings.id, { onDelete: "cascade" }),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>().notNull(),
    reason: text("reason").notNull(),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("grading_revisions_idx").on(t.gradingId, t.at)],
);

export type FinalSkill = {
  level: string;
  decider: "ENGINE" | "AI" | "TEACHER";
  userId: string | null;
  reason: string | null;
  at: string;
};

/** One result per attempt, recomputed whenever evidence or a decision changes. */
export const examResults = pgTable("exam_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  attemptId: uuid("attempt_id")
    .notNull()
    .references(() => attempts.id, { onDelete: "cascade" })
    .unique(),
  status: resultStatus("status").notNull().default("IN_PROGRESS"),
  /** What the engine and graders say right now. Recomputed, never edited. */
  computed: jsonb("computed").$type<ComputedResult>(),
  /** Teacher overrides of skill levels; the reason is required. */
  skillOverrides: jsonb("skill_overrides").$type<Record<string, FinalSkill>>().notNull().default({}),
  overallOverride: resultLevel("overall_override"),
  overallOverrideReason: text("overall_override_reason"),
  finalOverall: resultLevel("final_overall"),
  finalSkills: jsonb("final_skills").$type<Record<string, FinalSkill>>(),
  finalOutcome: verificationOutcome("final_outcome"),
  finalizedBy: uuid("finalized_by").references(() => users.id, { onDelete: "set null" }),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  releasedBy: uuid("released_by").references(() => users.id, { onDelete: "set null" }),
  /**
   * The teacher's choice at release whether the student sees the CEFR level.
   * Null follows the exam's resultVisibility.
   */
  levelShown: boolean("level_shown"),
  /** AI-drafted note for the student; only `approved` (a teacher's decision) ever reaches the report. */
  studentFeedback: jsonb("student_feedback").$type<StudentFeedbackStore>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const examResultRevisions = pgTable(
  "exam_result_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resultId: uuid("result_id")
      .notNull()
      .references(() => examResults.id, { onDelete: "cascade" }),
    /** "overall", "skill:WRITING", "finalize", "release", "reopen". */
    field: text("field").notNull(),
    before: jsonb("before").$type<unknown>(),
    after: jsonb("after").$type<unknown>(),
    reason: text("reason"),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("result_revisions_idx").on(t.resultId, t.at)],
);

/**
 * The student's answer to the end-of-exam survey (placement and level
 * verification alike): one row per invitation, written once from the finished
 * screen and read only by the school's panel. It carries no score or level of
 * the exam, and no personal data except what the student chooses to type in
 * `comment`.
 *
 * Retention follows the invitation: the row is removed with its assessment,
 * which the retention purge does when it deletes the candidate record (the
 * same path as problem reports and every other free text a student typed).
 * `locale` is the language the student read the survey in, so a comment can be
 * read in context.
 */
export const examFeedback = pgTable(
  "exam_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id").notNull(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** 1 (very poor) to 5 (very good). The only required answer. */
    overall: smallint("overall").notNull(),
    /** How clear the instructions were, 1 to 5; null when skipped. */
    clarity: smallint("clarity"),
    /** How easy the exam screen was to use, 1 to 5; null when skipped. */
    usability: smallint("usability"),
    /** "Did you have a technical problem?"; null when not answered. */
    technicalProblem: boolean("technical_problem"),
    comment: text("comment"),
    locale: locale("locale").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /** One answer per invitation; a second write finds this and does nothing. */
    unique("exam_feedback_assessment_unique").on(t.assessmentId),
    index("exam_feedback_org_created_idx").on(t.orgId, t.createdAt),
    check("exam_feedback_overall_range", sql`${t.overall} BETWEEN 1 AND 5`),
    check("exam_feedback_clarity_range", sql`${t.clarity} IS NULL OR ${t.clarity} BETWEEN 1 AND 5`),
    check("exam_feedback_usability_range", sql`${t.usability} IS NULL OR ${t.usability} BETWEEN 1 AND 5`),
    check("exam_feedback_comment_length", sql`char_length(${t.comment}) <= 1000`),
    /** The row's organisation is its invitation's, enforced by the database (as candidate_requests). */
    foreignKey({
      name: "exam_feedback_assessment_org_fk",
      columns: [t.assessmentId, t.orgId],
      foreignColumns: [assessments.id, assessments.orgId],
    }).onDelete("cascade"),
  ],
);
