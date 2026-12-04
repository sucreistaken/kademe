import { describe, expect, it } from "vitest";
import type { Cefr, ItemContent, ItemKey, ItemType, Section } from "../types";
import { AUDIT_KEY_PREFIX, isLabelledCollection, planAudit, type AuditInput, type AuditItem, type AuditStimulus } from "./audit";
import { checkTeilSet } from "./check";

// Invented fixtures: no exam text.
let seq = 0;
const next = (prefix: string) => `${prefix}-${String(++seq).padStart(3, "0")}`;
const words = (n: number, stem = "wort") => Array.from({ length: n }, (_, i) => `${stem}${i}`).join(" ");

function stim(level: Cefr, section: Section, o: Partial<AuditStimulus> = {}): AuditStimulus {
  const id = o.id ?? next("s");
  return {
    id,
    section,
    level,
    title: `Text ${id}`,
    body: words(40),
    maxPlays: section === "LISTENING" ? 2 : null,
    seconds: null,
    hasRecording: section === "LISTENING",
    hasScript: section === "LISTENING",
    courseForm: null,
    seedKey: `seed-${id}`,
    ...o,
  };
}

function item(level: Cefr, section: Section, type: ItemType, skillTag: string, content: ItemContent, key: ItemKey, o: Partial<AuditItem> = {}): AuditItem {
  const id = o.id ?? next("i");
  return {
    id,
    section,
    level,
    type,
    skillTag,
    prompt: "Frage?",
    content,
    key,
    stimulusId: null,
    orderInStimulus: 0,
    courseForm: null,
    courseOrder: null,
    status: "APPROVED",
    seedKey: `seed-${id}`,
    ...o,
  };
}

const mc = (level: Cefr, section: Section, options: number, o: Partial<AuditItem> = {}) =>
  item(
    level,
    section,
    "SINGLE_CHOICE",
    `${section === "GRAMMAR" ? "grammar.wfrage" : section === "LISTENING" ? "listening.detail" : "reading.detail"}`,
    { kind: "CHOICE", options: Array.from({ length: options }, (_, i) => ({ id: `o${i}`, text: `Antwort ${i}` })) },
    { kind: "CHOICE", correct: ["o0"] },
    o,
  );

const tf = (level: Cefr, section: Section, statements: number, o: Partial<AuditItem> = {}) =>
  item(
    level,
    section,
    "TRUE_FALSE_NG",
    "reading.detail",
    { kind: "TFNG", twoWay: true, statements: Array.from({ length: statements }, (_, i) => ({ id: `t${i}`, text: `Aussage ${i}` })) },
    { kind: "TFNG", answers: Object.fromEntries(Array.from({ length: statements }, (_, i) => [`t${i}`, "R"])) },
    o,
  );

const gapText = (level: Cefr, tag: "grammar.cloze" | "grammar.wordbank", gaps: number, choices: number, o: Partial<AuditItem> = {}) =>
  item(
    level,
    "GRAMMAR",
    "GAP_FILL",
    tag,
    { kind: "GAP", gaps: Array.from({ length: gaps }, (_, i) => ({ id: `g${i}`, ...(choices ? { choices: ["eins", "zwei", "drei", "vier"].slice(0, choices) } : {}) })) },
    { kind: "GAP", answers: Object.fromEntries(Array.from({ length: gaps }, (_, i) => [`g${i}`, ["eins"]])), ...(choices ? {} : { distractors: ["rot", "blau", "grün"] }) },
    { prompt: `Lesen Sie den Text. ${Array.from({ length: gaps }, (_, i) => `Satz {{g${i}}} hier.`).join(" ")}`, ...o },
  );

