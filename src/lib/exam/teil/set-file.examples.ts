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

export const BUILT_FORMATS = ["MC3", "MC2", "MC4", "MATCH", "TF", "TFN", "SHORT", "SENTENCE_GAP", "CLOZE_MC3", "CLOZE_MC4", "WORDBANK", "FORM", "TEXT", "AUDIO", "DIALOG"] as const satisfies readonly TeilFormat[];
export type BuiltFormat = (typeof BUILT_FORMATS)[number];

/**
 * A form (A1 Schreiben 1): typed fields, each labelled in the prompt. The doc shows it inside its whole set
 * (FORM_SET_EXAMPLE), with the info card the candidate copies from.
 */
const FORM_ITEM = {
  type: "GAP_FILL",
  skillTag: "writing.form",
  prompt:
    "Ihre Freundin Lena möchte im Sportverein schwimmen. Füllen Sie das Anmeldeformular für sie aus.\n\nVorname: {{f1}}\nFamilienname: {{f2}}\nWohnort: {{f3}}\nAlter: {{f4}}\nKurs: {{f5}}",
  content: { kind: "GAP", gaps: [{ id: "f1" }, { id: "f2" }, { id: "f3" }, { id: "f4" }, { id: "f5" }] },
  key: {
    kind: "GAP",
    answers: { f1: ["Lena"], f2: ["Hoffmann"], f3: ["Bremen"], f4: ["24", "vierundzwanzig"], f5: ["Schwimmen", "Schwimmkurs"] },
  },
} satisfies ExampleItem;

/**
 * A dialogue (A2 Sprechen 3, plan 2026-12-04 step 6): the card as the prompt, what the candidate may know in
 * `content.dialog`, the partner's script in the DIALOG key (alternatives on turns 2 and 4). The doc shows it inside its
 * whole set (DIALOG_SET_EXAMPLE).
 */
