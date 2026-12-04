import type { TeilFormat } from "./types";

/*
 * Invented one-item examples for docs/TEIL-SETS.md, one per built Teil format. The test set-file.examples.test.ts
 * runs every one through validateItem and teilFormatOf and checks that the doc shows exactly this JSON; nothing
 * else imports this file. The text is made up for this purpose.
 */

export type ExampleItem = {
  type: string;
  skillTag: string;
  prompt: string;
  content: unknown;
  key: unknown;
  rubric?: unknown;
};

export const BUILT_FORMATS = ["MC3", "MATCH", "TF", "TFN", "SHORT", "SENTENCE_GAP", "CLOZE_MC3", "CLOZE_MC4", "WORDBANK", "TEXT", "AUDIO"] as const satisfies readonly TeilFormat[];
export type BuiltFormat = (typeof BUILT_FORMATS)[number];

export const FORMAT_EXAMPLES: Record<BuiltFormat, ExampleItem> = {
  MC3: {
    type: "SINGLE_CHOICE",
    skillTag: "reading.detail",
    prompt: "Wann öffnet die Bibliothek am Samstag?",
    content: {
      kind: "CHOICE",
      options: [
        { id: "a", text: "Um 8 Uhr." },
        { id: "b", text: "Um 10 Uhr." },
        { id: "c", text: "Um 12 Uhr." },
      ],
    },
    key: { kind: "CHOICE", correct: ["b"] },
  },
  MATCH: {
    type: "MATCHING",
    skillTag: "reading.detail",
    prompt: "Welche Anzeige passt zu welcher Person? Eine Anzeige bleibt übrig.",
    content: {
      kind: "MATCHING",
      left: [
        { id: "l1", text: "Anna sucht ein Fahrrad." },
        { id: "l2", text: "Ben braucht Hilfe beim Umzug." },
        { id: "l3", text: "Clara möchte Gitarre lernen." },
      ],
      right: [
        { id: "r1", text: "A: Verkaufe gebrauchtes Rad, 80 Euro." },
        { id: "r2", text: "B: Wir tragen Kisten und Möbel." },
        { id: "r3", text: "C: Musikschule, Kurse für Anfänger." },
        { id: "r4", text: "D: Suche Mitbewohner für Altbauwohnung." },
      ],
    },
    key: { kind: "MATCHING", pairs: { l1: "r1", l2: "r2", l3: "r3" } },
  },
  TF: {
    type: "TRUE_FALSE_NG",
    skillTag: "reading.detail",
    prompt: "Richtig oder falsch?",
    content: {
      kind: "TFNG",
      twoWay: true,
      statements: [
        { id: "s1", text: "Das Fest findet im Park statt." },
        { id: "s2", text: "Der Eintritt kostet zehn Euro." },
      ],
    },
    key: { kind: "TFNG", answers: { s1: "R", s2: "F" } },
  },
  TFN: {
    type: "TRUE_FALSE_NG",
    skillTag: "reading.detail",
    prompt: "Richtig, falsch oder nicht im Text?",
    content: {
      kind: "TFNG",
      statements: [
        { id: "s1", text: "Der Markt ist jeden Tag geöffnet." },
        { id: "s2", text: "Es gibt keine Parkplätze." },
        { id: "s3", text: "Der Markt ist sehr alt." },
      ],
    },
    key: { kind: "TFNG", answers: { s1: "R", s2: "F", s3: "NG" } },
  },
  SHORT: {
    type: "SHORT_TEXT",
    skillTag: "listening.detail",
    prompt: "Wie heißt die Straße, in der das Café liegt?",
    content: { kind: "SHORT_TEXT", maxChars: 60 },
    key: { kind: "SHORT_TEXT", accepted: ["Bahnhofstraße", "Bahnhofstrasse"] },
  },
  SENTENCE_GAP: {
    type: "MATCHING",
    skillTag: "reading.structure",
    prompt: "Welcher Satz passt in welche Lücke? Ein Satz bleibt übrig.",
    content: {
      kind: "MATCHING",
      left: [
        { id: "l1", text: "Lücke 1" },
        { id: "l2", text: "Lücke 2" },
      ],
      right: [
        { id: "r1", text: "Deshalb fahren viele mit dem Rad." },
        { id: "r2", text: "Am Wochenende ist es dort ruhiger." },
        { id: "r3", text: "Das Wetter war im Juli sehr schön." },
      ],
    },
    key: { kind: "MATCHING", pairs: { l1: "r1", l2: "r2" } },
  },
  CLOZE_MC3: {
    type: "GAP_FILL",
    skillTag: "grammar.cloze",
    prompt:
      "Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.\n\nLiebe Mia, ich {{g1}} gestern im Kino. Der Film war {{g2}} lustig.",
    content: {
      kind: "GAP",
      gaps: [
        { id: "g1", choices: ["war", "bin", "habe"] },
        { id: "g2", choices: ["sehr", "viel", "gern"] },
      ],
    },
    key: { kind: "GAP", answers: { g1: ["war"], g2: ["sehr"] } },
  },
  CLOZE_MC4: {
    type: "GAP_FILL",
    skillTag: "grammar.cloze",
    prompt:
      "Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.\n\nDie Stadt, {{g1}} ich wohne, ist klein. Man kann alles zu Fuß erreichen, {{g2}} es keine Straßenbahn gibt.",
    content: {
      kind: "GAP",
      gaps: [
        { id: "g1", choices: ["in der", "in dem", "in die", "in den"] },
        { id: "g2", choices: ["weil", "obwohl", "damit", "bevor"] },
      ],
    },
    key: { kind: "GAP", answers: { g1: ["in der"], g2: ["obwohl"] } },
  },
  WORDBANK: {
    type: "GAP_FILL",
    skillTag: "grammar.wordbank",
    prompt:
      "Lesen Sie den Text. Setzen Sie die passenden Wörter in die Lücken ein. Jedes Wort passt nur in eine Lücke, einige Wörter bleiben übrig.\n\nIm Sommer {{g1}} wir oft im See. Danach essen wir ein {{g2}} und lesen ein Buch.",
    content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
    key: { kind: "GAP", answers: { g1: ["schwimmen"], g2: ["Eis"] }, distractors: ["Tisch", "gelb", "morgen"] },
  },
  TEXT: {
    type: "WRITING_PROMPT",
    skillTag: "writing.informal",
    prompt: "Sie haben einen Freund zum Geburtstag eingeladen. Schreiben Sie ihm eine E-Mail: Wann und wo feiern Sie, was soll er mitbringen?",
    content: { kind: "WRITING", minWords: 40, maxWords: 60 },
    key: { kind: "NONE" },
    rubric: { contentPoints: ["Zeit und Ort nennen", "sagen, was mitzubringen ist"], register: "informell (du)" },
  },
  AUDIO: {
    type: "SPEAKING_PROMPT",
    skillTag: "speaking.introduction",
    prompt: "Stellen Sie sich vor: Name, Herkunft, Wohnort und Hobbys.",
    content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 },
    key: { kind: "NONE" },
    rubric: { contentPoints: ["Name und Herkunft", "Wohnort", "mindestens ein Hobby"] },
  },
};

