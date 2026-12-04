import { describe, expect, it } from "vitest";
import { checkTeilSet, labelledTexts, wordCount, type CheckableSet, type TeilIssueCode } from "./check";
import { TEIL_FORMATS_NOT_BUILT, teilFormatOf, teilUnits } from "./format";
import { parseTeilSetFile, toCheckable } from "./set-file";
import { DIALOG_SET_EXAMPLE, FORM_SET_EXAMPLE } from "./set-file.examples";
import { FORM_SKILL_TAG, type ItemContent, type ItemKey, type ItemType } from "../types";

type CheckItem = CheckableSet["items"][number];

const words = (n: number, w = "Wort") => Array.from({ length: n }, () => w).join(" ");
const text = (ref: string, n: number): CheckableSet["stimuli"][number] => ({
  ref,
  body: words(n),
  maxPlays: null,
  hasRecording: false,
  hasScript: false,
  seconds: null,
});

function tfItem(statementCount: number, twoWay = true): CheckItem {
  const statements = Array.from({ length: statementCount }, (_, i) => ({ id: `s${i}`, text: `Aussage ${i}` }));
  return {
    type: "TRUE_FALSE_NG",
    skillTag: "reading.detail",
    content: { kind: "TFNG", statements, twoWay },
    key: { kind: "TFNG", answers: Object.fromEntries(statements.map((s) => [s.id, "R" as const])) },
    stimulus: "t1",
  };
}

function choice(options: number, pick?: number): { content: ItemContent; key: ItemKey } {
  return {
    content: {
      kind: "CHOICE",
      options: Array.from({ length: options }, (_, i) => ({ id: `o${i}`, text: `Option ${i}` })),
      ...(pick ? { pick } : {}),
    },
    key: { kind: "CHOICE", correct: ["o0"] },
  };
}

function mcItem(stimulus: string | null, options = 3): CheckItem {
  return { type: "SINGLE_CHOICE", skillTag: "listening.detail", ...choice(options), stimulus };
}

/** A passing AI set: B1 L3, 6 two-way statements over two texts of 520 words in total. */
function b1l3Tf(): CheckableSet {
  return {
    level: "B1",
    part: "L3",
    format: "TF",
    source: "AI",
    stimuli: [text("t1", 260), text("t2", 260)],
    items: [tfItem(6)],
  };
}

/** A passing AI set: A1 H1, six clips of 15 s played twice, one MC3 item each. */
function a1h1(): CheckableSet {
  const stimuli = Array.from({ length: 6 }, (_, i) => ({
    ref: `c${i}`,
    body: "Hallo, wie geht es dir?",
    maxPlays: 2,
    hasRecording: true,
    hasScript: true,
    seconds: 15,
  }));
  return {
    level: "A1",
    part: "H1",
    format: "MC3",
    source: "AI",
    stimuli,
    items: stimuli.map((s) => mcItem(s.ref)),
  };
}

const codes = (set: CheckableSet): TeilIssueCode[] => checkTeilSet(set).map((i) => i.code);

