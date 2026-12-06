import { describe, expect, it } from "vitest";
import type { CourseRunView } from "../course/computed";
import { FORM_SKILL_TAG, type ItemAnswer, type ItemSnapshot, type Section } from "../types";
import { buildTeilComputed, countedUnits, teilUnmatchedAnswers, type TeilComputedInput, type TeilGradingRow, type TeilResponseView } from "./computed";
import { freezeTeil } from "./config";
import { teilCloseEntry, teilShortsCheckedEntry, TEIL_CLOSE_KEY, TEIL_SHORT_CHECKED_KEY } from "./overrides";
import type { TeilProductiveScoring, TeilRubricProposal } from "./rubric";
import type { TeilFormat, TeilSkill } from "./types";

/* Invented content only. */

const base = { id: "i", level: "A1", difficulty: 0, stimulusId: null, orderInStimulus: 0, rubric: null, points: 1, stimulus: null, skillTag: "x" } as const;
const tag = (part: string, format: TeilFormat) => ({ setId: `set-${part}`, setKey: `key-${part}`, source: "PUBLISHER" as const, part, format, title: "T", instruction: "I", order: 1 });

const SECTION: Record<TeilSkill, Section> = { L: "READING", H: "LISTENING", SB: "GRAMMAR", W: "WRITING", S: "SPEAKING" };

const tf = (part: string) =>
  ({
    ...base,
    section: "READING",
    type: "TRUE_FALSE_NG",
    prompt: "Richtig oder falsch?",
    content: { kind: "TFNG", twoWay: true, statements: ["s1", "s2", "s3", "s4", "s5"].map((id) => ({ id, text: id })) },
    key: { kind: "TFNG", answers: { s1: "R", s2: "F", s3: "R", s4: "F", s5: "R" } },
    teil: tag(part, "TF"),
  }) as ItemSnapshot;
const match = (part: string) =>
  ({
    ...base,
    section: "READING",
    type: "MATCHING",
    prompt: "Welche Anzeige passt?",
    content: { kind: "MATCHING", left: ["p1", "p2", "p3", "p4", "p5"].map((id) => ({ id, text: id })), right: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, text: id })) },
    key: { kind: "MATCHING", pairs: { p1: "a", p2: "b", p3: "c", p4: "d", p5: "e" } },
    teil: tag(part, "MATCH"),
  }) as ItemSnapshot;
const mc3 = (part: string) =>
  ({
    ...base,
    section: "LISTENING",
    type: "SINGLE_CHOICE",
    prompt: "Was stimmt?",
    content: { kind: "CHOICE", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }] },
    key: { kind: "CHOICE", correct: ["a"] },
    teil: tag(part, "MC3"),
  }) as ItemSnapshot;
const short = (part: string) =>
  ({
    ...base,
    section: "LISTENING",
    type: "SHORT_TEXT",
    prompt: "Um wie viel Uhr?",
    content: { kind: "SHORT_TEXT", maxChars: 40 },
    key: { kind: "SHORT_TEXT", accepted: ["Bahnhofstraße"] },
    teil: tag(part, "SHORT"),
  }) as ItemSnapshot;
const form = {
  ...base,
  section: "WRITING",
  type: "GAP_FILL",
  skillTag: FORM_SKILL_TAG,
  prompt: "Name: {{g1}} Ort: {{g2}} Alter: {{g3}} Kurs: {{g4}} Tag: {{g5}}",
  content: { kind: "GAP", gaps: ["g1", "g2", "g3", "g4", "g5"].map((id) => ({ id })) },
  key: { kind: "GAP", answers: { g1: ["Lena Kraus"], g2: ["Hamburg"], g3: ["24"], g4: ["Malen"], g5: ["Montag"] } },
  teil: tag("W1", "FORM"),
} as ItemSnapshot;
const writingTask = {
  ...base,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt: "Schreiben Sie eine kurze Nachricht.",
  content: { kind: "WRITING", minWords: 30, maxWords: 50 },
  key: { kind: "NONE" },
  teil: tag("W2", "TEXT"),
} as ItemSnapshot;
const speakingTask = (part: string) =>
  ({
    ...base,
    section: "SPEAKING",
    type: "SPEAKING_PROMPT",
    prompt: "Erzählen Sie.",
    content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 },
    key: { kind: "NONE" },
    teil: tag(part, "AUDIO"),
  }) as ItemSnapshot;

