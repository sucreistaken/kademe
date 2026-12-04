import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { answerTally } from "@/components/panel/result/answer-tally";
import { describe, expect, it } from "vitest";
import { CTEST_POOL_INSTRUCTION } from "@/lib/exam/ctest-instruction";
import { managerT } from "@/i18n/manager";
import { buildDetail, dialogReportLabels, gapParts, type DetailGrading, type DetailResponse, type DetailSource } from "./detail-model";
import { DetailSheet } from "./detail-sheet";
import type { ItemSnapshot } from "@/lib/exam/types";
import tr from "@/i18n/messages/screens.tr.json";
import en from "@/i18n/messages/screens.en.json";

const snap = (p: Partial<ItemSnapshot> & Pick<ItemSnapshot, "type" | "content" | "key">): ItemSnapshot => ({
  id: "i",
  section: "GRAMMAR",
  level: "A1",
  difficulty: 0,
  skillTag: "x",
  stimulusId: null,
  orderInStimulus: 0,
  prompt: "Stem",
  rubric: null,
  points: 1,
  stimulus: null,
  ...p,
});

const ctest = snap({
  type: "GAP_FILL",
  skillTag: "grammar.ctest",
  prompt: "Ich b{{g1}} 24 Jahre a{{g2}} und arb{{g3}} in Kö{{g4}}.",
  content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }, { id: "g3" }, { id: "g4" }] },
  key: { kind: "GAP", answers: { g1: ["in", "bin"], g2: ["lt", "alt"], g3: ["eite", "arbeite"], g4: ["ln", "Köln"] } },
});

const resp = (id: string, run: string, seq: number, s: ItemSnapshot, answer: DetailResponse["answer"], score: number | null = null): DetailResponse => ({
  id,
  sectionRunId: run,
  sequence: seq,
  itemSnapshot: s,
  answer,
  score,
  notReached: false,
});

const empty: DetailSource = { sections: [], skillLevels: {}, runs: [], responses: [], gradings: [], acceptances: {}, transcripts: {}, nameOf: {} };

describe("gapParts", () => {
  it("shows whole words for typed fills, whole-word fills, wrong fills and empty gaps", () => {
    const parts = gapParts(ctest, { gaps: { g1: "in", g2: "alt", g3: "x" } }, []);
    const gaps = parts!.filter((p) => p.kind === "gap");
    expect(gaps.map((g) => g.kind === "gap" && [g.shown, g.correct, g.mark])).toEqual([
      ["bin", "bin", "correct"],
      ["alt", "alt", "correct"],
      ["arbx", "arbeite", "wrong"],
      ["", "Köln", "blank"],
    ]);
    // The kept start of a word is moved into the gap, not left in the text before it.
    // The student saw the pool instruction, so the report shows it too.
    expect(parts![0]).toEqual({ kind: "text", text: `${CTEST_POOL_INSTRUCTION}\n\nIch ` });
  });
  it("counts a teacher-accepted gap as accepted", () => {
    const parts = gapParts(ctest, { gaps: { g1: "inn" } }, ["g1"]);
    const g = parts!.find((p) => p.kind === "gap");
    expect(g && g.kind === "gap" && g.mark).toBe("accepted");
  });
  it("shows a plain gap as typed with every accepted spelling as the key", () => {
    const s = snap({ type: "GAP_FILL", prompt: "Ich {{a}} nach Hause.", content: { kind: "GAP", gaps: [{ id: "a" }] }, key: { kind: "GAP", answers: { a: ["gehe", "geh"] } } });
    const g = gapParts(s, { gaps: { a: "gehen" } }, [])!.find((p) => p.kind === "gap");
    expect(g && g.kind === "gap" && [g.prefix, g.shown, g.correct, g.mark]).toEqual(["", "gehen", "gehe / geh", "wrong"]);
  });
  it("is null for other item types", () => {
    expect(gapParts(snap({ type: "SINGLE_CHOICE", content: { kind: "CHOICE", options: [] }, key: { kind: "CHOICE", correct: [] } }), null, [])).toBeNull();
  });
});