describe("checkTeilSet", () => {
  it("passes a set that fits its part", () => {
    expect(checkTeilSet(b1l3Tf())).toEqual([]);
    expect(checkTeilSet(a1h1())).toEqual([]);
  });

  it("flags a wrong unit count for an AI set", () => {
    const set = b1l3Tf();
    set.items = [tfItem(5)];
    expect(codes(set)).toEqual(["UNITS"]);
  });

  it("flags text length outside the range for an AI set", () => {
    const set = b1l3Tf();
    set.stimuli = [text("t1", 150), text("t2", 150)];
    expect(codes(set)).toEqual(["WORDS"]);
  });

  it("keeps the counts and lengths of an official set", () => {
    const set = b1l3Tf();
    set.source = "OFFICIAL";
    set.items = [tfItem(5)];
    set.stimuli = [text("t1", 150), text("t2", 150)];
    expect(checkTeilSet(set)).toEqual([]);
  });

  it("flags a three-way item in a two-way set", () => {
    const set = b1l3Tf();
    set.items = [tfItem(3), tfItem(3, false)];
    expect(codes(set)).toEqual(["ITEM_FORMAT"]);
  });

  it("flags a format the part does not have", () => {
    const set = b1l3Tf();
    set.format = "MATCH";
    expect(codes(set)).toEqual(["FORMAT_NOT_IN_PART"]);
  });

  it("still checks an official or publisher set of a format the part does not have (it may go in unserved)", () => {
    // An official listening set of true/false clips at a part served as MC3 elsewhere.
    for (const source of ["OFFICIAL", "PUBLISHER"] as const) {
      const set = a1h1();
      set.source = source;
      set.format = "TF";
      set.items = set.stimuli.map((s) => ({ ...tfItem(1), stimulus: s.ref }));
      expect(codes(set), source).toEqual(["FORMAT_NOT_IN_PART"]);
      set.items[0] = mcItem("c0");
      set.stimuli[1] = { ...set.stimuli[1], hasRecording: false, hasScript: false };
      expect(codes(set), source).toEqual(["FORMAT_NOT_IN_PART", "ITEM_FORMAT", "NO_AUDIO_SOURCE"]);
    }
    // An AI or school set stops at the format: the template binds it in every field.
    const ai = a1h1();
    ai.format = "TF";
    expect(codes(ai)).toEqual(["FORMAT_NOT_IN_PART"]);
  });

  it("flags an unknown part and level C2", () => {
    const set = b1l3Tf();
    set.level = "C2";
    expect(codes(set)).toEqual(["UNKNOWN_PART"]);
    set.level = "B1";
    set.part = "L9";
    expect(codes(set)).toEqual(["UNKNOWN_PART"]);
  });

  it("builds every format since step 6: a DIALOG set is checked, not refused", () => {
    expect(TEIL_FORMATS_NOT_BUILT).toEqual([]);
    const set: CheckableSet = { level: "A1", part: "S3", format: "DIALOG", source: "PUBLISHER", stimuli: [], items: [] };
    expect(codes(set)).toEqual(["EMPTY", "DIALOG_CARD", "DIALOG_ITEMS"]);
  });

  it("takes an official two-option (MC2) set only unserved: its format is no part's", () => {
    const options = [
      { id: "a", text: "Am Montag." },
      { id: "b", text: "Am Dienstag." },
    ];
    const item: CheckItem = { type: "SINGLE_CHOICE", skillTag: "listening.detail", content: { kind: "CHOICE", options }, key: { kind: "CHOICE", correct: ["a"] }, stimulus: null };
    expect(teilFormatOf(item)).toBe("MC2");
    expect(teilFormatOf({ ...item, content: { kind: "CHOICE", options: [...options, { id: "c", text: "Am Mittwoch." }] } })).toBe("MC3");
    expect(teilFormatOf({ ...item, content: { kind: "CHOICE", options: [options[0]] } })).toBeNull();
    const set: CheckableSet = { level: "A1", part: "H1", format: "MC2", source: "OFFICIAL", stimuli: [], items: [item] };
    expect(codes(set)).toEqual(["FORMAT_NOT_IN_PART"]);
    expect(codes({ ...set, source: "SCHOOL" })).toEqual(["FORMAT_NOT_IN_PART"]);
  });

  it("takes an official four-option (MC4) set only unserved; an AI or school one stops at the format", () => {
    const item: CheckItem = { type: "SINGLE_CHOICE", skillTag: "reading.detail", ...choice(4), stimulus: null };
    expect(teilFormatOf(item)).toBe("MC4");
    // No part of the template has an MC4 component.
    const set: CheckableSet = { level: "B2", part: "L3", format: "MC4", source: "OFFICIAL", stimuli: [], items: [item, item] };
    expect(checkTeilSet(set)).toEqual([{ code: "FORMAT_NOT_IN_PART", message: "Format MC4 is not a component of B2 L3" }]);
    expect(codes({ ...set, source: "PUBLISHER" })).toEqual(["FORMAT_NOT_IN_PART"]);
    for (const source of ["AI", "SCHOOL"] as const) expect(codes({ ...set, source }), source).toEqual(["FORMAT_NOT_IN_PART"]);
    // Its items must all have four options: a three-option item is another format.
    const mixed = { ...set, items: [item, { ...item, ...choice(3) }] };
    expect(checkTeilSet(mixed).map((i) => i.message)).toContain("Item 2 is MC3, the set is MC4");
  });

  it("says plainly that a choice of five or more options is not built", () => {
    for (const n of [5, 6]) {
      const item: CheckItem = { type: "SINGLE_CHOICE", skillTag: "reading.detail", ...choice(n), stimulus: null };
      const set: CheckableSet = { level: "B2", part: "L3", format: "MC4", source: "OFFICIAL", stimuli: [], items: [item] };
      const issues = checkTeilSet(set).filter((i) => i.code === "ITEM_FORMAT");
      expect(issues.map((i) => i.message)).toEqual([`Item 1 has ${n} options: a choice of five or more options is not built (only MC2, MC3 and MC4 are).`]);
    }
  });

  it("accepts the invented FORM set at A1 W1", () => {
    const r = parseTeilSetFile(FORM_SET_EXAMPLE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(codes(toCheckable(r.file, {}))).toEqual([]);
  });

  it("reads a form as FORM only while every field is typed", () => {
    const form = { type: "GAP_FILL" as const, skillTag: FORM_SKILL_TAG, content: { kind: "GAP" as const, gaps: [{ id: "f1" }, { id: "f2" }, { id: "f3" }] } };
    expect(teilFormatOf(form)).toBe("FORM");
    expect(teilFormatOf({ ...form, content: { kind: "GAP", gaps: [{ id: "f1" }, { id: "f2", choices: ["a", "b", "c"] }, { id: "f3" }] } })).toBeNull();
    expect(teilUnits({ ...form, key: { kind: "GAP", answers: { f1: ["x"], f2: ["y"], f3: ["z"] } } })).toBe(3);
  });

  it("flags an empty set", () => {
    const set = b1l3Tf();
    set.items = [];
    expect(codes(set)).toContain("EMPTY");
  });

  it("refuses a clip with neither recording nor transcript, even for an official set", () => {
    const set = a1h1();
    set.source = "OFFICIAL";
    set.stimuli[0] = { ...set.stimuli[0], hasRecording: false, hasScript: false };
    expect(codes(set)).toEqual(["NO_AUDIO_SOURCE"]);
  });

  it("accepts a clip with only a transcript", () => {
    const set = a1h1();
    set.stimuli[0] = { ...set.stimuli[0], hasRecording: false, hasScript: true };
    expect(checkTeilSet(set)).toEqual([]);
  });

  it("flags the wrong play count for an AI set", () => {
    const set = a1h1();
    set.stimuli[0] = { ...set.stimuli[0], maxPlays: 1 };
    expect(codes(set)).toEqual(["PLAYS"]);
  });

  it("flags a clip length outside the range and ignores an unknown one", () => {
    const set = a1h1();
    set.stimuli[0] = { ...set.stimuli[0], seconds: 40 };
    set.stimuli[1] = { ...set.stimuli[1], seconds: null };
    expect(codes(set)).toEqual(["CLIP_SECONDS"]);
  });

  it("flags an item whose stimulus is not in the set", () => {
    const set = b1l3Tf();
    set.items = [{ ...tfItem(6), stimulus: "x" }];
    expect(codes(set)).toEqual(["UNKNOWN_STIMULUS"]);
  });

  it("checks the answer length of a writing set", () => {
    const item = (minWords: number, maxWords: number): CheckItem => ({
      type: "WRITING_PROMPT",
      skillTag: "writing.task",
      content: { kind: "WRITING", minWords, maxWords },
      key: { kind: "NONE" },
      stimulus: null,
    });
    const set: CheckableSet = { level: "B1", part: "W1", format: "TEXT", source: "AI", stimuli: [], items: [item(70, 100)] };
    expect(checkTeilSet(set)).toEqual([]);
    set.items = [item(50, 100)];
    expect(codes(set)).toEqual(["WORDS"]);
  });

  it("binds an AI or school writing set to the part's range, and keeps an official set's printed length", () => {
    const item = (length: Record<string, number>): CheckItem => ({
      type: "WRITING_PROMPT",
      skillTag: "writing.task",
      content: { kind: "WRITING", ...length },
      key: { kind: "NONE" },
      stimulus: null,
    });
    for (const length of [{ minWords: 150 }, { aboutWords: 80 }, {}] as Array<Record<string, number>>) {
      const ai: CheckableSet = { level: "B1", part: "W1", format: "TEXT", source: "AI", stimuli: [], items: [item(length)] };
      expect(checkTeilSet(ai).map((i) => i.message)[0]).toMatch(/^Item 1 asks for (at least 150 words|about 80 words|no word count), the range is 70-100$/);
      ai.source = "SCHOOL";
      expect(codes(ai)).toEqual(["WORDS"]);
      for (const source of ["OFFICIAL", "PUBLISHER"] as const) expect(checkTeilSet({ ...ai, source })).toEqual([]);
    }
  });
});

describe("per-text word ranges on a stimulus that holds several texts", () => {
  /** A1 L2: five situations to labelled adverts of 10-30 words each, all in one stimulus. */
  function a1l2(adWords: number[]): CheckableSet {
    const body = ["Anzeigen aus der Zeitung", "", ...adWords.flatMap((n, i) => [`Anzeige ${"ABCDEF"[i]}`, words(n), ""])].join("\n");
    return {
      level: "A1",
      part: "L2",
      format: "MATCH",
      source: "SCHOOL",
      stimuli: [{ ref: "ads", body, maxPlays: null, hasRecording: false, hasScript: false, seconds: null }],
      items: [
        {
          type: "MATCHING",
          skillTag: "reading.detail",
          content: {
            kind: "MATCHING",
            left: Array.from({ length: 5 }, (_, i) => ({ id: `l${i}`, text: `Situation ${i}` })),
            right: Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, text: `Anzeige ${"ABCDEF"[i]}` })),
          },
          key: { kind: "MATCHING", pairs: Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`l${i}`, `r${i}`])) },
          stimulus: "ads",
        },
      ],
    };
  }

  it("measures each labelled text, not the whole stimulus", () => {
    expect(checkTeilSet(a1l2([12, 15, 20, 18, 25, 14]))).toEqual([]);
  });

  it("names the labelled text that is outside the range", () => {
    const issues = checkTeilSet(a1l2([12, 15, 40, 18, 25, 14]));
    expect(issues.map((i) => i.code)).toEqual(["WORDS"]);
    expect(issues[0].message).toContain("Anzeige C");
    expect(issues[0].message).toContain("40 words");
  });

  it("splits only at label lines: numbered rules inside one text stay one text", () => {
    expect(labelledTexts("Anzeige A\neins zwei\n\nAnzeige B\ndrei\n").map((t) => [t.label, wordCount(t.text)])).toEqual([
      ["Anzeige A", 2],
      ["Anzeige B", 1],
    ]);
    expect(labelledTexts("A  Kurs am Abend\nSechs Abende.\nB  Foto\nSofort.").map((t) => [t.label, wordCount(t.text)])).toEqual([
      ["A", 5],
      ["B", 2],
    ]);
    expect(labelledTexts("Hausordnung\n1. Bitte leise sein.\n2. Kein Müll.")).toEqual([]);
    expect(labelledTexts("Nur ein Text.\nA. Weber")).toEqual([]);
  });
});