const run = (skill: TeilSkill, over: Partial<CourseRunView> = {}): CourseRunView => ({
  id: `run-${skill}`,
  section: SECTION[skill],
  submittedAt: new Date("2026-12-04T10:00:00Z"),
  completion: "COMPLETE",
  ...over,
});

let sequence = 0;
const response = (id: string, skill: TeilSkill, itemSnapshot: ItemSnapshot, answer: ItemAnswer | null, score: number | null, over: Partial<TeilResponseView> = {}): TeilResponseView => ({
  id,
  sectionRunId: `run-${skill}`,
  sequence: ++sequence,
  itemSnapshot,
  answer,
  score,
  notReached: false,
  ...over,
});

const proposal = (scoring: TeilProductiveScoring, bands: Record<string, number | null>): TeilRubricProposal => ({
  kind: "TEIL_RUBRIC",
  scoring,
  criteria: Object.entries(bands).map(([id, band]) => ({ id, band, rationale: "r" })),
  advice: "a",
});
const W_ALL_4 = { task_content: 4, coherence: 4, lexis: 4, grammar: 4, register: 4 };
const S_BANDS = (intelligibility: number | null) => ({ task_content: 4, coherence_fluency: 4, lexis: 4, grammar: 4, intelligibility });

const graded = (itemResponseId: string, status: TeilGradingRow["status"], p: TeilRubricProposal | null, bands: Record<string, number> | null = null): TeilGradingRow => ({
  itemResponseId,
  status,
  teilProposal: p,
  teilBands: bands ? { bands } : null,
});

function input(modules: TeilSkill[], over: Partial<TeilComputedInput> = {}, purpose: "VERIFICATION" | "FINAL" = "VERIFICATION"): TeilComputedInput {
  return {
    // An invitation without A1 dialogue stock (or one made before step 6): Sprechen 3 is frozen deferred.
    teil: freezeTeil(purpose, "A1", modules, { defer: ["S3"] }),
    runs: modules.map((m) => run(m)),
    responses: [],
    gradings: [],
    acceptances: {},
    skillOverrides: null,
    ended: true,
    ...over,
  };
}

const partOf = (computed: ReturnType<typeof buildTeilComputed>, id: string) => computed.teil!.parts.find((p) => p.part === id)!;
const skillOf = (computed: ReturnType<typeof buildTeilComputed>, skill: TeilSkill) => computed.teil!.skills.find((s) => s.skill === skill)!;

const FORM_4_OF_5 = { gaps: { g1: "Lena Kraus", g2: "hamburg", g3: "24", g4: "Malerei", g5: "Montag" } };