describe("MC cloze and word bank in the report", () => {
  const cloze = snap({
    type: "GAP_FILL",
    skillTag: "grammar.cloze",
    prompt: "Ich gehe {{g1}} Hause und bleibe {{g2}} dem Sofa.",
    content: { kind: "GAP", gaps: [{ id: "g1", choices: ["nach", "zu", "in", "bei"] }, { id: "g2", choices: ["auf", "an", "über", "unter"] }] },
    key: { kind: "GAP", answers: { g1: ["nach"], g2: ["auf"] } },
  });
  const wordbank = snap({
    type: "GAP_FILL",
    skillTag: "grammar.wordbank",
    prompt: "Wir{{g1}} morgen {{g2}} Hamburg.",
    content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
    key: { kind: "GAP", answers: { g1: ["fahren"], g2: ["nach"] }, distractors: ["fährt", "zu", "bei"] },
  });
  it("cloze: numbered gaps with the four options, pick and key marked, shown as the student picked", () => {
    const gaps = gapParts(cloze, { gaps: { g1: "zu", g2: "auf" } }, [])!.flatMap((p) => (p.kind === "gap" ? [p] : []));
    expect(gaps.map((g) => [g.n, g.shown, g.correct, g.mark])).toEqual([
      [1, "zu", "nach", "wrong"],
      [2, "auf", "auf", "correct"],
    ]);
    expect(gaps[0].options.map((o) => [o.text, o.picked, o.correct])).toEqual([
      ["nach", false, true],
      ["zu", true, false],
      ["in", false, false],
      ["bei", false, false],
    ]);
  });
  it("word bank: no word start is kept as a prefix and there are no options", () => {
    const parts = gapParts(wordbank, { gaps: { g1: "fahren" } }, [])!;
    const gaps = parts.flatMap((p) => (p.kind === "gap" ? [p] : []));
    // "Wir" directly before the marker would be a C-test stem; a word-bank gap is a whole slot.
    expect(gaps.map((g) => [g.prefix, g.shown, g.correct, g.mark, g.options.length])).toEqual([
      ["", "fahren", "fahren", "correct", 0],
      ["", "", "nach", "blank", 0],
    ]);
    expect(parts[0]).toEqual({ kind: "text", text: "Wir" });
  });
  it("buildDetail marks the question with its kind and counts every gap like the result screen", () => {
    const responses = [resp("c", "g", 1, cloze, { gaps: { g1: "zu", g2: "auf" } }), resp("w", "g", 2, wordbank, { gaps: { g1: "fahren", g2: "zu" } })];
    const src: DetailSource = { ...empty, sections: ["GRAMMAR"], skillLevels: { GRAMMAR: "A2" }, runs: [{ id: "g", section: "GRAMMAR", navigable: true }], responses };
    const [sec] = buildDetail(src);
    if (sec.kind !== "OBJECTIVE") throw new Error("objective");
    expect(sec.blocks.flatMap((b) => b.questions.map((q) => q.kind === "GAP" && [q.textKind, q.cTest]))).toEqual([["CLOZE", false], ["WORDBANK", false]]);
    const tally = answerTally(responses, {}, { navigable: true });
    expect([sec.correct, sec.total]).toEqual([tally.correct, tally.total]);
    expect([sec.correct, sec.total]).toEqual([2, 4]);
  });
  it("a C-test question is not a picked text", () => {
    const [sec] = buildDetail({ ...empty, sections: ["GRAMMAR"], runs: [{ id: "g", section: "GRAMMAR", navigable: true }], responses: [resp("c1", "g", 1, ctest, { gaps: { g1: "in" } })] });
    if (sec.kind !== "OBJECTIVE") throw new Error("objective");
    expect(sec.blocks[0].questions[0]).toMatchObject({ kind: "GAP", cTest: true, textKind: null });
  });
});

