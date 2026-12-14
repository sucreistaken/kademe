import type { TeilItemTag } from "./teil/types";

/**
 * The shared vocabulary of the exam engine.
 *
 * Everything here is plain data so the pure modules, the database schema, the
 * seed bank and the client can all agree on one shape. Anything the student
 * must never see (keys, rubrics, difficulty, listening transcripts) lives in
 * its own type and is only ever read on the server. The single function that
 * turns an item into what the browser receives is `toCandidateItem` in
 * `./safe.ts`.
 */

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

/**
 * The levels a result can carry: the CEFR levels and, below A1, A0, the Pre-A1
 * band of the CEFR Companion Volume (2020): no German yet that can be scored.
 * Items, tasks and claimed levels stay `Cefr` (A1 to C2): nothing is written
 * for A0 and nobody claims it. Section, overall and teacher-set levels, the
 * placement and every report use `ResultLevel`.
 */
export const RESULT_LEVELS = ["A0", ...CEFR_LEVELS] as const;
export type ResultLevel = (typeof RESULT_LEVELS)[number];
/** The result level below A1 (Pre-A1). */
export const PRE_A1 = "A0" satisfies ResultLevel;

export const SECTIONS = ["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"] as const;
export type Section = (typeof SECTIONS)[number];

/** Sections scored by the engine from a key, as opposed to judged by a person. */
export const OBJECTIVE_SECTIONS = ["GRAMMAR", "READING", "LISTENING"] as const;
export type ObjectiveSection = (typeof OBJECTIVE_SECTIONS)[number];
export const PRODUCTIVE_SECTIONS = ["WRITING", "SPEAKING"] as const;
export type ProductiveSection = (typeof PRODUCTIVE_SECTIONS)[number];

export const isObjectiveSection = (s: Section): s is ObjectiveSection =>
  (OBJECTIVE_SECTIONS as readonly string[]).includes(s);

export const EXAM_MODES = ["PLACEMENT", "LEVEL_VERIFICATION", "COURSE_TEST"] as const;
export type ExamMode = (typeof EXAM_MODES)[number];