describe("objective parts", () => {
  it("counts a form field 2 points: 4 of 5 fields is 8 of 10, the wrong field is a listed short answer", () => {
    const computed = buildTeilComputed(input(["W"], { runs: [run("W")], responses: [response("f", "W", form, FORM_4_OF_5, 0.8)] }));
    expect(partOf(computed, "W1")).toMatchObject({ kind: "OBJECTIVE", served: true, right: 4, wrong: 1, blank: 0, units: 5, points: 8, max: 10, unmatchedShort: 1 });
  });

  it("counts a gap the teacher accepted as right, and lists it no more", () => {
    const computed = buildTeilComputed(input(["W"], { responses: [response("f", "W", form, FORM_4_OF_5, 0.8)], acceptances: { f: { gapIds: ["g4"] } } }));
    expect(partOf(computed, "W1")).toMatchObject({ right: 5, wrong: 0, points: 10, max: 10, unmatchedShort: 0 });
  });

  it("tallies right, wrong and blank per unit, and counts a not reached item as blank", () => {
    const responses = [
      response("l1", "L", tf("L1"), { tfng: { s1: "R", s2: "F", s3: "F" } }, 0.4),
      response("l2", "L", match("L2"), { matches: { p1: "a", p2: "b", p3: "c", p4: "d", p5: "f" } }, 0.8),
      // Never reached: blank, even with a draft in it.
      response("l3", "L", tf("L3"), { tfng: { s1: "R" } }, 0, { notReached: true }),
    ];
    const computed = buildTeilComputed(input(["L"], { responses }));
    expect(partOf(computed, "L1")).toMatchObject({ right: 2, wrong: 1, blank: 2, units: 5, points: 2, max: 5 });
    expect(partOf(computed, "L2")).toMatchObject({ right: 4, wrong: 1, blank: 0, points: 4, max: 5 });
    expect(partOf(computed, "L3")).toMatchObject({ right: 0, wrong: 0, blank: 5, points: 0, max: 5, served: true });
    // 6 of 15: 16 of 40, below the minimum of 24.
    expect(skillOf(computed, "L")).toMatchObject({ raw: 6, rawMax: 15, sat: true });
    expect(skillOf(computed, "L").score).toBeCloseTo(16, 9);
    expect(computed.teil).toMatchObject({ outcome: "FAIL", band: null });
  });

  it("leaves a part with no set out of the maximum and lists it as missing", () => {
    const responses = [response("l1", "L", tf("L1"), { tfng: { s1: "R", s2: "F", s3: "R", s4: "F", s5: "R" } }, 1), response("l2", "L", match("L2"), null, 0)];
    const computed = buildTeilComputed(input(["L"], { responses }));
    expect(computed.teil!.missingParts).toEqual(["L3"]);
    expect(skillOf(computed, "L")).toMatchObject({ raw: 5, rawMax: 10 });
    expect(partOf(computed, "L3")).toMatchObject({ served: false, points: null });
  });

  it("uses the served units for the maximum, not the template's count (D7)", () => {
    const responses = [response("h1", "H", mc3("H1"), { choiceIds: ["a"] }, 1), response("h2", "H", short("H2"), { text: "Bahnhofstraße" }, 1), response("h3", "H", mc3("H3"), { choiceIds: ["a"] }, 1)];
    const computed = buildTeilComputed(input(["H"], { responses }));
    expect(skillOf(computed, "H")).toMatchObject({ raw: 3, rawMax: 3, score: 40 });
    expect(computed.teil).toMatchObject({ outcome: "PASS", band: "SEHR_GUT" });
    // Objective modules need no teacher entry.
    expect(computed.skills).toEqual({});
    expect(computed.status).toBe("READY");
  });
});