describe("buildDetail objective", () => {
  const choice = snap({
    type: "SINGLE_CHOICE",
    stimulusId: "st1",
    stimulus: { id: "st1", section: "READING", level: "A1", title: "Der Brief", body: "SECRET PASSAGE", audioKey: null, audioDurationMs: null },
    content: { kind: "CHOICE", options: [{ id: "a", text: "Anna" }, { id: "b", text: "Ben" }] },
    key: { kind: "CHOICE", correct: ["a"] },
  });
  const tfng = snap({
    type: "TRUE_FALSE_NG",
    stimulusId: "st1",
    stimulus: choice.stimulus,
    content: { kind: "TFNG", statements: [{ id: "s1", text: "Anna wohnt in Köln." }, { id: "s2", text: "Ben ist alt." }] },
    key: { kind: "TFNG", answers: { s1: "R", s2: "F" } },
  });
  const src: DetailSource = {
    ...empty,
    sections: ["READING"],
    skillLevels: { READING: "B1" },
    runs: [{ id: "r1", section: "READING", navigable: false }],
    responses: [
      resp("a", "r1", 1, choice, { choiceIds: ["b"] }, 0),
      resp("b", "r1", 2, tfng, { tfng: { s1: "R", s2: "R" } }, 0.5),
      { ...resp("c", "r1", 3, choice, null), notReached: true },
    ],
  };
  it("lists questions with their reading title, counts rows and never carries the passage", () => {
    const [sec] = buildDetail(src);
    if (sec.kind !== "OBJECTIVE") throw new Error("objective");
    expect(sec.level).toBe("B1");
    expect([sec.correct, sec.total, sec.hasTfng]).toEqual([1, 3, true]);
    // The same two numbers the result screen shows (one tally rule).
    const t = answerTally(src.responses, src.acceptances, { navigable: false });
    expect([t.correct, t.total]).toEqual([sec.correct, sec.total]);
    expect(sec.blocks).toHaveLength(1);
    expect(sec.blocks[0].heading).toBe("Der Brief");
    const [q1, q2] = sec.blocks[0].questions;
    expect(q1).toMatchObject({ kind: "CHOICE", given: "Ben", key: "Anna", mark: "wrong" });
    expect(q2).toMatchObject({ kind: "ROWS", variant: "TFNG" });
    expect(q2.kind === "ROWS" && q2.rows.map((r) => [r.given, r.key, r.mark])).toEqual([
      ["R", "R", "correct"],
      ["R", "F", "wrong"],
    ]);
    expect(JSON.stringify(sec)).not.toContain("SECRET PASSAGE");
  });
  it("counts a blank item as asked and a whole accepted short answer as correct", () => {
    const short = snap({ type: "SHORT_TEXT", content: { kind: "SHORT_TEXT", maxChars: 20 }, key: { kind: "SHORT_TEXT", accepted: ["Berlin"] } });
    const [sec] = buildDetail({
      ...src,
      responses: [resp("x", "r1", 1, short, { text: "Berlinn" }, 1), resp("y", "r1", 2, short, null, 0)],
      acceptances: { x: { gapIds: [] } },
    });
    if (sec.kind !== "OBJECTIVE") throw new Error("objective");
    expect(sec.blocks.flatMap((b) => b.questions.map((q) => q.kind === "CHOICE" && q.mark))).toEqual(["accepted", "blank"]);
    expect([sec.correct, sec.total]).toEqual([1, 2]);
  });
  it("counts C-test gaps one by one and numbers the questions", () => {
    const [sec] = buildDetail({
      ...src,
      sections: ["GRAMMAR"],
      runs: [{ id: "g", section: "GRAMMAR", navigable: true }],
      responses: [resp("c1", "g", 1, ctest, { gaps: { g1: "in", g2: "lt" } })],
    });
    if (sec.kind !== "OBJECTIVE") throw new Error("objective");
    expect([sec.correct, sec.total]).toEqual([2, 4]);
    expect(sec.blocks[0].questions[0]).toMatchObject({ kind: "GAP", n: 1, cTest: true });
  });
  it("skips a section with no run", () => {
    expect(buildDetail({ ...src, runs: [] })).toEqual([]);
  });
});