const matching = (level: Cefr, section: Section, rows: number, pictures: boolean, o: Partial<AuditItem> = {}) =>
  item(
    level,
    section,
    "MATCHING",
    "reading.detail",
    {
      kind: "MATCHING",
      left: Array.from({ length: rows }, (_, i) => ({ id: `l${i}`, text: `Situation ${i}` })),
      right: Array.from({ length: rows + 1 }, (_, i) => ({
        id: `r${i}`,
        text: `Bild ${"ABCDEFGH"[i]}`,
        ...(pictures ? { image: { storageKey: "bank/images/0000000000000000.webp", w: 1, h: 1, alt: "ein Bild" } } : {}),
      })),
    },
    { kind: "MATCHING", pairs: Object.fromEntries(Array.from({ length: rows }, (_, i) => [`l${i}`, `r${i}`])) },
    o,
  );

const writing = (level: Cefr, tag: string, min: number, max: number) =>
  item(level, "WRITING", "WRITING_PROMPT", tag, { kind: "WRITING", minWords: min, maxWords: max }, { kind: "NONE" });

const speaking = (level: Cefr, tag: string) =>
  item(level, "SPEAKING", "SPEAKING_PROMPT", tag, { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 }, { kind: "NONE" });

/** One listening clip with one MC3 question. */
function clip(level: Cefr, seconds: number | null, o: Partial<AuditStimulus> = {}): { s: AuditStimulus; i: AuditItem } {
  const s = stim(level, "LISTENING", { seconds, ...o });
  return { s, i: mc(level, "LISTENING", 3, { stimulusId: s.id, orderInStimulus: 1 }) };
}

const input = (stimuli: AuditStimulus[], items: AuditItem[]): AuditInput => ({ stimuli, items });
const verdictOf = (plan: ReturnType<typeof planAudit>, id: string) => plan.verdicts.find((v) => v.itemId === id)!;

describe("planAudit: grammar texts", () => {
  it("tags a cloze text with the part's gap count into its own SB1 set", () => {
    const cloze = gapText("B2", "grammar.cloze", 10, 3);
    const plan = planAudit(input([], [cloze]));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "B2", part: "SB1", format: "CLOZE_MC3", units: 10, moved: false, stimuli: [], items: [{ id: cloze.id, order: 0 }] });
    expect(plan.sets[0].key.startsWith(`${AUDIT_KEY_PREFIX}b2-sb1-cloze-mc3/`)).toBe(true);
    expect(verdictOf(plan, cloze.id)).toMatchObject({ verdict: "TAG", reason: "FITS", setKey: plan.sets[0].key, toPart: "SB1" });
  });

  it("joins two texts for a two-text part, in stable order, and never past the count", () => {
    const [a, b, c] = [6, 6, 6].map((g, n) => gapText("B1", "grammar.cloze", g, 3, { seedKey: `cloze-${n}` }));
    const plan = planAudit(input([], [c, a, b]));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "B1", part: "SB1", units: 12 });
    expect(plan.sets[0].items.map((i) => i.id)).toEqual([a.id, b.id]);
    expect(verdictOf(plan, c.id)).toMatchObject({ verdict: "LEAVE", reason: "NO_PARTNER", toPart: "SB1" });
  });

  it("leaves a word bank no other text completes, and a four-choice cloze where the level has none", () => {
    const wb = gapText("A2", "grammar.wordbank", 8, 0);
    const mc4 = gapText("A1", "grammar.cloze", 8, 4);
    const plan = planAudit(input([], [wb, mc4]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, wb.id)).toMatchObject({ verdict: "LEAVE", reason: "NO_PARTNER", toPart: "SB2" });
    expect(verdictOf(plan, mc4.id)).toMatchObject({ verdict: "LEAVE", reason: "FORMAT_NOT_AT_LEVEL" });
  });
});