describe("a drawn set served with its partner (a split official task, partner.ts)", () => {
  /** One clip's true/false statement, as B1 Hören 1 asks it. */
  const statement = (part: string, right: "R" | "F") =>
    ({
      ...base,
      section: "LISTENING",
      type: "TRUE_FALSE_NG",
      prompt: "Richtig oder falsch?",
      content: { kind: "TFNG", twoWay: true, statements: [{ id: "s", text: "Aussage" }] },
      key: { kind: "TFNG", answers: { s: right } },
      teil: tag(part, "TF"),
    }) as ItemSnapshot;
  const at = (level: "B1" | "B2" | "C1", responses: TeilResponseView[]) =>
    buildTeilComputed({ teil: freezeTeil("VERIFICATION", level, ["H"]), runs: [run("H")], responses, gradings: [], acceptances: {}, skillOverrides: null, ended: true });
  /** Five clips, each with a true/false statement and a choice question; `rightTf` and `rightMc` of them answered right. */
  const fiveClips = (part: string, rightTf: number, rightMc: number) => [
    ...[0, 1, 2, 3, 4].map((i) => response(`tf${i}`, "H", statement(part, "R"), { tfng: { s: i < rightTf ? "R" : "F" } }, i < rightTf ? 1 : 0)),
    ...[0, 1, 2, 3, 4].map((i) => response(`mc${i}`, "H", mc3(part), { choiceIds: [i < rightMc ? "a" : "b"] }, i < rightMc ? 1 : 0)),
  ];

  it("keeps the template's maximum when the pair holds more: B1 Hören 1 (5 true/false) with its 5 choice questions is worth 5, each unit half a point", () => {
    const computed = at("B1", fiveClips("H1", 4, 3));
    expect(partOf(computed, "H1")).toMatchObject({ served: true, right: 7, wrong: 3, blank: 0, units: 10, points: 3.5, max: 5, pct: 70 });
    expect(skillOf(computed, "H")).toMatchObject({ raw: 3.5, rawMax: 5 });
    // The same half alone: what it was before.
    const alone = at("B1", fiveClips("H1", 4, 3).slice(0, 5));
    expect(partOf(alone, "H1")).toMatchObject({ units: 5, right: 4, points: 4, max: 5 });
  });

  it("counts the partner in full when the pair is what the template asks: B2 Hören 2 (10 choice questions) is the 5 choice and 5 true/false questions", () => {
    // Here the choice half is drawn (the part's format) and the true/false half rides along.
    const responses = [
      ...[0, 1, 2, 3, 4].map((i) => response(`mc${i}`, "H", mc3("H2"), { choiceIds: [i < 4 ? "a" : "b"] }, i < 4 ? 1 : 0)),
      ...[0, 1, 2, 3, 4].map((i) => response(`tf${i}`, "H", statement("H2", "R"), { tfng: { s: i < 2 ? "R" : "F" } }, i < 2 ? 1 : 0)),
    ];
    const computed = at("B2", responses);
    expect(partOf(computed, "H2")).toMatchObject({ units: 10, right: 6, points: 6, max: 10 });
    // Without the partner the choice half alone stands at its own 5 (D7).
    expect(partOf(at("B2", responses.slice(0, 5)), "H2")).toMatchObject({ units: 5, right: 4, points: 4, max: 5 });
  });

  it("weighs the listed short answers at the scaled unit when it decides whether they matter", () => {
    // C1 Hören 3 (template 16: 10 short answers + 6 choice): a set of 10 short answers and its true/false partner of
    // 10 statements count 16 for 20 units, 0.8 a unit. Ten wrong typed answers, 3 or 4 statements right.
    const shortRows = (n: number) => Array.from({ length: n }, (_, i) => response(`sh${i}`, "H", short("H3"), { text: "falsch" }, 0));
    const tfRows = (right: number) => [
      response("t1", "H", tf("H3"), { tfng: { s1: right >= 1 ? "R" : "F", s2: right >= 2 ? "F" : "R", s3: right >= 3 ? "R" : "F", s4: right >= 4 ? "F" : "R", s5: "F" } }, null),
      response("t2", "H", tf("H3"), null, 0),
    ];
    const three = at("C1", [...shortRows(10), ...tfRows(3)]);
    expect(partOf(three, "H3")).toMatchObject({ units: 20, right: 3, max: 16, unmatchedShort: 10 });
    expect(partOf(three, "H3").points).toBeCloseTo(2.4, 9);
    // 13 of 20 right would be 10.4 of 16: 26 of 40, still below the 28 the total needs. A full point per answer would
    // have said 12.4 (31 of 40) and kept finalize waiting for nothing.
    expect(three.teil).toMatchObject({ outcome: "FAIL", shortCheck: { unmatched: 10, decisive: false } });
    const four = at("C1", [...shortRows(10), ...tfRows(4)]);
    // 14 of 20 right is 11.2 of 16: exactly 28 of 40, a pass.
    expect(four.teil).toMatchObject({ outcome: "FAIL", shortCheck: { unmatched: 10, decisive: true } });
  });
});