describe("buildDetail productive", () => {
  const w = snap({ type: "WRITING_PROMPT", section: "WRITING", prompt: "Schreiben Sie eine E-Mail.", content: { kind: "WRITING", minWords: 20, maxWords: 80 }, key: { kind: "NONE" } });
  const sp = snap({ type: "SPEAKING_PROMPT", section: "SPEAKING", prompt: "Erzählen Sie.", content: { kind: "SPEAKING", thinkSeconds: 5, answerSeconds: 60, maxTakes: 1 }, key: { kind: "NONE" } });
  const proposal = { criteria: [{ criterion: "RANGE", level: "B1", assessable: true, rationale: "Gute Vielfalt." }], summary: "Solid.", rationaleLocale: "de" };
  const g = (over: Partial<DetailGrading>): DetailGrading => ({ itemResponseId: "w1", status: "CONFIRMED", finalLevel: "B1", finalCriteria: null, reason: null, decidedBy: "u1", aiProposal: proposal, ...over });
  const base: DetailSource = {
    ...empty,
    sections: ["WRITING", "SPEAKING"],
    skillLevels: { WRITING: "B1", SPEAKING: "A2" },
    runs: [{ id: "rw", section: "WRITING", navigable: true }, { id: "rs", section: "SPEAKING", navigable: false }],
    responses: [resp("w1", "rw", 1, w, { text: "Liebe Anna, wie geht es dir?" }), resp("s1", "rs", 1, sp, { mediaAssetId: "m1" })],
    transcripts: { m1: "Ich heisse Ben." },
    nameOf: { u1: "Hoca" },
  };
  it("shows the confirmed proposal as the teacher's, with the writing text", () => {
    const [wr] = buildDetail({ ...base, gradings: [g({})] });
    if (wr.kind !== "PRODUCTIVE") throw new Error("productive");
    expect(wr.tasks[0]).toMatchObject({ text: "Liebe Anna, wie geht es dir?", words: 6, level: "B1", decidedBy: "Hoca", summary: "Solid.", teacherNote: null });
    expect(wr.tasks[0].criteria).toEqual([{ criterion: "RANGE", level: "B1", note: "Gute Vielfalt." }]);
  });
  it("leaves out AI notes that are not German (stored before German notes), keeping the criterion levels", () => {
    const old = { criteria: proposal.criteria.map((c) => ({ ...c, rationale: "Good variety." })), summary: "Solid." };
    for (const aiProposal of [old, { ...old, rationaleLocale: "tr" }, { ...old, rationaleLocale: "en" }]) {
      const [wr] = buildDetail({ ...base, gradings: [g({ aiProposal })] });
      if (wr.kind !== "PRODUCTIVE") throw new Error("productive");
      expect(wr.tasks[0]).toMatchObject({ level: "B1", summary: null });
      expect(wr.tasks[0].criteria).toEqual([{ criterion: "RANGE", level: "B1", note: null }]);
      expect(JSON.stringify(wr)).not.toContain("Good variety");
    }
  });
  it("drops the AI wording when the teacher changed the level, keeping the reason and own criterion levels", () => {
    const [wr] = buildDetail({ ...base, gradings: [g({ status: "OVERRIDDEN", finalLevel: "A2", reason: "Too many errors", finalCriteria: { RANGE: "A2" } })] });
    if (wr.kind !== "PRODUCTIVE") throw new Error("productive");
    expect(wr.tasks[0]).toMatchObject({ level: "A2", teacherNote: "Too many errors", summary: null });
    expect(wr.tasks[0].criteria).toEqual([{ criterion: "RANGE", level: "A2", note: null }]);
    expect(JSON.stringify(wr)).not.toContain("Gute Vielfalt");
  });
  it("carries no AI level for an undecided grading and no transcript when none exists", () => {
    const [wr, spk] = buildDetail({ ...base, transcripts: {}, gradings: [g({ status: "AI_PROPOSED", finalLevel: null })] });
    if (wr.kind !== "PRODUCTIVE" || spk.kind !== "PRODUCTIVE") throw new Error("productive");
    expect(wr.tasks[0]).toMatchObject({ level: null, criteria: [], summary: null });
    expect(spk.tasks[0]).toMatchObject({ transcript: null, text: null });
  });
  it("shows the transcript of a speaking answer", () => {
    const [, spk] = buildDetail(base);
    if (spk.kind !== "PRODUCTIVE") throw new Error("productive");
    expect(spk.tasks[0].transcript).toBe("Ich heisse Ben.");
  });
});