describe("planAudit: what is never tagged", () => {
  it("names the reason for C2, single sentences, four options, C-tests and unapproved items", () => {
    const c2 = gapText("C2", "grammar.cloze", 8, 4);
    const sentence = mc("A1", "GRAMMAR", 3);
    const ctest = item("A1", "GRAMMAR", "GAP_FILL", "grammar.ctest", { kind: "GAP", gaps: [{ id: "g0" }] }, { kind: "GAP", answers: { g0: ["ab"] } });
    const s = stim("B1", "READING");
    const four = mc("B1", "READING", 4, { stimulusId: s.id });
    const draft = gapText("B2", "grammar.cloze", 10, 3, { status: "DRAFT" });
    const plan = planAudit(input([s], [c2, sentence, ctest, four, draft]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, c2.id).reason).toBe("C2_NOT_IN_TEIL");
    expect(verdictOf(plan, sentence.id).reason).toBe("SINGLE_SENTENCE_GRAMMAR");
    expect(verdictOf(plan, ctest.id).reason).toBe("FORMAT_CTEST");
    expect(verdictOf(plan, four.id).reason).toBe("FORMAT_MC4");
    expect(verdictOf(plan, draft.id).reason).toBe("NOT_APPROVED");
  });

  it("leaves four-option choice (MC4, no part's format) as FORMAT_MC4, and a four-option grammar sentence as a sentence", () => {
    const s = stim("B1", "READING");
    const four = mc("B1", "READING", 4, { stimulusId: s.id });
    const sentence = mc("A1", "GRAMMAR", 4);
    const plan = planAudit(input([s], [four, sentence]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, four.id)).toMatchObject({ verdict: "LEAVE", reason: "FORMAT_MC4", format: "MC4", toPart: null });
    expect(verdictOf(plan, sentence.id).reason).toBe("SINGLE_SENTENCE_GRAMMAR");
  });

  it("does not put picture matching into a reading part", () => {
    const s = stim("A1", "READING", { body: words(12) });
    const m = matching("A1", "READING", 5, true, { stimulusId: s.id });
    const plan = planAudit(input([s], [m]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, m.id)).toMatchObject({ reason: "TASK_TYPE", toLevel: "A1", toPart: "L2" });
  });
});

describe("planAudit: listening clips", () => {
  it("joins single-question clips of a row part in stable order and leaves the remainder", () => {
    const clips = Array.from({ length: 10 }, (_, n) => clip("A2", 20, { seedKey: `clip-${String(n).padStart(2, "0")}` }));
    const plan = planAudit(input(clips.map((c) => c.s), clips.map((c) => c.i)));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "A2", part: "H1", format: "MC3", units: 8 });
    expect(plan.sets[0].stimuli.map((s) => s.id)).toEqual(clips.slice(0, 8).map((c) => c.s.id));
    expect(plan.sets[0].items.map((i) => i.id)).toEqual(clips.slice(0, 8).map((c) => c.i.id));
    for (const c of clips.slice(8)) expect(verdictOf(plan, c.i.id)).toMatchObject({ verdict: "LEAVE", reason: "REMAINDER" });
  });

  it("gives the same plan whatever order the rows come in", () => {
    const clips = Array.from({ length: 9 }, (_, n) => clip("A2", 20, { seedKey: `order-${n}` }));
    const a = planAudit(input(clips.map((c) => c.s), clips.map((c) => c.i)));
    const b = planAudit(input([...clips].reverse().map((c) => c.s), [...clips].reverse().map((c) => c.i)));
    expect(b).toEqual(a);
  });

  it("leaves clips too short for their level when the level below has no part of their format", () => {
    const b2 = Array.from({ length: 8 }, (_, n) => clip("B2", 30, { seedKey: `b2-${n}` }));
    const c1 = clip("C1", 30, { seedKey: "c1-0", maxPlays: 1 });
    const plan = planAudit(input([...b2.map((c) => c.s), c1.s], [...b2.map((c) => c.i), c1.i]));
    // B1 H1 took telc's true/false format (corrections log), so a short B2 choice clip has no home one level down.
    expect(plan.sets).toHaveLength(0);
    expect(verdictOf(plan, b2[0].i.id)).toMatchObject({ verdict: "LEAVE", toLevel: "B2" });
    // C1 to B2 is one level; B2's MC3 recordings are 120 s and longer, so the clip stays out.
    expect(verdictOf(plan, c1.i.id)).toMatchObject({ verdict: "LEAVE", reason: "CLIP_SECONDS" });
  });

  it("leaves clips without the part's play count or without a stored length", () => {
    const noPlays = clip("A1", 15, { maxPlays: null });
    const noLength = clip("A2", null);
    const plan = planAudit(input([noPlays.s, noLength.s], [noPlays.i, noLength.i]));
    expect(verdictOf(plan, noPlays.i.id)).toMatchObject({ reason: "PLAYS", toPart: "H1" });
    expect(verdictOf(plan, noLength.i.id)).toMatchObject({ reason: "CLIP_LENGTH_UNKNOWN", toPart: "H1" });
  });
});