describe("countedUnits", () => {
  it("is the served units without a partner, above or below the template (D7)", () => {
    expect(countedUnits(5, 0, 5)).toBe(5);
    expect(countedUnits(6, 0, 5)).toBe(6);
    expect(countedUnits(3, 0, 5)).toBe(3);
  });

  it("lets a partner fill the part up to the template, never beyond it", () => {
    expect(countedUnits(10, 5, 5)).toBe(5);
    expect(countedUnits(10, 5, 10)).toBe(10);
    expect(countedUnits(10, 5, 8)).toBe(8);
    expect(countedUnits(12, 6, 5)).toBe(6);
  });
});

describe("writing and speaking", () => {
  it("counts a writing task the AI proposed: decider AI, points counted, awaiting the teacher's review", () => {
    const responses = [response("f", "W", form, FORM_4_OF_5, 0.8), response("w", "W", writingTask, { text: "Hallo Tom, ich komme gern." }, null)];
    const computed = buildTeilComputed(input(["W"], { responses, gradings: [graded("w", "AI_PROPOSED", proposal("W_TEXT", W_ALL_4))] }));
    expect(partOf(computed, "W2")).toMatchObject({ kind: "PRODUCTIVE", served: true, points: 40, max: 40 });
    expect(partOf(computed, "W2").criteria).toEqual([
      { id: "task_content", band: 4, points: 12, max: 12 },
      { id: "coherence", band: 4, points: 8, max: 8 },
      { id: "lexis", band: 4, points: 8, max: 8 },
      { id: "grammar", band: 4, points: 8, max: 8 },
      { id: "register", band: 4, points: 4, max: 4 },
    ]);
    // 8 + 40 of 50.
    expect(skillOf(computed, "W")).toMatchObject({ raw: 48, rawMax: 50, score: 48, pending: false });
    expect(computed.skills.WRITING).toEqual({ level: null, decider: "AI", pending: false, insufficient: false });
    expect(computed.status).toBe("AWAITING_REVIEW");
    expect(computed).toMatchObject({ overall: null, pooled: null, verification: null, placement: null });
  });

  it("stands at the teacher's bands once confirmed or changed", () => {
    const responses = [response("f", "W", form, FORM_4_OF_5, 0.8), response("w", "W", writingTask, { text: "Hallo Tom." }, null)];
    const teacher = { task_content: 2, coherence: 2, lexis: 2, grammar: 2, register: 2 };
    const computed = buildTeilComputed(input(["W"], { responses, gradings: [graded("w", "OVERRIDDEN", proposal("W_TEXT", W_ALL_4), teacher)] }));
    expect(partOf(computed, "W2").points).toBe(20);
    expect(computed.skills.WRITING?.decider).toBe("TEACHER");
    expect(computed.status).toBe("READY");
  });

  it("keeps speaking pending while intelligibility, a teacher-only band, is not set; the deferred dialogue stays out", () => {
    const responses = [response("s1", "S", speakingTask("S1"), { mediaAssetId: "m1" }, null), response("s2", "S", speakingTask("S2"), { mediaAssetId: "m2" }, null)];
    const gradings = [graded("s1", "AI_PROPOSED", proposal("S_MONOLOGUE", S_BANDS(null))), graded("s2", "AI_PROPOSED", proposal("S_MONOLOGUE", S_BANDS(null)))];
    const computed = buildTeilComputed(input(["S"], { responses, gradings }));
    expect(skillOf(computed, "S")).toMatchObject({ pending: true, raw: null, score: null, rawMax: 25 });
    expect(computed.teil).toMatchObject({ pending: true, outcome: null, total: null, deferredParts: ["S3"] });
    expect(partOf(computed, "S3")).toMatchObject({ deferred: true, served: false });
    // The proposal is there: the teacher's move, not the AI's.
    expect(computed.skills.SPEAKING).toEqual({ level: null, decider: "AI", pending: false, insufficient: false });
    expect(computed.status).toBe("AWAITING_REVIEW");

    const set = [graded("s1", "OVERRIDDEN", proposal("S_MONOLOGUE", S_BANDS(null)), S_BANDS(4) as Record<string, number>), graded("s2", "CONFIRMED", null, S_BANDS(2) as Record<string, number>)];
    const decided = buildTeilComputed(input(["S"], { responses, gradings: set }));
    // S1 all 4 = 10; S2 4,4,4,4,2 = 15 - 2.25 / 2 = 13.875; 23.875 of 25.
    expect(skillOf(decided, "S").raw).toBeCloseTo(23.875, 9);
    expect(decided.skills.SPEAKING?.decider).toBe("TEACHER");
  });

  it("never turns a failed AI call into a zero: the task has no points and the result waits", () => {
    const responses = [response("s1", "S", speakingTask("S1"), { mediaAssetId: "m1" }, null), response("s2", "S", speakingTask("S2"), { mediaAssetId: "m2" }, null)];
    const gradings = [graded("s1", "AI_FAILED", null), graded("s2", "AI_PROPOSED", proposal("S_MONOLOGUE", S_BANDS(null)))];
    const computed = buildTeilComputed(input(["S"], { responses, gradings }));
    expect(partOf(computed, "S1").points).toBeNull();
    expect(computed.skills.SPEAKING).toMatchObject({ decider: null, pending: true });
    expect(computed.status).toBe("AWAITING_GRADING");
    expect(computed.teil!.outcome).toBeNull();
  });

  it("gives a module sat without a writing task (the form alone) no teacher entry", () => {
    const computed = buildTeilComputed(input(["W"], { responses: [response("f", "W", form, FORM_4_OF_5, 0.8)] }));
    expect(computed.teil!.missingParts).toEqual(["W2"]);
    expect(skillOf(computed, "W")).toMatchObject({ raw: 8, rawMax: 10, score: 40 });
    expect(computed.skills.WRITING).toBeUndefined();
  });
});

