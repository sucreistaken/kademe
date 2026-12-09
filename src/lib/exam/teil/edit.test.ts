import { describe, expect, it } from "vitest";
import type { ItemContent, ItemKey, ItemType } from "../types";
import { cardHeadings, editProblems, keptProblemCodes, mergeDraft, onlyEditableChanged, unchanged, type EditDraft, type EditItem, type EditSet, type EditStimulus } from "./edit";
import { FORMAT_EXAMPLES, type BuiltFormat } from "./set-file.examples";

const KEY_A = `bank/images/${"aa".repeat(8)}.webp`;
const KEY_B = `bank/images/${"bb".repeat(8)}.webp`;

const stimulus = (over: Partial<EditStimulus> = {}): EditStimulus => ({
  id: "st1",
  title: "Ein Text",
  body: "Anzeige A\nEin Fahrrad zu verkaufen.\n\nAnzeige B\nWir helfen beim Umzug.",
  spoken: false,
  images: [],
  maxPlays: null,
  hasAudio: false,
  speakers: 0,
  audioDurationMs: null,
  ...over,
});

const item = (format: BuiltFormat, over: Partial<EditItem> = {}): EditItem => {
  const ex = FORMAT_EXAMPLES[format];
  return {
    id: "it1",
    stimulusId: "st1",
    type: ex.type as ItemType,
    skillTag: ex.skillTag,
    prompt: ex.prompt,
    content: structuredClone(ex.content) as ItemContent,
    key: structuredClone(ex.key) as ItemKey,
    rubric: (ex.rubric ?? null) as EditItem["rubric"],
    ...over,
  };
};

/** An official B1 reading set (L3 takes TF and MC3; official sets keep their own counts and lengths). */
const set = (format: BuiltFormat, over: Partial<EditSet> = {}): EditSet => ({
  id: "set1",
  key: "official/invented/lesen-3",
  version: 1,
  level: "B1",
  part: "L3",
  format,
  source: "OFFICIAL",
  instruction: "Lesen Sie den Text.",
  stimuli: [stimulus()],
  items: [item(format)],
  ...over,
});

const draftOf = (s: EditSet): EditDraft => ({
  instruction: s.instruction,
  stimuli: s.stimuli.map((x) => ({ id: x.id, title: x.title, body: x.body, images: x.images.map((i) => ({ ...i })) })),
  items: s.items.map((x) => ({ id: x.id, prompt: x.prompt, content: structuredClone(x.content), key: structuredClone(x.key) })),
});

/** The base, the page's draft changed by `change`, merged and checked. */
function edit(base: EditSet, change: (d: EditDraft) => void, opts: { newPictures?: Set<string> } = {}) {
  const d = draftOf(base);
  change(d);
  const merged = mergeDraft(base, d);
  return { set: merged.set, problems: [...merged.problems, ...editProblems(base, merged.set, opts)] };
}

const codes = (problems: Array<{ code: string }>) => problems.map((p) => p.code);