describe("planAudit: reading texts", () => {
  it("pairs two texts only inside the part's total word range", () => {
    const texts = [250, 200, 150, 200].map((n, k) => stim("B1", "READING", { body: words(n), seedKey: `b1-text-${k}` }));
    const items = texts.map((s) => tf("B1", "READING", 3, { stimulusId: s.id }));
    const plan = planAudit(input(texts, items));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "B1", part: "L3", format: "TF", units: 6, words: 450 });
    expect(plan.sets[0].stimuli.map((s) => s.id)).toEqual([texts[0].id, texts[1].id]);
    expect(verdictOf(plan, items[2].id)).toMatchObject({ verdict: "LEAVE", reason: "NO_PARTNER" });
    expect(verdictOf(plan, items[3].id)).toMatchObject({ verdict: "LEAVE", reason: "NO_PARTNER" });
  });

  it("serves the first questions of a text that has more one-unit questions than the part needs", () => {
    const s = stim("C1", "READING", { body: words(800) });
    const qs = [1, 2, 3, 4, 5].map((n) => mc("C1", "READING", 3, { stimulusId: s.id, orderInStimulus: n }));
    const plan = planAudit(input([s], [...qs].reverse()));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "C1", part: "L3", format: "MC3", units: 4 });
    expect(plan.sets[0].items.map((i) => i.id)).toEqual(qs.slice(0, 4).map((q) => q.id));
    expect(verdictOf(plan, qs[4].id)).toMatchObject({ verdict: "LEAVE", reason: "OVER_PART_COUNT", toPart: "L3" });
  });

  it("keeps detailed reading for whole texts: no 'which text' questions, no collections of adverts", () => {
    const four = stim("B1", "READING", { body: `Text A: Aushang\n${words(100)}\n\nText B: Forum\n${words(100)}\n\nText C: Anzeige\n${words(50)}`, seedKey: "k-0" });
    const which = [1, 2, 3, 4, 5, 6].map((n) =>
      item("B1", "READING", "SINGLE_CHOICE", "reading.detail", { kind: "CHOICE", options: ["Text A", "Text B", "Text C"].map((text, i) => ({ id: `o${i}`, text })) }, { kind: "CHOICE", correct: ["o0"] }, {
        stimulusId: four.id,
        orderInStimulus: n,
      }),
    );
    const ads = stim("B1", "READING", { body: `A  Kurs\n${words(90)}\nB  Foto\n${words(90)}\nC  Beratung\n${words(90)}`, seedKey: "k-1" });
    const adsTf = tf("B1", "READING", 3, { stimulusId: ads.id });
    const article = stim("B1", "READING", { body: words(250), seedKey: "k-2" });
    const articleTf = tf("B1", "READING", 3, { stimulusId: article.id });
    const plan = planAudit(input([four, ads, article], [...which, adsTf, articleTf]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, which[0].id)).toMatchObject({ reason: "TASK_TYPE", toPart: "L3" });
    expect(verdictOf(plan, adsTf.id)).toMatchObject({ reason: "TASK_TYPE", toPart: "L3" });
    expect(verdictOf(plan, articleTf.id).reason).toBe("NO_PARTNER");
  });

  it("measures the texts of a matching task one by one", () => {
    const news = stim("A2", "READING", { body: ["Meldungen", "", ...[40, 35, 45, 50, 38].flatMap((n, i) => [`Text ${i + 1}`, words(n), ""])].join("\n") });
    const headings = matching("A2", "READING", 5, false, { stimulusId: news.id });
    const long = stim("A2", "READING", { body: ["Meldungen", "", ...[40, 35, 90, 50, 38].flatMap((n, i) => [`Text ${i + 1}`, words(n), ""])].join("\n") });
    const tooLong = matching("A2", "READING", 5, false, { stimulusId: long.id });
    const plan = planAudit(input([news, long], [headings, tooLong]));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "A2", part: "L1", format: "MATCH", stimuli: [{ id: news.id, order: 0 }] });
    expect(verdictOf(plan, tooLong.id)).toMatchObject({ verdict: "LEAVE", reason: "WORDS", toPart: "L1" });
    expect(verdictOf(plan, tooLong.id).detail).toContain("Text 3, has 90 words");
  });

  it("recognises a body of labelled short texts", () => {
    expect(isLabelledCollection("A  Kurs\nText eins.\n\nB  Foto\nText zwei.\n\nC  Rat\nText drei.")).toBe(true);
    expect(isLabelledCollection("Anzeige A\nEins.\nAnzeige B\nZwei.\nAnzeige C\nDrei.")).toBe(true);
    expect(isLabelledCollection("Meldungen\n\nText 1\nEins.\n\nText 2\nZwei.\n\nText 3\nDrei.")).toBe(true);
    expect(isLabelledCollection("Schild 1 (am Eingang)\nEins.\nSchild 2 (im Hof)\nZwei.\nSchild 3 (an der Tür)\nDrei.")).toBe(true);
    expect(isLabelledCollection("Kapitel 3 beginnt hier.\nKapitel 4 folgt.\nKapitel 5 endet.")).toBe(false);
    expect(isLabelledCollection("Hausordnung\n1. Bitte leise sein.\n2. Kein Müll im Hof.\n3. Fahrräder in den Keller.")).toBe(false);
    expect(isLabelledCollection("Text A: Aushang\nEins.\nText B: Blog\nZwei.")).toBe(false);
    expect(isLabelledCollection("Am Montag fährt A. Weber nach Bonn.\nDort bleibt sie zwei Tage.")).toBe(false);
  });

  it("never cuts a true/false item's statements", () => {
    const s = stim("A1", "READING");
    const big = tf("A1", "READING", 6, { stimulusId: s.id });
    const plan = planAudit(input([s], [big]));
    expect(plan.sets).toEqual([]);
    expect(verdictOf(plan, big.id).reason).toBe("UNITS");
  });

  it("puts a stimulus into one set only; its other formats stay in the bank", () => {
    const s = stim("A1", "READING", { body: words(20) });
    const m = matching("A1", "READING", 5, false, { stimulusId: s.id, orderInStimulus: 1 });
    const t = tf("A1", "READING", 5, { stimulusId: s.id, orderInStimulus: 2 });
    const plan = planAudit(input([s], [m, t]));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "A1", part: "L2", format: "MATCH" });
    expect(verdictOf(plan, t.id)).toMatchObject({ verdict: "LEAVE", reason: "STIMULUS_IN_OTHER_SET" });
  });
});