describe("wordCount", () => {
  it("counts tokens with a letter or digit", () => {
    expect(wordCount("  Das ist\n ein Test - 2024 ... ")).toBe(5);
    expect(wordCount("")).toBe(0);
  });
});

describe("teilFormatOf", () => {
  const gap = (choices: number | null): ItemContent => ({
    kind: "GAP",
    gaps: [{ id: "g1", ...(choices ? { choices: Array.from({ length: choices }, (_, i) => `w${i}`) } : {}) }],
  });
  const of = (type: ItemType, skillTag: string, content: ItemContent) => teilFormatOf({ type, skillTag, content });

  it("maps each format", () => {
    expect(of("SINGLE_CHOICE", "x", choice(3).content)).toBe("MC3");
    expect(of("SINGLE_CHOICE", "x", choice(4).content)).toBe("MC4");
    expect(of("MATCHING", "reading.structure", { kind: "MATCHING", left: [], right: [] })).toBe("SENTENCE_GAP");
    expect(of("MATCHING", "reading.global", { kind: "MATCHING", left: [], right: [] })).toBe("MATCH");
    expect(of("TRUE_FALSE_NG", "x", tfItem(1, true).content)).toBe("TF");
    expect(of("TRUE_FALSE_NG", "x", tfItem(1, false).content)).toBe("TFN");
    expect(of("SHORT_TEXT", "x", { kind: "SHORT_TEXT", maxChars: 40 })).toBe("SHORT");
    expect(of("GAP_FILL", "grammar.cloze", gap(3))).toBe("CLOZE_MC3");
    expect(of("GAP_FILL", "grammar.cloze", gap(4))).toBe("CLOZE_MC4");
    expect(of("GAP_FILL", "grammar.wordbank", gap(null))).toBe("WORDBANK");
    expect(of("WRITING_PROMPT", "x", { kind: "WRITING", minWords: 1, maxWords: 2 })).toBe("TEXT");
    expect(
      of("SPEAKING_PROMPT", "x", { kind: "SPEAKING", thinkSeconds: 1, answerSeconds: 1, maxTakes: 1 }),
    ).toBe("AUDIO");
  });

  it("returns null for items that fit no format", () => {
    expect(of("SINGLE_CHOICE", "x", choice(5).content)).toBeNull();
    expect(of("SINGLE_CHOICE", "x", choice(4, 2).content)).toBeNull();
    expect(of("SINGLE_CHOICE", "x", choice(3, 2).content)).toBeNull();
    expect(of("MULTI_CHOICE", "x", choice(5, 2).content)).toBeNull();
    expect(of("GAP_FILL", "grammar.ctest", gap(null))).toBeNull();
    expect(of("GAP_FILL", "grammar.cloze", gap(null))).toBeNull();
  });
});