const DIALOG_ITEM = {
  type: "SPEAKING_PROMPT",
  skillTag: "speaking.dialogue",
  prompt:
    "Sie möchten mit Ihrem Freund Jonas am Wochenende einen Ausflug machen. Planen Sie zusammen: Wohin fahren Sie, wann treffen Sie sich und wie kommen Sie dorthin? Jonas arbeitet am Samstagvormittag und möchte nicht viel Geld ausgeben. Machen Sie Vorschläge, reagieren Sie auf Jonas und finden Sie zusammen eine Lösung.",
  content: {
    kind: "SPEAKING",
    thinkSeconds: 60,
    answerSeconds: 150,
    maxTakes: 1,
    dialog: {
      partner: "Jonas",
      turns: [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }],
    },
  },
  key: {
    kind: "DIALOG",
    voice: "C",
    turns: [
      { line: { say: "Hallo! Ich habe am Wochenende Zeit. Wollen wir zusammen einen Ausflug machen? Wohin möchtest du fahren?" } },
      {
        line: { say: "Das klingt gut. Aber am Samstagvormittag muss ich arbeiten. Wann wollen wir uns treffen?" },
        alt: {
          line: { say: "Okay, dann mache ich einen Vorschlag. Wir fahren an den See. Am Samstagvormittag muss ich aber arbeiten. Wann wollen wir uns treffen?" },
          when: { any: ["weiß nicht", "keine ahnung", "keine idee", "egal", "entscheide du", "du entscheidest"] },
        },
      },
      { line: { say: "Gut, das passt mir. Wie fahren wir dorthin? Ich habe kein Auto, und ein Taxi ist mir zu teuer." } },
      {
        line: { say: "Ja, das ist eine gute Idee. Was nehmen wir zum Essen und Trinken mit?" },
        alt: {
          line: { say: "Oh, du hast ein Auto? Super, dann fahren wir zusammen. Was nehmen wir zum Essen und Trinken mit?" },
          when: { any: ["auto", "mein wagen", "meinem wagen"], none: ["kein auto", "ohne auto", "nicht mit dem auto"] },
        },
      },
      { line: { say: "Prima, dann ist alles klar. Und was machen wir, wenn es am Wochenende regnet?" } },
    ],
  },
  rubric: {
    contentPoints: [
      "Schritt 1: ein Ziel für den Ausflug vorschlagen",
      "Schritt 2: einen Tag oder eine Uhrzeit nennen, die für Jonas passt",
      "Schritt 3: ein günstiges Verkehrsmittel vorschlagen",
      "Schritt 4: sagen, was man zum Essen und Trinken mitnimmt",
      "Schritt 5: einen Plan für schlechtes Wetter vorschlagen",
    ],
    register: "informell (du)",
    studentPoints: ["ein Ziel vorschlagen", "einen Termin finden", "über die Fahrt sprechen", "auf Jonas reagieren"],
  },
} satisfies ExampleItem;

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
  MC2: {
    type: "SINGLE_CHOICE",
    skillTag: "listening.detail",
    prompt: "Wann beginnt der Kurs?",
    content: {
      kind: "CHOICE",
      options: [
        { id: "a", text: "Am Montag." },
        { id: "b", text: "Am Dienstag." },
      ],
    },
    key: { kind: "CHOICE", correct: ["a"] },
  },
  MC4: {
    type: "SINGLE_CHOICE",
    skillTag: "reading.detail",
    prompt: "Warum bleibt das Hallenbad im Juli geschlossen?",
    content: {
      kind: "CHOICE",
      options: [
        { id: "a", text: "Das Dach wird repariert." },
        { id: "b", text: "Es kommen zu wenige Gäste." },
        { id: "c", text: "Es fehlt an Personal." },
        { id: "d", text: "Eine neue Heizung wird eingebaut." },
      ],
    },
    key: { kind: "CHOICE", correct: ["c"] },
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
  FORM: FORM_ITEM,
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
  DIALOG: DIALOG_ITEM,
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

/** Formats the doc shows as a whole set file (the item needs its stimulus or its sub-questions to make sense). */
export const SHOWN_AS_SET: readonly BuiltFormat[] = ["FORM", "DIALOG"];

/**
 * A whole invented FORM set (A1 Schreiben 1): an info card and a form with five typed fields, two points each by the
 * template. Shown in the doc; the lead imports it into a review database as a fixture (`--allow-unverified`).
 */
export const FORM_SET_EXAMPLE = {
  schema: 1,
  key: "publisher/example-publisher-a1-test-1/schreiben-1-form",
  level: "A1",
  part: "W1",
  format: "FORM",
  source: "PUBLISHER",
  provider: "example-publisher",
  sourceRef: { file: "example-a1-test-1.pdf", exam: "Test 1", part: "Schreiben 1" },
  licenseNote: "Invented example, not an exam.",
  title: "Schreiben 1: Formular",
  instruction: "Lesen Sie die Informationen. Füllen Sie das Formular aus.",
  stimuli: [
    {
      ref: "info",
      title: "Lena",
      body: "Lena Hoffmann ist 24 Jahre alt und wohnt in Bremen. Sie arbeitet in einem Café. Sie möchte einen Schwimmkurs machen, am liebsten am Abend.",
    },
  ],
  items: [{ stimulus: "info", ...FORM_ITEM }],
  answerSource: "Lösungen p. 20",
  blind: { agreed: true, solver: "second reader" },
};

/**
 * A whole invented A1 Sprechen 1 set: one monologue task with three sub-questions of 25 seconds each (`steps`, one
 * recording of 75 seconds). Shown in the doc; a review-database fixture like FORM_SET_EXAMPLE.
 */
export const SPEAKING_STEPS_SET_EXAMPLE = {
  schema: 1,
  key: "publisher/example-publisher-a1-test-1/sprechen-1-steps",
  level: "A1",
  part: "S1",
  format: "AUDIO",
  source: "PUBLISHER",
  provider: "example-publisher",
  sourceRef: { file: "example-a1-test-1.pdf", exam: "Test 1", part: "Sprechen 1" },
  licenseNote: "Invented example, not an exam.",
  title: "Sprechen 1: Sich vorstellen",
  instruction: "Stellen Sie sich vor. Beantworten Sie die Fragen nacheinander.",
  stimuli: [],
  items: [
    {
      stimulus: null,
      type: "SPEAKING_PROMPT",
      skillTag: "speaking.introduction",
      prompt: "Stellen Sie sich vor. Beantworten Sie die drei Fragen.",
      content: {
        kind: "SPEAKING",
        thinkSeconds: 30,
        answerSeconds: 75,
        maxTakes: 1,
        steps: [
          { text: "Wie heißen Sie und woher kommen Sie?", answerSeconds: 25 },
          { text: "Wo wohnen Sie und mit wem?", answerSeconds: 25 },
          { text: "Was machen Sie gern in Ihrer Freizeit?", answerSeconds: 25 },
        ],
      },
      key: { kind: "NONE" },
      rubric: { contentPoints: ["Name und Herkunft", "Wohnort und mit wem", "mindestens ein Hobby"] },
    },
  ],
  answerSource: "No key: rated by the rubric.",
  blind: { agreed: true, solver: "second reader" },
};

/**
 * A whole invented DIALOG set (A2 Sprechen 3, plan 2026-12-04 step 6): one dialogue with partner Jonas, voice C, five
 * turns of 30 seconds, 60 seconds of preparation, alternatives on turns 2 and 4. Written by the school (`source: "AI"`),
 * so no `card`. Shown in the doc; the lead imports it into a review database as a fixture and voices it with
 * `pnpm bank:tts`.
 */
export const DIALOG_SET_EXAMPLE = {
  schema: 1,
  key: "ai/example/a2-s3-dialog-ausflug",
  level: "A2",
  part: "S3",
  format: "DIALOG",
  source: "AI",
  provider: null,
  sourceRef: { file: "docs/TEIL-SETS.md", exam: "Campus German", part: "Sprechen 3" },
  licenseNote: "Invented example, not an exam.",
  title: "Sprechen 3: Einen Ausflug planen",
  instruction: "Planen Sie mit Jonas einen Ausflug. Machen Sie Vorschläge und finden Sie zusammen eine Lösung.",
  stimuli: [],
  items: [{ stimulus: null, ...DIALOG_ITEM }],
  answerSource: "No key: rated by the rubric.",
  blind: { agreed: true, solver: "second reader" },
};