describe("planAudit: writing and speaking", () => {
  it("tags a writing task only with the part's exact word range; a form is not built yet", () => {
    const fits = writing("A1", "writing.email", 30, 50);
    const off = writing("A1", "writing.email", 20, 40);
    const form = writing("A1", "writing.form", 30, 50);
    const plan = planAudit(input([], [fits, off, form]));
    expect(plan.sets).toHaveLength(1);
    expect(plan.sets[0]).toMatchObject({ level: "A1", part: "W2", format: "TEXT", items: [{ id: fits.id, order: 0 }] });
    expect(verdictOf(plan, off.id)).toMatchObject({ reason: "WORDS", toPart: "W2" });
    expect(verdictOf(plan, form.id).reason).toBe("FORMAT_NOT_BUILT");
  });

  it("names the writing part with the nearest word range for a task that fits none", () => {
    const opinion = writing("B2", "writing.opinion", 120, 200);
    const plan = planAudit(input([], [opinion]));
    expect(verdictOf(plan, opinion.id)).toMatchObject({ verdict: "LEAVE", reason: "WORDS", toPart: "W2" });
  });

  it("tags a speaking task only into the part whose task it is", () => {
    const intro = speaking("A1", "speaking.introduction");
    const picture = speaking("A1", "speaking.picture");
    const request = speaking("A1", "speaking.request");
    const plan = planAudit(input([], [intro, picture, request]));
    expect(plan.sets.map((s) => [s.part, s.items[0].id])).toEqual([
      ["S1", intro.id],
      ["S2", picture.id],
    ]);
    expect(verdictOf(plan, request.id).reason).toBe("TASK_TYPE");
  });
});