/**
 * The `content` of a writing task whose official length is not a range, one per shape, as shown in the doc
 * ("Writing length"). The TEXT example above is the range.
 */
export const WRITING_LENGTH_EXAMPLES = {
  /** "Schreiben Sie mindestens 150 Wörter." */
  MIN: { kind: "WRITING", minWords: 150 },
  /** "Schreiben Sie circa 80 Wörter." */
  ABOUT: { kind: "WRITING", aboutWords: 80 },
  /** The task prints no length. */
  NONE: { kind: "WRITING" },
} as const;

/** A whole invented set file (B1 reading part 3, Richtig / Falsch), as shown in the doc. */
export const SET_FILE_EXAMPLE = {
  schema: 1,
  key: "official/example-publisher-b1-test-1/lesen-3-tf",
  level: "B1",
  part: "L3",
  format: "TF",
  source: "OFFICIAL",
  provider: "example-publisher",
  sourceRef: { file: "example-b1-test-1.pdf", exam: "Test 1", part: "Lesen 3", pages: "12-13" },
  licenseNote: "Invented example, not an exam.",
  title: "Lesen 3: Richtig oder falsch",
  instruction: "Lesen Sie den Text und die Aufgaben. Richtig oder falsch?",
  stimuli: [
    {
      ref: "t1",
      title: "Ein Tag auf dem Markt",
      body: "Jeden Samstag kommt Frau Weber auf den Markt am Rathaus. Sie kauft Obst und Brot.",
      topic: "Alltag",
    },
  ],
  items: [
    {
      stimulus: "t1",
      type: "TRUE_FALSE_NG",
      skillTag: "reading.detail",
      prompt: "Richtig oder falsch?",
      content: {
        kind: "TFNG",
        twoWay: true,
        statements: [
          { id: "s1", text: "Frau Weber geht am Samstag auf den Markt." },
          { id: "s2", text: "Sie kauft dort Fleisch." },
        ],
      },
      key: { kind: "TFNG", answers: { s1: "R", s2: "F" } },
    },
  ],
  answerSource: "Lösungen p. 40",
  blind: { agreed: true, solver: "second reader" },
};