describe("buildDetail, a dialogue (Teil Sprechen with a scripted partner)", () => {
  // Invented: three turns, an alternative on turn 2.
  const dialogue = snap({
    type: "SPEAKING_PROMPT",
    section: "SPEAKING",
    level: "A2",
    prompt: "Planen Sie mit Mia einen Kinoabend.",
    content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 90, maxTakes: 1, dialog: { partner: "Mia", turns: [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }] } },
    key: {
      kind: "DIALOG",
      voice: "D",
      turns: [
        { line: { say: "Hallo! Gehen wir heute ins Kino?" } },
        { line: { say: "Super. Welchen Film willst du sehen?" }, alt: { line: { say: "Schade. Und morgen?" }, when: { any: ["keine zeit"] } } },
        { line: { say: "Wann treffen wir uns?" } },
      ],
    },
  });
  const partner = (line: "DEFAULT" | "ALT") => ({ line, reason: line === "ALT" ? ("MATCH" as const) : ("NO_ALT" as const), from: null, ms: 0, at: "2026-12-04T10:00:00Z", serves: 1 });
  const answer = {
    turns: [
      { partner: partner("DEFAULT"), mediaAssetId: "d0" },
      { partner: partner("ALT"), text: "Morgen kann ich um acht." },
      { partner: partner("DEFAULT"), mediaAssetId: "d2" },
    ],
  };
  const src = (over: Partial<DetailSource> = {}): DetailSource => ({
    ...empty,
    sections: ["SPEAKING"],
    runs: [{ id: "rs", section: "SPEAKING", navigable: false }],
    responses: [resp("s1", "rs", 1, dialogue, answer)],
    transcripts: { d0: "Heute habe ich leider keine Zeit.", d2: "" },
    dialogLabels: dialogReportLabels(managerT("de")),
    ...over,
  });
  const transcriptOf = (s: DetailSource) => {
    const [spk] = buildDetail(s);
    if (spk.kind !== "PRODUCTIVE") throw new Error("productive");
    return spk.tasks[0].transcript;
  };

  it("prints the exchange in German, in turn order, with the line that played and each answer", () => {
    expect(transcriptOf(src())).toBe(
      [
        "Partner/in (Mia): Hallo! Gehen wir heute ins Kino?",
        "Kandidat/in: Heute habe ich leider keine Zeit.",
        "Partner/in (Mia): Schade. Und morgen?",
        "Kandidat/in (getippt): Morgen kann ich um acht.",
        "Partner/in (Mia): Wann treffen wir uns?",
        "Kandidat/in: (keine Antwort)",
      ].join("\n"),
    );
  });

  it("leaves out turns never served and says when a recording has no transcript yet", () => {
    const short = { turns: [{ partner: partner("DEFAULT"), mediaAssetId: "d0" }] };
    expect(transcriptOf(src({ responses: [resp("s1", "rs", 1, dialogue, short)], transcripts: {} }))).toBe("Partner/in (Mia): Hallo! Gehen wir heute ins Kino?\nKandidat/in: (kein Transkript)");
    expect(transcriptOf(src({ responses: [resp("s1", "rs", 1, dialogue, {})] }))).toBeNull();
  });

  it("writes no Turkish word and no em dash", () => {
    const out = transcriptOf(src())!;
    expect(out).not.toMatch(/[ıİşŞğĞ]|Aday|cevap/);
    expect(out).not.toContain(String.fromCharCode(0x2014));
  });

  it("reaches the printed sheet line by line, without a level", () => {
    const html = renderToStaticMarkup(createElement(DetailSheet, { sections: buildDetail(src()), studentName: "Anna Muster", levels: false, t: managerT("de"), locale: "de" }));
    expect(html).toContain("Partner/in (Mia): Schade. Und morgen?\nKandidat/in (getippt): Morgen kann ich um acht.");
    expect(html).toMatch(/<p lang="de" class="[^"]*whitespace-pre-line/);
    // Titled as the conversation, not as the transcript of one spoken answer.
    expect(html).toContain(">Gesprächsverlauf<");
    expect(html).not.toContain("Transkript der gesprochenen Antwort");
  });

  it("without labels (the feedback draft and the analysis read no transcript) prints none", () => {
    expect(transcriptOf(src({ dialogLabels: undefined }))).toBeNull();
  });

  it("keeps a monologue's transcript as it was", () => {
    const sp = snap({ type: "SPEAKING_PROMPT", section: "SPEAKING", prompt: "Erzählen Sie.", content: { kind: "SPEAKING", thinkSeconds: 5, answerSeconds: 60, maxTakes: 1 }, key: { kind: "NONE" } });
    expect(transcriptOf(src({ responses: [resp("s2", "rs", 1, sp, { mediaAssetId: "m1" })], transcripts: { m1: "Ich heisse Ben." } }))).toBe("Ich heisse Ben.");
  });
});