describe("teilUnits", () => {
  it("counts gaps and statements, and one for a productive task", () => {
    expect(teilUnits(tfItem(4))).toBe(4);
    expect(
      teilUnits({
        type: "WRITING_PROMPT",
        content: { kind: "WRITING", minWords: 1, maxWords: 2 },
        key: { kind: "NONE" },
      }),
    ).toBe(1);
    expect(teilUnits({ type: "SINGLE_CHOICE", ...choice(3) })).toBe(1);
  });
});

describe("checkTeilSet: DIALOG sets (step 6)", () => {
  type Dialog = { content: Extract<ItemContent, { kind: "SPEAKING" }>; key: Extract<ItemKey, { kind: "DIALOG" }> };
  /** The doc's A2 S3 example as the checker reads it, a fresh copy each time. */
  const example = (): CheckableSet => {
    const r = parseTeilSetFile(structuredClone(DIALOG_SET_EXAMPLE));
    if (!r.ok) throw new Error(r.errors.join("; "));
    return toCheckable(r.file, {});
  };
  const dialog = (set: CheckableSet) => set.items[0] as unknown as Dialog;

  it("the example checks clean and its item is a DIALOG", () => {
    const set = example();
    expect(checkTeilSet(set)).toEqual([]);
    expect(teilFormatOf(set.items[0])).toBe("DIALOG");
    expect(teilUnits(set.items[0])).toBe(1);
  });

  it("DIALOG_ITEMS: exactly one item", () => {
    const set = example();
    set.items.push(structuredClone(set.items[0]));
    expect(codes(set)).toEqual(["DIALOG_ITEMS", "UNITS"]);
  });

  it("DIALOG_SHAPE: turns, a turn's seconds, preparation and takes follow the part", () => {
    const fewer = example();
    dialog(fewer).content.dialog!.turns.pop();
    dialog(fewer).key.turns.pop();
    expect(checkTeilSet(fewer).map((i) => i.message)).toEqual(["Item 1: 4 turns, A2 S3 has 5"]);
    const seconds = example();
    dialog(seconds).content.dialog!.turns[2].answerSeconds = 40;
    dialog(seconds).content.thinkSeconds = 30;
    dialog(seconds).content.maxTakes = 2;
    expect(checkTeilSet(seconds).map((i) => i.message)).toEqual(["Item 1: turns of 40 s, A2 S3 has 30 s; preparation 30 s, A2 S3 has 60 s; 2 takes, a dialogue has 1"]);
  });

  it("DIALOG_BRANCH: never on turn 1, never in a part that does not branch (B2 S4)", () => {
    const first = example();
    dialog(first).key.turns[0].alt = structuredClone(dialog(first).key.turns[1].alt);
    expect(codes(first)).toEqual(["DIALOG_BRANCH"]);
    const followUp = example();
    followUp.level = "B2";
    followUp.part = "S4";
    const c = dialog(followUp).content;
    c.thinkSeconds = 15;
    c.dialog!.turns = c.dialog!.turns.slice(0, 3).map(() => ({ answerSeconds: 45 }));
    c.answerSeconds = 135;
    const say = "Was ist für Sie an Ihrem Thema persönlich am wichtigsten, und warum denken Sie so?";
    dialog(followUp).key.turns = dialog(followUp).key.turns.slice(0, 3).map((t) => ({ line: { say }, ...(t.alt ? { alt: { ...t.alt, line: { say } } } : {}) }));
    expect(checkTeilSet(followUp).map((i) => i.message)).toEqual(["Item 1, turn 2: B2 S4 does not branch"]);
  });

  it("DIALOG_LINE_WORDS: every line, the alternative too, within the part's words", () => {
    const set = example();
    dialog(set).key.turns[2].line.say = "Wie fahren wir?";
    dialog(set).key.turns[3].alt!.line.say = Array.from({ length: 26 }, () => "Wort").join(" ");
    expect(checkTeilSet(set).map((i) => i.message)).toEqual([
      "Item 1, turn 3, default line: 3 words, A2 S3 takes 4-25",
      "Item 1, turn 4, alternative line: 26 words, A2 S3 takes 4-25",
    ]);
  });

  it("DIALOG_CARD: an official or publisher dialogue names its card, a school or AI one does not", () => {
    const official = { ...example(), source: "OFFICIAL" as const };
    expect(codes(official)).toEqual(["DIALOG_CARD"]);
    expect(codes({ ...official, card: true })).toEqual([]);
    expect(codes({ ...example(), card: true })).toEqual(["DIALOG_CARD"]);
  });

  it("the shape binds an official dialogue too (it runs before the official return)", () => {
    const set = { ...example(), source: "OFFICIAL" as const, card: true };
    dialog(set).content.thinkSeconds = 120;
    expect(codes(set)).toEqual(["DIALOG_SHAPE"]);
  });
});