export const ITEM_TYPES = [
  "SINGLE_CHOICE",
  "MULTI_CHOICE",
  "TRUE_FALSE_NG",
  "GAP_FILL",
  "MATCHING",
  "SHORT_TEXT",
  "WRITING_PROMPT",
  "SPEAKING_PROMPT",
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export type TfngValue = "R" | "F" | "NG";

/**
 * A picture in the bank. Server only: `storageKey` is "bank/images/<sha16>.webp", content addressed like
 * listening audio, and never reaches the student's browser (the student gets a slot, see safe.ts later).
 */
export type ImageRef = { storageKey: string; w: number; h: number; alt: string };

/** What the student may see, besides the prompt. Shape follows the item type. */
export type ItemContent =
  | {
      kind: "CHOICE";
      options: Array<{ id: string; text: string; image?: ImageRef }>;
      /** MULTI_CHOICE only: the exact number of boxes to tick ("Kreuzen Sie 4 an"). Scoring is unchanged. */
      pick?: number;
    }
  /** `twoWay`: only Richtig / Falsch, no "nicht im Text" (ÖSD and telc A1-B1 use two answers).
   *  `wording`: "JA_NEIN" shows Ja / Nein / Text sagt dazu nichts instead of Richtig / Falsch / Nicht im Text;
   *  the stored values stay R / F / NG. */
  | {
      kind: "TFNG";
      statements: Array<{ id: string; text: string }>;
      twoWay?: boolean;
      wording?: "JA_NEIN";
    }
  /** The prompt carries `{{id}}` markers where each gap sits. `choices` turns a
   *  gap into a drop-down; without it the gap is typed. */
  | { kind: "GAP"; gaps: Array<{ id: string; choices?: string[] }> }
  | {
      kind: "MATCHING";
      left: Array<{ id: string; text: string }>;
      right: Array<{ id: string; text: string; image?: ImageRef }>;
    }
  | { kind: "SHORT_TEXT"; maxChars: number }
  /**
   * `images`: shown above the task, visible the whole time.
   * Length: a range (`minWords` and `maxWords`, every task of the school's own bank), or as an official task prints
   * it: `minWords` alone ("mindestens 150 Wörter"), `aboutWords` alone ("circa 80 Wörter") or none of them. Read
   * through `writingLength` (writing-length.ts).
   */
  | { kind: "WRITING"; minWords?: number; maxWords?: number; aboutWords?: number; images?: ImageRef[] }
  | {
      kind: "SPEAKING";
      thinkSeconds: number;
      answerSeconds: number;
      maxTakes: number;
      /** Shown above the task, visible the whole time. */
      images?: ImageRef[];
      /**
       * Sub-questions of one monologue task (Teil exams, plan D12): one think time, one recording; each step is shown
       * in turn with its own answer time, and the step times add up to `answerSeconds`. Dialogue turns are never
       * written here.
       */
      steps?: Array<{ text: string; answerSeconds: number }>;
      /**
       * A dialogue with a scripted partner (Teil format DIALOG, plan 2026-12-04 step 6, D1): what the candidate may know,
       * the partner's name and the answer time of each turn (they add up to `answerSeconds`). The script itself is the
       * item's DIALOG key, which never leaves the server. Never together with `steps`.
       */
      dialog?: { partner: string; turns: Array<{ answerSeconds: number }> };
    };

/** Voices of `src/lib/tts.ts` VOICES (A Kore, B Charon, C Puck, D Leda). */
export type DialogVoice = "A" | "B" | "C" | "D";
/** A phrase rule on the previous answer: some `any` phrase occurs, no `none` phrase occurs (dialog.ts, D17). */
export type DialogRule = { any: string[]; none?: string[] };
/** A partner line. `audioKey`/`audioMs` are written by `pnpm bank:tts`, never by a set file. */
export type DialogLine = { say: string; audioKey?: string; audioMs?: number };
/** One turn of the script: the partner's default line and at most one alternative, chosen by a rule on the previous answer. */
export type DialogTurnKey = { line: DialogLine; alt?: { line: DialogLine; when: DialogRule } };

/** Server only. */
export type ItemKey =
  | { kind: "CHOICE"; correct: string[] }
  | { kind: "TFNG"; answers: Record<string, TfngValue> }
  /**
   * Every accepted spelling per gap. Compared after `normalizeAnswer`.
   * `distractors`: hand-written wrong word parts for a C-test pool. They live in
   * the key, not the content, so a seed sync can ship them without new items.
   * `topics`: per gap id, a topic id from `topics.ts` (e.g. "dativ"). Lives in the key so a seed sync can
   * ship it to existing texts; never sent to the student.
   */
  | {
      kind: "GAP";
      answers: Record<string, string[]>;
      distractors?: string[];
      topics?: Record<string, string>;
    }
  | { kind: "MATCHING"; pairs: Record<string, string> }
  | { kind: "SHORT_TEXT"; accepted: string[] }
  | { kind: "NONE" }
  /** The script of a dialogue (SPEAKING content with `dialog`): the partner's voice and one entry per turn. */
  | { kind: "DIALOG"; voice: DialogVoice; turns: DialogTurnKey[] };

export type DialogKey = Extract<ItemKey, { kind: "DIALOG" }>;

export type DialogBranchReason = "NO_ALT" | "MATCH" | "NO_MATCH" | "NO_ANSWER" | "TIMEOUT" | "STT_FAILED";
/** Server only: which line the partner said before this turn's answer, why, and how often it was served. */
export type DialogPartnerTurn = {
  line: "DEFAULT" | "ALT";
  reason: DialogBranchReason;
  from: "TRANSCRIPT" | "TYPED" | null;
  ms: number;
  at: string;
  serves: number;
  shownAsText?: boolean;
  /*
   * A live partner's move (spec 2026-12-11, `answer.dialogLive`); all absent on a scripted dialogue. In a live dialogue
   * `answer.turns` holds one entry per move: a step (one goal, `key.turns[step]`) has one move, or two when the partner
   * repeats, reprompts or redirects once inside it.
   */
  /** The step (goal index) this move asks for. */
  step?: number;
  move?: LiveMove;
  /** LIVE: written by the model and validated; SCRIPT: a scripted or fixed line, `fallback` says why. */
  source?: "LIVE" | "SCRIPT";
  fallback?: LiveFallbackReason;
  /** The line as spoken (the model's or the script's), so the exchange never has to guess it. */
  say?: string;
  /** The line's audio as served (ElevenLabs, or the script's own clip once that failed) and its length. */
  audioKey?: string;
  audioMs?: number;
  /** The `ai_runs` row of the model call that wrote or judged this move (absent: no call). */
  runId?: string;
  /** Milliseconds the live part of the decision took (model, validation, speech), transcription excluded. */
  liveMs?: number;
  /** The model's judgement of the answer to THIS move against its step's goal, written with the next move. Teacher only. */
  goalMet?: LiveGoalMet;
  /** B2 and C1: the candidate asked to read the line ("Show text"). */
  textShown?: boolean;
};
/** One turn of a dialogue answer (a move of a live dialogue), written by the server only. */
export type DialogTurnAnswer = { partner?: DialogPartnerTurn; mediaAssetId?: string; text?: string; closedEmpty?: boolean };

export type LiveMove = "ASK" | "REACT_AND_ASK" | "REPEAT" | "REPROMPT" | "REDIRECT" | "CLOSE";
export type LiveGoalMet = "yes" | "partly" | "no";
export type LiveFallbackReason =
  | "FIRST_LINE"
  | "TIMEOUT"
  | "MODEL_FAILED"
  | "INVALID"
  | "NO_MODEL"
  | "FIXED_HELP"
  | "FIXED_INJECTION"
  | "FIXED_AI_QUESTION"
  | "FIXED_LANGUAGE"
  | "FIXED_NOT_UNDERSTOOD"
  | "TTS_FAILED"
  /** The live voice failed earlier in this dialogue, so the rest of it is the script with the script's own clips. */
  | "SCRIPT_VOICE";
/**
 * A dialogue's mode, fixed by its first turn request (spec 2026-12-11 section 8). `ended`: the last step is over.
 * One conversation, one voice: `voiceId` is the live voice that spoke its first line, and every later line uses it;
 * `voice: "SCRIPT"` once that voice failed, after which every line is the script's own clip (never the two alternating).
 */
export type DialogLiveState = { on: boolean; at: string; ended?: boolean; voiceId?: string; voice?: "SCRIPT" };

/** Server only. Guidance for the grader of a writing or speaking task. */
export type ItemRubric = {
  /** What a complete answer has to do, in the teacher's words. */
  contentPoints: string[];
  /** Expected register, e.g. "informell (du)" or "formell (Sie)". */
  register?: string;
  /**
   * The one part of the rubric the student sees: short German phrases naming
   * what the answer should cover ("Begrüßung", "einen Grund nennen"). Written
   * apart from `contentPoints`, which can hold answers and grader notes, so it
   * never carries an answer, a sample sentence or a level.
   */
  studentPoints?: string[];
};

/** What the student submitted. Only the keys for the item type are set. */
export type ItemAnswer = {
  choiceIds?: string[];
  gaps?: Record<string, string>;
  matches?: Record<string, string>;
  tfng?: Record<string, TfngValue>;
  text?: string;
  mediaAssetId?: string;
  /** Set when a speaking task was answered in writing because recording failed. */
  usedTextAlternative?: boolean;
  /** A dialogue's turns, by turn index (written by the server only, under a row lock). */
  turns?: DialogTurnAnswer[];
  /** A dialogue's mode (live partner or script), written by the server only with its first turn. */
  dialogLive?: DialogLiveState;
};

/** The full item as the server knows it. Frozen into `item_responses.item_snapshot`. */
export type ItemSnapshot = {
  id: string;
  section: Section;
  level: Cefr;
  difficulty: number;
  type: ItemType;
  skillTag: string;
  stimulusId: string | null;
  orderInStimulus: number;
  prompt: string;
  content: ItemContent;
  key: ItemKey;
  rubric: ItemRubric | null;
  points: number;
  stimulus: StimulusSnapshot | null;
  /** A Teil exam's item: its set, part and format (plan P1.4). Absent on every other snapshot. */
  teil?: TeilItemTag;
};

export type StimulusSnapshot = {
  id: string;
  section: "READING" | "LISTENING";
  level: Cefr;
  title: string;
  /** Reading: the passage. Listening: the transcript, which never leaves the server. */
  body: string;
  audioKey: string | null;
  audioDurationMs: number | null;
  /**
   * Plays allowed for this clip, lowering the exam setting (see playsAllowed).
   * Absent or null, as in snapshots taken before the field existed, means the exam setting.
   */
  maxPlays?: number | null;
  /** Pictures of the text (signs, notices, charts), in reading order. Absent when it has none or the snapshot predates them. */
  images?: StimulusImageRef[];
};

/**
 * A picture of a text. `card`: the heading line of the card of the body it is drawn in (after the card's lines, e.g.
 * "Text 3" or "### Umfrage 2024"); without it, or when no card has that heading, the picture sits above the text.
 */
export type StimulusImageRef = ImageRef & { card?: string };

/**
 * Per served item, fixed when it is first shown so a reload changes nothing.
 * Listening play counts live per stimulus on the section run, since the items
 * of one clip share its audio.
 */
export type Presentation = {
  /** Option / statement / right-column order after shuffling. */
  order?: string[];
  /**
   * Opaque ids the student sees instead of the bank's own option ids, so an
   * id like "a" cannot hint at the option's original position.
   */
  alias?: Record<string, string>;
  /**
   * Drop-down gaps: per gap id, the order of its choices as indexes into the
   * snapshot's `choices`. The answer is the choice text, so it needs no alias.
   */
  choiceOrder?: Record<string, number[]>;
  /** C-test and word bank: seeds the pool (see ctest-pool.ts), so a reload shows the same pool. */
  poolSeed?: number;
};

/**
 * Skill tag of a C-test item. C-tests never enter automatic item selection;
 * a GRAMMAR section serves them only when its `cTest` flag (one, as the first
 * item) or its `cTestLevels` (one per level) is set (see blueprint.ts).
 */
export const C_TEST_SKILL_TAG = "grammar.ctest";
/** Skill tag of a multiple-choice cloze text: every gap has exactly four choices (spec 2026-10-18). */
export const CLOZE_SKILL_TAG = "grammar.cloze";
/** Skill tag of a word-bank text: whole words from a shared pool, the key's distractors included (spec 2026-10-18). */
export const WORD_BANK_SKILL_TAG = "grammar.wordbank";
/** Skill tag of an open cloze text: one typed word per gap, every accepted spelling in the key (ÖSD ZB2/ZC1 style). */
export const OPEN_CLOZE_SKILL_TAG = "grammar.open";
/**
 * Skill tag of a form (Teil format FORM, A1 Schreiben 1): a GAP_FILL item whose gaps are typed form fields, each
 * labelled in the prompt ("Vorname: {{f1}}"). Not a text-gap kind: it never enters a GRAMMAR text plan.
 */
export const FORM_SKILL_TAG = "writing.form";

/**
 * C-test-specific behaviour only: the stem drawn with its gap, the word-part
 * pool, the teacher accepting a typed gap. Engine code shared by every text
 * kind uses `isTextGap`.
 */
export const isCTest = (item: { skillTag: string }): boolean => item.skillTag === C_TEST_SKILL_TAG;

/**
 * The kinds of text-gap item. All are GAP_FILL items told apart by skill tag.
 * None enters automatic item selection; a GRAMMAR section serves them only
 * through its text plan (blueprint.ts `textPlanOf`).
 */
export const TEXT_GAP_KINDS = ["CTEST", "CLOZE", "WORDBANK", "OPEN"] as const;
export type TextGapKind = (typeof TEXT_GAP_KINDS)[number];

export const TEXT_GAP_SKILL_TAGS: Record<TextGapKind, string> = {
  CTEST: C_TEST_SKILL_TAG,
  CLOZE: CLOZE_SKILL_TAG,
  WORDBANK: WORD_BANK_SKILL_TAG,
  OPEN: OPEN_CLOZE_SKILL_TAG,
};

export function textGapKindOf(item: { skillTag: string }): TextGapKind | null {
  switch (item.skillTag) {
    case C_TEST_SKILL_TAG:
      return "CTEST";
    case CLOZE_SKILL_TAG:
      return "CLOZE";
    case WORD_BANK_SKILL_TAG:
      return "WORDBANK";
    case OPEN_CLOZE_SKILL_TAG:
      return "OPEN";
    default:
      return null;
  }
}

export const isTextGap = (item: { skillTag: string }): boolean => textGapKindOf(item) !== null;

/**
 * The words of a word bank's pool, unshuffled: the first accepted answer of
 * every gap in gap order, then the key's distractors. Empty entries are left
 * out. Two gaps with the same answer put that word in twice (two identical
 * chips), so each pool word fills at most one gap and both gaps can still be
 * filled. Validation allows this only for an exactly equal spelling; answers
 * that differ only in case or spelling, and distractors equal to an answer or
 * to each other, are refused, since a word shown in two forms gives itself away.
 */
export function wordBankWords(gapIds: string[], answers: Record<string, string[]>, distractors: string[] = []): string[] {
  return [...gapIds.map((g) => answers[g]?.[0] ?? ""), ...distractors].filter((w) => w.trim());
}