describe("topic tallies", () => {
  const text = (topics?: Record<string, string>) =>
    snap({
      type: "GAP_FILL",
      skillTag: "grammar.cloze",
      prompt: "Ich gebe {{g1}} Mann {{g2}} Buch, weil {{g3}} regnet.",
      content: { kind: "GAP", gaps: [{ id: "g1", choices: ["dem", "den", "der", "das"] }, { id: "g2", choices: ["ein", "eine", "einen", "einem"] }, { id: "g3", choices: ["es", "er", "sie", "man"] }] },
      key: { kind: "GAP", answers: { g1: ["dem"], g2: ["ein"], g3: ["es"] }, ...(topics ? { topics } : {}) },
    });
  const detail = (item: ItemSnapshot, accepted: DetailSource["acceptances"] = {}) =>
    buildDetail({
      ...empty,
      sections: ["GRAMMAR"],
      skillLevels: { GRAMMAR: "A1" },
      runs: [{ id: "g", section: "GRAMMAR", navigable: true }],
      responses: [resp("t1", "g", 1, item, { gaps: { g1: "den", g2: "", g3: "es" } }), resp("c1", "g", 2, ctest, { gaps: {} })],
      acceptances: accepted,
    });

  it("tallies right / total per gap topic and puts the gap topic on the gap part", () => {
    const [g] = detail(text({ g1: "dativ", g2: "akkusativ", g3: "konnektor" }));
    if (g.kind !== "OBJECTIVE") throw new Error("objective");
    const q = g.blocks[0].questions[0];
    if (q.kind !== "GAP") throw new Error("gap");
    expect(q.parts.flatMap((p) => (p.kind === "gap" ? [p.topic] : []))).toEqual(["dativ", "akkusativ", "konnektor"]);
    const t = (id: string) => g.topics.find((x) => x.topic === id);
    expect([t("dativ")?.right, t("dativ")?.total]).toEqual([0, 1]);
    expect([t("akkusativ")?.right, t("akkusativ")?.total]).toEqual([0, 1]);
    expect([t("konnektor")?.right, t("konnektor")?.total, t("konnektor")?.label]).toEqual([1, 1, "Konnektoren"]);
    expect(t("dativ")?.format).toBe(false);
  });

  it("counts a teacher-accepted gap as right", () => {
    const [g] = detail(text({ g1: "dativ", g2: "akkusativ", g3: "konnektor" }), { t1: { gapIds: ["g1"] } });
    if (g.kind !== "OBJECTIVE") throw new Error("objective");
    expect(g.topics.find((x) => x.topic === "dativ")?.right).toBe(1);
  });

  it("falls back to the item's tag for old snapshots without key.topics and marks the format", () => {
    const [g] = detail(text());
    if (g.kind !== "OBJECTIVE") throw new Error("objective");
    const cloze = g.topics.find((x) => x.topic === "cloze");
    expect([cloze?.right, cloze?.total, cloze?.format]).toEqual([1, 3, true]);
    expect(g.topics.some((x) => x.topic === "dativ")).toBe(false);
  });
});

describe("detail copy", () => {
  it("has the same keys in both languages", () => {
    expect(Object.keys(en.resultReport).sort()).toEqual(Object.keys(tr.resultReport).sort());
  });
});
