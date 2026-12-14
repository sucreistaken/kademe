/*
 * "Redemittel" (user 2026-12-15): fixed German phrase lists that help a candidate build sentences in a B1 or B2
 * dialogue part. Deterministic data, written by hand: never generated per set and never produced by a model. A list is
 * keyed by level and part id like TEIL_DIALOG_SHAPES; A1, A2 and C1 have none. The ellipsis marks where the candidate
 * fills in.
 */

export type RedemittelGroup = { label: string; phrases: readonly string[] };

const list = (...groups: RedemittelGroup[]): readonly RedemittelGroup[] => Object.freeze(groups);

/** B1 part 3: plan something together with the partner. */
const B1_PLANNING = list(
  { label: "Vorschlagen", phrases: ["Ich schlage vor, dass wir …", "Wie wäre es mit …?", "Wollen wir … ?"] },
  { label: "Zustimmen", phrases: ["Das finde ich eine gute Idee.", "Ja, das passt mir gut."] },
  { label: "Ablehnen", phrases: ["Das passt mir nicht, weil …", "Tut mir leid, aber … Wie wäre es stattdessen mit …?"] },
  { label: "Einigen", phrases: ["Gut, dann machen wir das so.", "Sollen wir uns auf … einigen?"] },
);

/** B1 part 4: questions about the candidate's own presentation (part 2). */
const B1_FOLLOW_UP = list(
  { label: "Zeit gewinnen", phrases: ["Das ist eine gute Frage. Ich überlege kurz.", "Moment, ich muss kurz nachdenken."] },
  { label: "Antworten", phrases: ["Ich habe das Thema gewählt, weil …", "Meiner Meinung nach …", "Ein Beispiel dafür ist …"] },
  { label: "Nachfragen", phrases: ["Können Sie die Frage bitte wiederholen?", "Meinen Sie …?"] },
);

/** B2 part 1: a conversation with an adviser about the candidate's situation. */
const B2_CONVERSATION = list(
  { label: "Situation schildern", phrases: ["Ich interessiere mich für …, weil …", "Mein Problem ist, dass …"] },
  { label: "Nachfragen", phrases: ["Könnten Sie mir erklären, wie …?", "Was würden Sie mir empfehlen?", "Gibt es eine Möglichkeit, … zu …?"] },
  { label: "Abwägen", phrases: ["Einerseits …, andererseits …", "Ich bin mir noch nicht sicher, ob …", "Das klingt gut, aber …"] },
);

/** B2 part 3: discuss a topic with the partner and agree on a recommendation. */
const B2_DISCUSSION = list(
  { label: "Meinung äußern", phrases: ["Ich bin der Meinung, dass …", "Meiner Ansicht nach …"] },
  { label: "Begründen", phrases: ["Das liegt daran, dass …", "Ein wichtiger Grund ist …"] },
  { label: "Widersprechen", phrases: ["Da muss ich widersprechen: …", "Das sehe ich anders, denn …", "Da haben Sie recht, aber …"] },
  { label: "Einigen", phrases: ["Können wir uns darauf einigen, dass …?", "Als Kompromiss schlage ich vor, …"] },
);

/** B2 part 4: questions about the candidate's own talk (part 2). */
const B2_FOLLOW_UP = list(
  { label: "Zeit gewinnen", phrases: ["Das ist eine interessante Frage, da muss ich kurz überlegen.", "Gut, dass Sie das ansprechen."] },
  { label: "Präzisieren", phrases: ["Genauer gesagt …", "Damit meine ich, dass …", "Anders ausgedrückt: …"] },
  { label: "Beispiel geben", phrases: ["Ein Beispiel dafür ist …", "Das zeigt sich zum Beispiel bei …"] },
);

/** Keyed "<level>:<part>" like TEIL_DIALOG_SHAPES. */
export const TEIL_REDEMITTEL: Readonly<Record<string, readonly RedemittelGroup[]>> = Object.freeze({
  "B1:S3": B1_PLANNING,
  "B1:S4": B1_FOLLOW_UP,
  "B2:S1": B2_CONVERSATION,
  "B2:S3": B2_DISCUSSION,
  "B2:S4": B2_FOLLOW_UP,
});

/** The phrase groups of a dialogue part, or null when the part has none (A1, A2, C1, any other part). */
export function redemittelFor(level: string | undefined, part: string | undefined): readonly RedemittelGroup[] | null {
  if (!level || !part) return null;
  return TEIL_REDEMITTEL[`${level}:${part}`] ?? null;
}
