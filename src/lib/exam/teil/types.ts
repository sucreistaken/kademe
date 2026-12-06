import type { Section } from "../types";
import type { TeilSetSource } from "./sources";

/** The Teil system covers A1 to C1; C2 has no parts. */
export const TEIL_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type TeilLevel = (typeof TEIL_LEVELS)[number];

/** L reading, H listening, SB grammar (Sprachbausteine), W writing, S speaking. */
export const TEIL_SKILLS = ["L", "H", "SB", "W", "S"] as const;
export type TeilSkill = (typeof TEIL_SKILLS)[number];

export const TEIL_FORMATS = [
  "MC3",
  /** Two options (a / b), as some official A1 tasks print them. No template part uses it: such sets stay unserved. */
  "MC2",
  /**
   * Four options, as digital TestDaF (Lesen 3, Hören 6) and some DSH tasks print them. No template part uses it: such
   * sets stay unserved.
   */
  "MC4",
  "MATCH",
  "TF",
  "TFN",
  "SHORT",
  "SENTENCE_GAP",
  "CLOZE_MC3",
  "CLOZE_MC4",
  "WORDBANK",
  "FORM",
  "TEXT",
  "AUDIO",
  "DIALOG",
] as const;
export type TeilFormat = (typeof TEIL_FORMATS)[number];

export const TEIL_SCORING = [
  "OBJECTIVE_KEY",
  "FORM_KEY",
  "W_TEXT",
  "W_SOURCE_SUMMARY",
  "S_MONOLOGUE",
  "S_DIALOGUE",
  "S_SOURCE_SUMMARY",
] as const;
export type TeilScoring = (typeof TEIL_SCORING)[number];

export const TEIL_SECTION: Record<TeilSkill, Section> = {
  L: "READING",
  H: "LISTENING",
  SB: "GRAMMAR",
  W: "WRITING",
  S: "SPEAKING",
};

export type TeilRange = { min: number; max: number };

export type TeilPart = {
  level: TeilLevel;
  id: string;
  skill: TeilSkill;
  /** JSON order ("TF+MC3"). */
  components: Array<{ format: TeilFormat; units: number }>;
  units: number;
  rawMax: number;
  minutes: number;
  /** JSON points_per_objective_item. */
  pointsPerUnit: number | null;
  /** JSON play_count. */
  plays: 1 | 2 | null;
  words: (TeilRange & { per: "TEXT" | "TOTAL" | "ANSWER" }) | null;
  /** Listening only. */
  clipSeconds: TeilRange | null;
  scoring: TeilScoring;
  /** JSON criterion_max_points. */
  criteria: Record<string, number> | null;
  /** JSON diagnostic_focus, verbatim. */
  focus: string;
  /** JSON input_spec, verbatim. */
  inputSpec: string;
  sources: Array<{ sourceId: string; part: string; role: "primary" | "supplementary" }>;
};

/**
 * What a served item of a Teil exam carries of its set (`ItemSnapshot.teil`), frozen at serve time: the set, the part
 * and format it fills, the set's German title and instruction, and the item's position in the set (`items.teil_order`).
 */
export type TeilItemTag = {
  setId: string;
  setKey: string;
  source: TeilSetSource;
  /**
   * The set's level, which names the part with `part` (a placement section serves one part id at two levels). Absent on
   * snapshots served before it was written; the item's own level stands in then.
   */
  level?: TeilLevel;
  part: string;
  format: TeilFormat;
  title: string;
  instruction: string;
  order: number | null;
  /** The label a placement candidate sees instead of the part's name ("Teil 1", plan 2026-12-04 placement T4). */
  candidateLabel?: string;
};

/**
 * A set the draw may pick: APPROVED, served by its part and complete (`loadServableSets`, src/server/teil-sets.ts).
 * `lastResort`: its instruction promises more tasks per text than it holds and no partner holds the rest
 * (`promiseShortfall`, partner.ts); drawn only when no other set of its component is left. A partner (the unserved
 * half of a split official task, partner.ts) has the same shape; it is never drawn on its own.
 */
export type DrawableSet = { id: string; key: string; level: TeilLevel; part: string; format: TeilFormat; source: TeilSetSource; lastResort?: boolean };

/**
 * One item of a drawable set, for the section plan: its set and its order in the set and in its stimulus.
 * `stimulusKey`: what its text or recording is, so a partner's questions can follow the drawn set's question on the
 * same clip (`teilItemPlan`); the audio key and the text, whitespace aside. Absent for an item without a text.
 * `firstTask`: the first task number the source prints for the row's set ("Aufgaben 1, 3, 5": 1), so the half the book
 * asks first on a clip comes first. Both only on a set in a pair.
 */
export type TeilPlanRow = { id: string; setId: string; teilOrder: number | null; orderInStimulus: number; stimulusKey?: string; firstTask?: number };

/** Servable sets per level, part and format, with how many of them come from each source (the stock rule, P6). */
export type TeilStockCount = {
  level: TeilLevel;
  part: string;
  format: TeilFormat;
  sets: number;
  bySource: Partial<Record<TeilSetSource, number>>;
};
