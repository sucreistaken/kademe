import type { Section } from "../types";

/** The Teil system covers A1 to C1; C2 has no parts. */
export const TEIL_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type TeilLevel = (typeof TEIL_LEVELS)[number];

/** L reading, H listening, SB grammar (Sprachbausteine), W writing, S speaking. */
export const TEIL_SKILLS = ["L", "H", "SB", "W", "S"] as const;
export type TeilSkill = (typeof TEIL_SKILLS)[number];

export const TEIL_FORMATS = [
  "MC3",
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