describe("the editable fields of an item, per format", () => {
  it("changes a choice item's option texts and its correct option, and nothing else", () => {
    const base = set("MC3", { part: "L3" });
    const r = edit(base, (d) => {
      const c = d.items[0].content as Extract<ItemContent, { kind: "CHOICE" }>;
      c.options[2].text = "Um 13 Uhr.";
      d.items[0].key = { kind: "CHOICE", correct: ["c"] };
      d.items[0].prompt = "Wann öffnet die Bibliothek samstags?";
    });
    expect(r.problems).toEqual([]);
    expect(r.set.items[0].key).toEqual({ kind: "CHOICE", correct: ["c"] });
    // A fourth option, another id or a picture changes the item's structure.
    for (const change of [
      (c: Extract<ItemContent, { kind: "CHOICE" }>) => c.options.push({ id: "d", text: "Nie." }),
      (c: Extract<ItemContent, { kind: "CHOICE" }>) => (c.options[0].id = "x"),
      (c: Extract<ItemContent, { kind: "CHOICE" }>) => (c.options[0].image = { storageKey: KEY_A, w: 1, h: 1, alt: "x" }),
    ]) {
      expect(codes(edit(base, (d) => change(d.items[0].content as Extract<ItemContent, { kind: "CHOICE" }>)).problems)).toContain("LOCKED");
    }
  });

  it("refuses a correct option that is not one, with the bank's rule", () => {
    const r = edit(set("MC3"), (d) => (d.items[0].key = { kind: "CHOICE", correct: ["z"] }));
    expect(r.problems).toEqual([{ code: "ITEM", at: { item: "it1" }, problem: { code: "CHOICE_KEY_UNKNOWN", ids: ["z"] } }]);
    expect(codes(edit(set("MC3"), (d) => (d.items[0].key = { kind: "CHOICE", correct: ["a", "b"] })).problems)).toEqual(["ITEM"]);
  });

  it("changes statements and R / F / N answers, keeping the two-way rule", () => {
    const base = set("TFN");
    const ok = edit(base, (d) => {
      const c = d.items[0].content as Extract<ItemContent, { kind: "TFNG" }>;
      c.statements[0].text = "Der Markt ist werktags geöffnet.";
      d.items[0].key = { kind: "TFNG", answers: { s1: "F", s2: "NG", s3: "R" } };
    });
    expect(ok.problems).toEqual([]);
    // A statement id dropped from the key, or a value that is no answer, is a structural change.
    expect(codes(edit(base, (d) => (d.items[0].key = { kind: "TFNG", answers: { s1: "F", s2: "NG" } })).problems)).toEqual(["LOCKED"]);
    expect(codes(edit(base, (d) => (d.items[0].key = { kind: "TFNG", answers: { s1: "F", s2: "NG", s3: "X" } } as unknown as ItemKey)).problems)).toEqual(["LOCKED"]);
    // Richtig / Falsch only: "not in the text" is the bank's TFNG_TWO_WAY_NG.
    const tf = edit(set("TF"), (d) => (d.items[0].key = { kind: "TFNG", answers: { s1: "NG", s2: "F" } }));
    expect(tf.problems).toMatchObject([{ code: "ITEM", problem: { code: "TFNG_TWO_WAY_NG" } }]);
  });

  it("changes a cloze gap's choices and answer, keeping every gap marker", () => {
    const base = set("CLOZE_MC3", { level: "B1", part: "SB1" });
    const ok = edit(base, (d) => {
      const c = d.items[0].content as Extract<ItemContent, { kind: "GAP" }>;
      c.gaps[0].choices = ["war", "bin", "wurde"];
      d.items[0].key = { kind: "GAP", answers: { g1: ["wurde"], g2: ["sehr"] } };
      d.items[0].prompt = d.items[0].prompt.replace("Liebe Mia", "Lieber Tom");
    });
    expect(ok.problems.filter((p) => p.code !== "TEMPLATE")).toEqual([]);
    // An answer that is not among the choices is the bank's rule; a fourth choice changes the structure.
    expect(edit(base, (d) => (d.items[0].key = { kind: "GAP", answers: { g1: ["ist"], g2: ["sehr"] } })).problems).toMatchObject([
      { code: "ITEM", problem: { code: "GAP_ANSWER_NOT_CHOICE", n: 1 } },
    ]);
    expect(codes(edit(base, (d) => (d.items[0].content as Extract<ItemContent, { kind: "GAP" }>).gaps[0].choices!.push("ist")).problems)).toContain("LOCKED");
    // A marker removed or renamed: the gap count is the template's.
    expect(codes(edit(base, (d) => (d.items[0].prompt = d.items[0].prompt.replace("{{g2}}", "sehr"))).problems)).toContain("GAP_MARKERS");
  });

  it("changes a word bank's answers and spare words, but not how many spare words there are", () => {
    const base = set("WORDBANK", { part: "SB2" });
    const ok = edit(base, (d) => (d.items[0].key = { kind: "GAP", answers: { g1: ["baden"], g2: ["Eis"] }, distractors: ["Stuhl", "gelb", "morgen"] }));
    expect(ok.problems.filter((p) => p.code !== "TEMPLATE")).toEqual([]);
    const fewer = edit(base, (d) => (d.items[0].key = { kind: "GAP", answers: { g1: ["baden"], g2: ["Eis"] }, distractors: ["Stuhl", "gelb"] }));
    expect(codes(fewer.problems)).toContain("LOCKED");
  });

  it("changes a form's accepted spellings", () => {
    const base = set("FORM", { level: "A1", part: "W1" });
    const r = edit(base, (d) => {
      const k = d.items[0].key as Extract<ItemKey, { kind: "GAP" }>;
      k.answers.f4 = ["24", "vierundzwanzig", "24 Jahre"];
    });
    expect(r.problems.filter((p) => p.code !== "TEMPLATE")).toEqual([]);
    const empty = edit(base, (d) => ((d.items[0].key as Extract<ItemKey, { kind: "GAP" }>).answers.f1 = []));
    expect(empty.problems).toMatchObject([{ code: "ITEM", problem: { code: "GAP_NO_ANSWER", n: 1 } }]);
  });

  it("changes matching rows, targets and pairs; a pair to a target that is not one is the bank's rule", () => {
    const base = set("MATCH");
    const ok = edit(base, (d) => {
      const c = d.items[0].content as Extract<ItemContent, { kind: "MATCHING" }>;
      c.left[0].text = "Anna sucht ein gebrauchtes Fahrrad.";
      c.right[3].text = "D: Suche eine Wohnung.";
      d.items[0].key = { kind: "MATCHING", pairs: { l1: "r1", l2: "r3", l3: "r2" } };
    });
    expect(ok.problems).toEqual([]);
    expect(edit(base, (d) => (d.items[0].key = { kind: "MATCHING", pairs: { l1: "r9", l2: "r2", l3: "r3" } })).problems).toMatchObject([
      { code: "ITEM", problem: { code: "MATCH_ROW_NO_TARGET", n: 1 } },
    ]);
    // A sentence gap set is a matching item too.
    expect(edit(set("SENTENCE_GAP"), (d) => (d.items[0].key = { kind: "MATCHING", pairs: { l1: "r3", l2: "r2" } })).problems).toEqual([]);
  });

  it("changes a short answer's accepted answers, not its length", () => {
    const base = set("SHORT", { level: "B1", part: "H2", stimuli: [stimulus({ spoken: true, hasAudio: true, speakers: 1, body: "A: Hallo." })] });
    expect(edit(base, (d) => (d.items[0].key = { kind: "SHORT_TEXT", accepted: ["Bahnhofstraße"] })).problems.filter((p) => p.code !== "TEMPLATE")).toEqual([]);
    expect(codes(edit(base, (d) => ((d.items[0].content as Extract<ItemContent, { kind: "SHORT_TEXT" }>).maxChars = 10)).problems)).toContain("LOCKED");
    expect(edit(base, (d) => (d.items[0].key = { kind: "SHORT_TEXT", accepted: [" "] })).problems).toMatchObject([{ code: "ITEM", problem: { code: "SHORT_NO_ANSWER" } }]);
  });

  it("changes a writing or speaking task's prompt only", () => {
    const base = set("TEXT", { level: "B1", part: "W1", stimuli: [] , items: [item("TEXT", { stimulusId: null })] });
    expect(edit(base, (d) => (d.items[0].prompt = "Schreiben Sie Ihrem Freund eine E-Mail.")).problems.filter((p) => p.code !== "TEMPLATE")).toEqual([]);
    expect(codes(edit(base, (d) => ((d.items[0].content as Extract<ItemContent, { kind: "WRITING" }>).minWords = 10)).problems)).toEqual(["LOCKED"]);
    expect(onlyEditableChanged(base.items[0], { content: base.items[0].content, key: { kind: "NONE" } })).toBe(true);
  });
});

