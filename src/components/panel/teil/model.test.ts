import { describe, expect, it } from "vitest";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil } from "@/lib/exam/teil/config";
import { teilUnmatchedAnswers } from "@/lib/exam/teil/computed";
import { computeTeilResult, displayScore, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import type { ItemSnapshot } from "@/lib/exam/types";
import { floorTenth, teilPointsText, teilScoreText } from "./numbers";
import { teilChecklistTasks, teilHistory, teilResultView, teilSittingState, unmatchedShortAnswers } from "./model";

/** A hand-made part tally: objective unless criteria are given. */
const part = (p: string, skill: TeilSkill, points: number | null, max: number, over: Partial<TeilPartInput> = {}): TeilPartInput => ({
  part: p,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served: true,
  right: points ?? 0,
  wrong: points === null ? 0 : max - points,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
  ...over,
});

const ALL: TeilSkill[] = ["L", "SB", "H", "W", "S"];
const sat = (skills: TeilSkill[]) => Object.fromEntries(skills.map((s) => [s, "SAT"])) as TeilResultInput["states"];

/** The plan's F3 "blueprint example B1": raw L 20/30, H 24/30, SB 18/24, W 38/50, S 34/50. */
const B1_EXAMPLE: TeilPartInput[] = [
  part("L1", "L", 6, 8),
  part("L2", "L", 7, 10),
  part("L3", "L", 7, 12),
  part("H1", "H", 7, 8),
  part("H2", "H", 8, 10),
  part("H3", "H", 9, 12),
  part("SB1", "SB", 9, 12),
  part("SB2", "SB", 9, 12),
  part("W1", "W", 16, 20),
  part("W2", "W", 15, 20),
  part("W3", "W", 7, 10),
  part("S1", "S", 4, 5),
  part("S2", "S", 14, 20),
  part("S3", "S", 10, 15),
  part("S4", "S", 6, 10),
];

const computedOf = (input: Partial<TeilResultInput> & { parts: TeilPartInput[] }): ComputedResult => ({
  skills: {},
  overall: null,
  pooled: null,
  status: "AWAITING_REVIEW",
  verification: null,
  teil: computeTeilResult({ purpose: "FINAL", level: "B1", modules: ALL, states: sat(ALL), close: null, ended: true, ...input }),
});

const view = (computed: ComputedResult | null, over: Partial<Parameters<typeof teilResultView>[0]> = {}) =>
  teilResultView({ computed, final: false, finalOutcome: null, locale: "de", ...over });

describe("the score helpers floor like displayScore", () => {
  it("never rounds a value up to a threshold", () => {
    for (const n of [0, 23.99999999, 24, 26.666666, 139.96, 139.999, 140, 145.6667, 179.99, 180, 199.95]) expect(floorTenth(n)).toBe(displayScore(n));
    expect(teilScoreText(139.96, "de")).toBe("139,9");
    expect(teilScoreText(145.6667, "en")).toBe("145.6");
    expect(teilScoreText(32, "tr")).toBe("32,0");
    expect(teilPointsText(20, "de")).toBe("20");
    expect(teilPointsText(2.6875, "de")).toBe("2,6");
  });
});

describe("teilResultView: the F3 example (B1, all five modules)", () => {
  const v = view(computedOf({ parts: B1_EXAMPLE }));

  it("leads with the decision and the total out of 200", () => {
    expect(v.headline).toBe("PASS");
    expect(v.headlineKey).toBe("headPASS_BESTANDEN");
    expect(v.band).toBe("BESTANDEN");
    expect(v.total).toBe("145,6");
    expect(v.max).toBe(200);
    expect(v.pct).toBe("72,8");
    expect(v.thresholds).toEqual({ pass: "140", good: "160", veryGood: "180" });
    expect(v.final).toBe(false);
    expect(v.reasons).toEqual([]);
  });

  it("gives every module its raw points, weighted score, minimum and whether it was reached, in L SB H W S order", () => {
    expect(v.skills.map((s) => [s.name, s.raw, s.rawMax, s.score, s.weight, s.minimum, s.reached, s.state])).toEqual([
      ["Lesen", "20", "30", "26,6", 40, 24, true, "SCORED"],
      ["Sprachbausteine", "18", "24", "15,0", 20, 10, true, "SCORED"],
      ["Hören", "24", "30", "32,0", 40, 24, true, "SCORED"],
      ["Schreiben", "38", "50", "38,0", 50, 30, true, "SCORED"],
      ["Sprechen", "34", "50", "34,0", 50, 30, true, "SCORED"],
    ]);
    expect(v.skills.map((s) => s.section)).toEqual(["READING", "GRAMMAR", "LISTENING", "WRITING", "SPEAKING"]);
  });

  it("writes numbers the way the panel language does", () => {
    const en = view(computedOf({ parts: B1_EXAMPLE }), { locale: "en" });
    expect([en.total, en.pct, en.skills[0].score]).toEqual(["145.6", "72.8", "26.6"]);
    const tr = view(computedOf({ parts: B1_EXAMPLE }), { locale: "tr" });
    expect([tr.total, tr.skills[0].score]).toEqual(["145,6", "26,6"]);
  });

  it("names each part in German with its focus in the panel language and its diagnostic", () => {
    const l1 = v.parts.find((p) => p.part === "L1")!;
    expect(l1).toMatchObject({ label: "Lesen 1", focus: "Hauptgedanke, Zusammenfassung", state: "SCORED", right: 6, wrong: 2, points: "6", max: "8", pct: "75,0", feedback: "ADEQUATE", evidence: "PRELIMINARY" });
    expect(view(computedOf({ parts: B1_EXAMPLE }), { locale: "en" }).parts.find((p) => p.part === "L1")!.focus).toBe("Main idea, summary");
    expect(v.parts.find((p) => p.part === "L3")!.evidence).toBe("STRONGER");
  });

  it("recommends the next course for an Abschlusstest and nothing for a verification", () => {
    expect(v.recommendation).toBe("B2.1");
    expect(view(computedOf({ parts: B1_EXAMPLE, purpose: "VERIFICATION" })).recommendation).toBeNull();
  });
});

describe("teilResultView at the thresholds", () => {
  /** One part per module whose maximum equals the module's weight, so raw = score. */
  const at = (l: number, sb: number, h: number, w: number, s: number) => [part("L1", "L", l, 40), part("SB1", "SB", sb, 20), part("H1", "H", h, 40), part("W1", "W", w, 50), part("S1", "S", s, 50)];

  it("139.96 fails, reads 139,9 and never 140,0", () => {
    const v = view(computedOf({ parts: at(28, 14, 28, 34.96, 35) }));
    expect(v.headline).toBe("FAIL");
    expect(v.headlineKey).toBe("headFAIL");
    expect(v.total).toBe("139,9");
    expect(JSON.stringify(v)).not.toContain("140,0");
    expect(v.reasons).toEqual([{ code: "BELOW_TOTAL", total: "139,9", need: "140" }]);
  });

  it("exactly 140 passes", () => {
    const v = view(computedOf({ parts: at(28, 14, 28, 35, 35) }));
    expect([v.headline, v.total, v.band]).toEqual(["PASS", "140,0", "BESTANDEN"]);
  });

  it("names the bands and a skill below its minimum", () => {
    expect(view(computedOf({ parts: at(32, 16, 32, 40, 40) })).headlineKey).toBe("headPASS_GUT");
    expect(view(computedOf({ parts: at(36, 18, 36, 45, 45) })).headlineKey).toBe("headPASS_SEHR_GUT");
    const low = view(computedOf({ parts: at(40, 20, 40, 50, 29.9) }));
    expect(low.headline).toBe("FAIL");
    expect(low.band).toBeNull();
    expect(low.reasons).toEqual([{ code: "BELOW_MINIMUM", skill: "S", module: "Sprechen", score: "29,9", minimum: 30 }]);
    expect(low.skills.find((s) => s.skill === "S")!.reached).toBe(false);
    expect(low.focus).toEqual(["S"]);
    expect(low.recommendation).toBe("B1.2");
  });
});

describe("teilResultView: open, closed, pending, running", () => {
  const firstSitting = B1_EXAMPLE.map((p) => (p.skill === "W" || p.skill === "S" ? { ...p, served: false, points: null } : p));

  it("an attempt that ended with W and S never sat is open, with no outcome", () => {
    const v = view(computedOf({ parts: firstSitting, states: sat(["L", "SB", "H"]) }));
    expect(v.headline).toBe("OPEN");
    expect(v.headlineKey).toBe("headOPEN");
    expect(v.open).toBe(true);
    expect(v.notSat).toEqual(["W", "S"]);
    // The modules sat are scored, so the teacher sees what closing it as partial would count (73.6 of 100).
    expect([v.total, v.max, v.band]).toEqual(["73,6", 100, null]);
    expect(v.skills.map((s) => s.state)).toEqual(["SCORED", "SCORED", "SCORED", "NOT_SAT", "NOT_SAT"]);
    expect(v.parts.find((p) => p.part === "W1")!.state).toBe("NOT_SAT");
  });

  it("closed as partial: the rule over the modules sat, max 100", () => {
    const v = view(computedOf({ parts: firstSitting, states: sat(["L", "SB", "H"]), close: "PARTIAL" }));
    expect(v.open).toBe(false);
    expect(v.closedAs).toBe("PARTIAL");
    expect(v.max).toBe(100);
    expect(v.counted).toEqual(["L", "SB", "H"]);
    expect(v.headline).toBe("PASS");
    expect(v.thresholds).toEqual({ pass: "70", good: "80", veryGood: "90" });
  });

  it("closed as not passed: FAIL with the modules not sat", () => {
    const v = view(computedOf({ parts: firstSitting, states: sat(["L", "SB", "H"]), close: "NOT_PASSED" }));
    expect(v.headline).toBe("FAIL");
    expect(v.reasons).toEqual([{ code: "NOT_SAT", modules: "Schreiben, Sprechen" }]);
    expect(v.recommendation).toBeNull();
  });

  it("a speaking task without its bands keeps the result pending", () => {
    const parts = B1_EXAMPLE.map((p) => (p.part === "S2" ? { ...p, points: null } : p));
    const v = view(computedOf({ parts }));
    expect(v.headline).toBe("PENDING");
    expect(v.total).toBeNull();
    expect(v.skills.find((s) => s.skill === "S")!.state).toBe("PENDING");
    expect(v.parts.find((p) => p.part === "S2")!.state).toBe("PENDING");
  });

  it("while modules are still to be sat it says so, and names a waiting second sitting", () => {
    const running = computedOf({ parts: firstSitting, states: sat(["L", "SB", "H"]), ended: false });
    expect(view(running).headline).toBe("RUNNING");
    expect(view(running, { sitting2Awaited: true }).headlineKey).toBe("headSITTING2");
  });

  it("without any computed result the frozen config gives the module rows", () => {
    // Invited without B2 dialogue stock (D10): Sprechen 1, 3 and 4 are frozen deferred.
    const config = freezeTeil("FINAL", "B2", ["S", "L"], { defer: ["S1", "S3", "S4"] });
    const v = view(null, { config });
    expect(v.headline).toBe("RUNNING");
    expect(v.skills.map((s) => [s.name, s.rawMax, s.state])).toEqual([
      ["Lesen", "29", "RUNNING"],
      ["Sprechen", "15", "RUNNING"],
    ]);
    expect(v.omittedParts).toEqual(["Sprechen 1", "Sprechen 3", "Sprechen 4"]);
  });

  it("the frozen outcome wins once final", () => {
    const v = view(computedOf({ parts: B1_EXAMPLE }), { final: true, finalOutcome: "PASS" });
    expect([v.headline, v.final]).toEqual(["PASS", true]);
  });

  it("lists deferred and missing parts by their German label", () => {
    const parts = [...B1_EXAMPLE.filter((p) => p.part !== "S3" && p.part !== "S4"), part("S3", "S", null, 15, { deferred: true }), part("S4", "S", null, 10, { deferred: true })].map((p) =>
      p.part === "L2" ? { ...p, served: false, points: null } : p,
    );
    const v = view(computedOf({ parts }));
    expect(v.omittedParts).toEqual(["Sprechen 3", "Sprechen 4"]);
    expect(v.missingParts).toEqual(["Lesen 2"]);
    expect(v.parts.find((p) => p.part === "L2")!.state).toBe("MISSING");
    expect(v.parts.some((p) => p.part === "S3")).toBe(false);
  });
});

describe("teilSittingState", () => {
  const b2 = freezeTeil("FINAL", "B2", ALL);
  const at = new Date("2026-12-04T09:00:00Z");
  const run = (section: string, started: boolean, submitted: boolean) => ({ section, startedAt: started ? at : null, submittedAt: submitted ? at : null });

  it("awaits sitting 2 once L, SB and H are handed in and W, S have not started", () => {
    const runs = [run("READING", true, true), run("GRAMMAR", true, true), run("LISTENING", true, true)];
    expect(teilSittingState({ teil: b2, runs, ended: false })).toEqual({ awaiting: true, waiting: ["W", "S"], running: false });
  });

  it("does not while a sitting-1 module runs, after W started, at one sitting or once ended", () => {
    expect(teilSittingState({ teil: b2, runs: [run("READING", true, true), run("GRAMMAR", true, true), run("LISTENING", true, false)], ended: false })).toEqual({ awaiting: false, waiting: [], running: true });
    const started = [run("READING", true, true), run("GRAMMAR", true, true), run("LISTENING", true, true), run("WRITING", true, false)];
    expect(teilSittingState({ teil: b2, runs: started, ended: false }).awaiting).toBe(false);
    expect(teilSittingState({ teil: freezeTeil("FINAL", "B1", ALL), runs: [run("READING", true, true), run("GRAMMAR", true, true), run("LISTENING", true, true)], ended: false }).awaiting).toBe(false);
    expect(teilSittingState({ teil: b2, runs: [run("READING", true, true), run("GRAMMAR", true, true), run("LISTENING", true, true)], ended: true }).awaiting).toBe(false);
  });
});

describe("teilChecklistTasks", () => {
  it("counts a task decided only once a teacher stored its bands", () => {
    const runs = [{ id: "rw", section: "WRITING" }, { id: "rs", section: "SPEAKING" }];
    const responses = [{ id: "w1", sectionRunId: "rw" }, { id: "s1", sectionRunId: "rs" }, { id: "s2", sectionRunId: "rs" }];
    const gradings = [
      { id: "g1", itemResponseId: "w1", status: "CONFIRMED" as const, teilBands: { bands: { task_content: 3 } } },
      { id: "g2", itemResponseId: "s1", status: "AI_PROPOSED" as const, teilBands: null },
      { id: "g3", itemResponseId: "s2", status: "OVERRIDDEN" as const, teilBands: null },
    ];
    expect(teilChecklistTasks(["READING", "WRITING", "SPEAKING"], responses, runs, gradings)).toEqual({
      WRITING: [{ id: "w1", status: "CONFIRMED", decided: true }],
      SPEAKING: [
        { id: "s1", status: "AI_PROPOSED", decided: false },
        { id: "s2", status: "OVERRIDDEN", decided: false },
      ],
    });
  });
});

describe("unmatchedShortAnswers", () => {
  const snapshot = (format: string, type = "SHORT_TEXT"): ItemSnapshot => ({ type, teil: { part: "H3", format } } as unknown as ItemSnapshot);
  const r = (id: string, sequence: number, text: string, score: number, format = "SHORT", type = "SHORT_TEXT") => ({ id, sequence, answer: { text }, score, itemSnapshot: snapshot(format, type) });

  it("lists typed short answers the key did not take and nobody accepted", () => {
    const rows = [r("a", 3, "Bahnhof ", 0), r("b", 1, "Rathaus", 0), r("c", 2, "Markt", 1), r("d", 4, "", 0), r("e", 5, "Post", 0), r("f", 6, "x", 0, "MC3", "SINGLE_CHOICE")];
    expect(unmatchedShortAnswers(rows, { e: { gapIds: [] } })).toEqual([
      { responseId: "b", gapId: null, part: "H3", label: "Hören 3", text: "Rathaus", sequence: 1 },
      { responseId: "a", gapId: null, part: "H3", label: "Hören 3", text: "Bahnhof", sequence: 3 },
    ]);
  });

  it("lists a form's typed fields the key did not take, field by field, exactly as P2 counts them (teilUnmatchedAnswers)", () => {
    const formSnapshot = {
      type: "GAP_FILL",
      skillTag: "writing.form",
      teil: { part: "W1", format: "FORM" },
      content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }, { id: "g3" }] },
      key: { kind: "GAP", answers: { g1: ["Anna"], g2: ["Berlin"], g3: ["12"] } },
    } as unknown as ItemSnapshot;
    const formRow = { id: "w", sequence: 1, answer: { gaps: { g1: "Anna", g2: "Berlinn", g3: "zwölf" } }, score: 1 / 3, itemSnapshot: formSnapshot };
    const listed = unmatchedShortAnswers([formRow], {});
    expect(listed).toEqual([
      { responseId: "w", gapId: "g2", part: "W1", label: "Schreiben 1", text: "Berlinn", sequence: 1 },
      { responseId: "w", gapId: "g3", part: "W1", label: "Schreiben 1", text: "zwölf", sequence: 1 },
    ]);
    expect(listed.length).toBe(teilUnmatchedAnswers({ ...formRow, notReached: false }, undefined).length);
    // An accepted field leaves the list; a not reached item lists nothing.
    expect(unmatchedShortAnswers([formRow], { w: { gapIds: ["g2"] } }).map((x) => x.gapId)).toEqual(["g3"]);
    expect(unmatchedShortAnswers([{ ...formRow, notReached: true }], {})).toEqual([]);
  });
});

describe("teilHistory", () => {
  it("words band changes, the closing and the short-answer check, newest first", () => {
    const at = (m: number) => new Date(Date.UTC(2026, 11, 4, 10, m));
    const h = teilHistory(
      [{ gradingId: "g1", at: at(1), changedBy: "u1", before: { points: 12 }, after: { points: 14.5 }, reason: "Inhalt fehlt" }],
      [
        { at: at(2), changedBy: "u1", field: "teil_close", before: null, after: "PARTIAL", reason: "krank" },
        { at: at(3), changedBy: "u2", field: "teil_shorts_checked", before: null, after: true, reason: null },
        { at: at(4), changedBy: "u2", field: "finalize", before: null, after: true, reason: null },
      ],
      (id) => (id === "g1" ? "W2" : null),
    );
    expect(h.map((e) => e.kind)).toEqual(["other", "shorts", "close", "bands"]);
    expect(h[2]).toMatchObject({ as: "PARTIAL", reason: "krank" });
    expect(h[3]).toMatchObject({ part: "W2", from: 12, to: 14.5 });
  });
});