describe("planAudit: invariants", () => {
  it("gives every item one verdict, uses a stimulus once and proposes only sets the SCHOOL checker accepts", () => {
    const clips = Array.from({ length: 13 }, (_, n) => clip(n < 7 ? "A1" : "B2", n < 7 ? 15 : 30, { seedKey: `mix-${String(n).padStart(2, "0")}` }));
    const texts = [250, 200].map((n, k) => stim("B1", "READING", { body: words(n), seedKey: `inv-${k}` }));
    const items: AuditItem[] = [
      ...clips.map((c) => c.i),
      ...texts.map((s) => tf("B1", "READING", 3, { stimulusId: s.id })),
      gapText("A1", "grammar.wordbank", 8, 0),
      gapText("B2", "grammar.wordbank", 10, 0),
      mc("B2", "GRAMMAR", 4),
      speaking("B2", "speaking.presentation"),
    ];
    const stimuli = [...clips.map((c) => c.s), ...texts];
    const plan = planAudit(input(stimuli, items));
    expect(plan.verdicts.map((v) => v.itemId).sort()).toEqual(items.map((i) => i.id).sort());
    expect(plan.sets.length).toBeGreaterThanOrEqual(5);

    const usedStimuli = plan.sets.flatMap((s) => s.stimuli.map((x) => x.id));
    expect(new Set(usedStimuli).size).toBe(usedStimuli.length);
    const byId = new Map(items.map((i) => [i.id, i]));
    const stimById = new Map(stimuli.map((s) => [s.id, s]));
    for (const set of plan.sets) {
      const setItems = set.items.map((x) => byId.get(x.id)!);
      // Every item's stimulus is in the same set.
      for (const i of setItems) if (i.stimulusId) expect(set.stimuli.map((x) => x.id)).toContain(i.stimulusId);
      const issues = checkTeilSet({
        level: set.level,
        part: set.part,
        format: set.format,
        source: "SCHOOL",
        stimuli: set.stimuli.map((x) => {
          const s = stimById.get(x.id)!;
          return { ref: s.id, body: s.body, maxPlays: s.maxPlays, hasRecording: s.hasRecording, hasScript: s.hasScript, seconds: s.seconds };
        }),
        items: setItems.map((i) => ({ type: i.type, skillTag: i.skillTag, content: i.content, key: i.key, stimulus: i.stimulusId })),
      });
      expect(issues).toEqual([]);
      for (const x of set.items) expect(["TAG", "MOVE"]).toContain(verdictOf(plan, x.id).verdict);
    }
  });
});