describe("modules and closing", () => {
  const listening = [response("h1", "H", mc3("H1"), { choiceIds: ["a"] }, 1), response("h3", "H", mc3("H3"), { choiceIds: ["a"] }, 1)];

  it("leaves the result open when an invited module was never sat, with no teacher entry for it", () => {
    const computed = buildTeilComputed(input(["H", "W"], { runs: [run("H")], responses: listening }));
    expect(computed.teil).toMatchObject({ open: true, outcome: null, notSat: ["W"] });
    expect(computed.skills.WRITING).toBeUndefined();
    expect(computed.status).toBe("AWAITING_REVIEW");
  });

  it("is still running while the attempt goes on", () => {
    const computed = buildTeilComputed(input(["H", "W"], { runs: [run("H")], responses: listening, ended: false }));
    expect(computed.teil).toMatchObject({ open: false, outcome: null, notSat: [] });
    expect(computed.skills.WRITING).toMatchObject({ decider: null, pending: true });
  });

  it("counts a module the system skipped as not sat", () => {
    const computed = buildTeilComputed(input(["H", "W"], { runs: [run("H"), run("W", { completion: "SKIPPED" })], responses: listening }));
    expect(computed.teil).toMatchObject({ open: true, notSat: ["W"] });
  });

  it("decides on the sat modules once the teacher closes the result as partial, and fails it when closed as not passed", () => {
    const partial = { [TEIL_CLOSE_KEY]: teilCloseEntry({ as: "PARTIAL", reason: "Zweite Sitzung nicht angetreten", userId: "t-1" }) };
    const closed = buildTeilComputed(input(["H", "W"], { runs: [run("H")], responses: listening, skillOverrides: partial }));
    expect(closed.teil).toMatchObject({ open: false, closedAs: "PARTIAL", max: 40, outcome: "PASS", band: "SEHR_GUT" });
    expect(closed.status).toBe("READY");

    const failed = { [TEIL_CLOSE_KEY]: teilCloseEntry({ as: "NOT_PASSED", reason: "Abgebrochen", userId: "t-1" }) };
    const notPassed = buildTeilComputed(input(["H", "W"], { runs: [run("H")], responses: listening, skillOverrides: failed }));
    expect(notPassed.teil).toMatchObject({ outcome: "FAIL", closedAs: "NOT_PASSED", reasons: [{ code: "NOT_SAT", skills: ["W"] }] });
  });
});