describe("texts and pictures", () => {
  it("changes a reading text and its title; a recording's transcript stays", () => {
    const base = set("MATCH");
    expect(edit(base, (d) => (d.stimuli[0].body = "Anzeige A\nEin Rad.\n\nAnzeige B\nUmzugshilfe.")).problems).toEqual([]);
    expect(codes(edit(base, (d) => (d.stimuli[0].body = "  ")).problems)).toEqual(["TEXT_EMPTY"]);
    const spoken = set("MC3", { level: "B1", part: "H2", stimuli: [stimulus({ spoken: true, hasAudio: true, speakers: 2, body: "A: Hallo.\nB: Tag." })] });
    expect(codes(edit(spoken, (d) => (d.stimuli[0].title = "Gespräch 1")).problems)).toEqual([]);
    expect(codes(edit(spoken, (d) => (d.stimuli[0].body = "A: Hallo!\nB: Tag.")).problems)).toEqual(["LOCKED"]);
  });

  it("measures an AI or school set's text against the template's word range, next to the text", () => {
    const base = set("MATCH", { source: "SCHOOL", level: "B1", part: "L1" });
    const r = edit(base, (d) => (d.stimuli[0].body = "Kurz."));
    const words = r.problems.find((p) => p.code === "WORDS");
    expect(words).toMatchObject({ code: "WORDS", at: { stimulus: "st1" }, n: 1 });
  });

  it("names a picture's alt text, its card and its removal; a new picture needs the editor's upload", () => {
    const pictured = set("MATCH", { stimuli: [stimulus({ images: [{ storageKey: KEY_A, w: 640, h: 480, alt: "Ein Rad" }] })] });
    const moved = edit(pictured, (d) => {
      d.stimuli[0].images[0].alt = "Ein rotes Fahrrad";
      d.stimuli[0].images[0].card = "Anzeige A";
    });
    expect(moved.problems).toEqual([]);
    expect(moved.set.stimuli[0].images).toEqual([{ storageKey: KEY_A, w: 640, h: 480, alt: "Ein rotes Fahrrad", card: "Anzeige A" }]);
    expect(edit(pictured, (d) => (d.stimuli[0].images[0].card = "Anzeige Z")).problems).toEqual([
      { code: "PICTURE_CARD", at: { stimulus: "st1", image: KEY_A }, card: "Anzeige Z" },
    ]);
    expect(codes(edit(pictured, (d) => (d.stimuli[0].images[0].alt = "")).problems)).toEqual(["PICTURE_ALT"]);
    expect(edit(pictured, (d) => (d.stimuli[0].images = [])).problems).toEqual([]);
    const added = (d: EditDraft) => d.stimuli[0].images.push({ storageKey: KEY_B, w: 800, h: 600, alt: "Ein Umzugswagen" });
    expect(codes(edit(pictured, added).problems)).toEqual(["PICTURE_UPLOAD"]);
    expect(edit(pictured, added, { newPictures: new Set([KEY_B]) }).problems).toEqual([]);
    // A stored picture keeps its size, whatever the page sends.
    expect(edit(pictured, (d) => (d.stimuli[0].images[0].w = 1)).set.stimuli[0].images[0].w).toBe(640);
  });

  it("lists the card headings a picture may name, the new ### and Beispiel cards included", () => {
    expect(cardHeadings("Anzeige A\nEin Rad.\n\nAnzeige B\nUmzug.")).toEqual(["Anzeige A", "Anzeige B"]);
    expect(cardHeadings("Einleitung.\n\n### Stefan, 19, Graz\nIch finde ...\n\nBeispiel: Lisa\nLösung: Ja")).toEqual(["### Stefan, 19, Graz", "Beispiel: Lisa"]);
    expect(cardHeadings("Nur ein Absatz.")).toEqual([]);
  });

  it("does not hold a pre-existing unknown card against an edit that leaves the text and picture alone", () => {
    const base = set("MATCH", { stimuli: [stimulus({ images: [{ storageKey: KEY_A, w: 1, h: 1, alt: "x", card: "Text 9" }] })] });
    expect(edit(base, (d) => (d.instruction = "Neu.")).problems).toEqual([]);
    expect(codes(edit(base, (d) => (d.stimuli[0].body += " Mehr.")).problems)).toEqual(["PICTURE_CARD"]);
  });
});

describe("what the stored version already had", () => {
  it("keeps an item problem the stored version had (its file waived it), never for an AI set", () => {
    const fewDistractors = item("WORDBANK", { key: { kind: "GAP", answers: { g1: ["schwimmen"], g2: ["Eis"] }, distractors: ["Tisch"] } });
    const base = set("WORDBANK", { part: "SB2", items: [fewDistractors] });
    expect(keptProblemCodes(base)).toEqual(["WORDBANK_FEW_DISTRACTORS"]);
    const r = edit(base, (d) => (d.instruction = "Neu."));
    expect(r.problems.filter((p) => p.code === "ITEM")).toEqual([]);
    expect(keptProblemCodes({ ...base, source: "AI" })).toEqual([]);
    expect(edit({ ...base, source: "AI" }, (d) => (d.instruction = "Neu.")).problems.filter((p) => p.code === "ITEM")).toHaveLength(1);
  });

  it("keeps FORMAT_NOT_IN_PART of an official set kept unserved", () => {
    const base = set("TF", { level: "A1", part: "H2" });
    const r = edit(base, (d) => (d.instruction = "Neu."));
    expect(r.problems.filter((p) => p.code === "TEMPLATE" && p.message.startsWith("FORMAT_NOT_IN_PART"))).toEqual([]);
  });
});

describe("the draft", () => {
  it("is LOCKED when it names other stimuli or items, or another order", () => {
    const base = set("MC3", { items: [item("MC3"), item("MC3", { id: "it2" })] });
    const d = draftOf(base);
    d.items.reverse();
    expect(mergeDraft(base, d).problems).toEqual([{ code: "LOCKED", at: {} }]);
  });

  it("stores line breaks as \\n and says when nothing changed", () => {
    const base = set("MATCH");
    const d = draftOf(base);
    expect(unchanged(base, mergeDraft(base, d).set)).toBe(true);
    d.stimuli[0].body = base.stimuli[0].body.replace(/\n/g, "\r\n");
    const merged = mergeDraft(base, d).set;
    expect(merged.stimuli[0].body).toBe(base.stimuli[0].body);
    expect(unchanged(base, merged)).toBe(true);
    d.instruction = "Anders.";
    expect(unchanged(base, mergeDraft(base, d).set)).toBe(false);
  });
});