describe("the short answer check", () => {
  /** Hören with 7 served units (A1 H1 MC3 x3, H2 SHORT x2, H3 MC3 x2): a pass needs 5 right (28 of 40). */
  const hoeren = (rightMc: number, shortAnswer: string) => {
    const mcRows = Array.from({ length: 5 }, (_, i) =>
      response(`mc${i}`, "H", mc3(i < 3 ? "H1" : "H3"), { choiceIds: [i < rightMc ? "a" : "b"] }, i < rightMc ? 1 : 0),
    );
    const shortRows = [response("sh1", "H", short("H2"), { text: shortAnswer }, 0), response("sh2", "H", short("H2"), null, 0)];
    return [...mcRows, ...shortRows];
  };

  it("is decisive when counting the listed answer right would pass the exam", () => {
    const computed = buildTeilComputed(input(["H"], { responses: hoeren(4, "Bahnhofstrasse 5") }));
    expect(computed.teil!.outcome).toBe("FAIL");
    expect(computed.teil!.shortCheck).toEqual({ unmatched: 1, decisive: true, checked: false });
    expect(partOf(computed, "H2")).toMatchObject({ right: 0, wrong: 1, blank: 1, unmatchedShort: 1 });
    expect(computed.status).toBe("AWAITING_REVIEW");
  });

  it("is not decisive when it changes neither outcome nor band", () => {
    const computed = buildTeilComputed(input(["H"], { responses: hoeren(2, "Bahnhofstrasse 5") }));
    expect(computed.teil!.outcome).toBe("FAIL");
    expect(computed.teil!.shortCheck).toEqual({ unmatched: 1, decisive: false, checked: false });
  });

  it("records that the teacher checked the list", () => {
    const overrides = { [TEIL_SHORT_CHECKED_KEY]: teilShortsCheckedEntry({ userId: "t-1" }) };
    const computed = buildTeilComputed(input(["H"], { responses: hoeren(4, "Bahnhofstrasse 5"), skillOverrides: overrides }));
    expect(computed.teil!.shortCheck).toEqual({ unmatched: 1, decisive: true, checked: true });
  });

  it("lists the answers the teacher's accept button offers, and none of a not reached item", () => {
    expect(teilUnmatchedAnswers({ itemSnapshot: short("H2"), answer: { text: " Bahnhof " }, score: 0, notReached: false }, undefined)).toEqual([{ gapId: null, given: "Bahnhof" }]);
    expect(teilUnmatchedAnswers({ itemSnapshot: short("H2"), answer: { text: "Bahnhof" }, score: 0, notReached: false }, { gapIds: [] })).toEqual([]);
    expect(teilUnmatchedAnswers({ itemSnapshot: short("H2"), answer: { text: "Bahnhofstraße" }, score: 1, notReached: false }, undefined)).toEqual([]);
    expect(teilUnmatchedAnswers({ itemSnapshot: form, answer: FORM_4_OF_5, score: 0.8, notReached: false }, undefined)).toEqual([{ gapId: "g4", given: "Malerei" }]);
    expect(teilUnmatchedAnswers({ itemSnapshot: form, answer: FORM_4_OF_5, score: 0.8, notReached: true }, undefined)).toEqual([]);
    expect(teilUnmatchedAnswers({ itemSnapshot: mc3("H1"), answer: { choiceIds: ["b"] }, score: 0, notReached: false }, undefined)).toEqual([]);
  });
});
