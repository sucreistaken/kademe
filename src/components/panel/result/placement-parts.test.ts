import { describe, expect, it } from "vitest";
import { managerT } from "@/i18n/manager";
import type { ItemSnapshot } from "@/lib/exam/types";
import { placementCapNote, placementCardLabel, placementPartRows, placementPartsLine } from "./placement-parts";

/* Invented content only. */

const tag = { setId: "s1", setKey: "k1", source: "PUBLISHER" as const, title: "T", instruction: "I", order: 1, part: "L1", format: "MATCH" as const };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `l${i + 1}`);

function matching(rows: number, over: Partial<ItemSnapshot> = {}): ItemSnapshot {
  const left = ids(rows).map((id) => ({ id, text: `Text ${id}` }));
  const right = ids(rows).map((id) => ({ id: `r${id}`, text: `Anzeige ${id}` }));
  return {
    id: "i",
    section: "READING",
    level: "B1",
    difficulty: 0,
    type: "MATCHING",
    skillTag: "x",
    stimulusId: null,
    orderInStimulus: 0,
    prompt: "p",
    content: { kind: "MATCHING", left, right },
    key: { kind: "MATCHING", pairs: Object.fromEntries(ids(rows).map((id) => [id, `r${id}`])) },
    rubric: null,
    points: 1,
    stimulus: null,
    teil: tag,
    ...over,
  } as ItemSnapshot;
}

/** First `right` rows answered right, the rest wrong. */
const answered = (rows: number, right: number) => ({ matches: Object.fromEntries(ids(rows).map((id, i) => [id, i < right ? `r${id}` : "rwrong"])) });

const response = (snapshot: ItemSnapshot, right: number, rows: number, id = "r") => ({ id, itemSnapshot: snapshot, answer: answered(rows, right), score: right / rows, notReached: false });

describe("placementCardLabel", () => {
  it("labels a Teil-tagged item with its level and official part", () => {
    expect(placementCardLabel(matching(2))).toBe("B1 · Lesen 1");
    expect(placementCardLabel(matching(2, { section: "LISTENING", level: "A2", teil: { ...tag, part: "H2" } }))).toBe("A2 · Hören 2");
    expect(placementCardLabel(matching(2, { level: "C1", teil: { ...tag, part: "SB1" } }))).toBe("C1 · Sprachbausteine 1");
  });
  it("is null for an item without a Teil tag", () => {
    expect(placementCardLabel(matching(2, { teil: undefined }))).toBeNull();
  });
});

describe("placementPartRows", () => {
  it("one 8-row matching item with 6 right: READING, B1, L1, Lesen 1, 6 of 8", () => {
    expect(placementPartRows([response(matching(8), 6, 8)])).toEqual([{ section: "READING", level: "B1", part: "L1", label: "Lesen 1", right: 6, units: 8 }]);
  });
  it("two items of the same part add up; parts of two levels stay apart in order of service", () => {
    const rows = placementPartRows([
      response(matching(4, { level: "A2", teil: { ...tag, part: "L2" } }), 3, 4, "a"),
      response(matching(4, { level: "A2", teil: { ...tag, part: "L2" } }), 1, 4, "b"),
      response(matching(8), 5, 8, "c"),
    ]);
    expect(rows).toEqual([
      { section: "READING", level: "A2", part: "L2", label: "Lesen 2", right: 4, units: 8 },
      { section: "READING", level: "B1", part: "L1", label: "Lesen 1", right: 5, units: 8 },
    ]);
  });
  it("an item the candidate never reached adds no units", () => {
    const r = { ...response(matching(8), 0, 8), answer: null, notReached: true };
    expect(placementPartRows([r, response(matching(8), 2, 8, "x")])).toMatchObject([{ right: 2, units: 8 }]);
  });
  it("responses without a Teil tag give nothing (every other exam, an old placement)", () => {
    expect(placementPartRows([response(matching(8, { teil: undefined }), 6, 8)])).toEqual([]);
    expect(placementPartRows([])).toEqual([]);
  });
});

describe("placementPartsLine", () => {
  it("lists the parts of one section with right / units", () => {
    const rows = [
      ...placementPartRows([response(matching(8, { level: "A2", teil: { ...tag, part: "L2" } }), 6, 8, "a"), response(matching(8), 3, 8, "b")]),
      ...placementPartRows([response(matching(8, { section: "LISTENING", teil: { ...tag, part: "H2" } }), 4, 8, "c")]),
    ];
    expect(placementPartsLine(rows, "READING")).toBe("A2 Lesen 2 6/8, B1 Lesen 1 3/8");
    expect(placementPartsLine(rows, "LISTENING")).toBe("B1 Hören 2 4/8");
    expect(placementPartsLine(rows, "GRAMMAR")).toBe("");
  });
});

describe("placementCapNote", () => {
  it("is shown in tr, en and de when the cap was applied, and only then", () => {
    expect(placementCapNote({ cappedAtC1: true }, managerT("tr"))).toBe("Teil yerleştirmesi C1'e kadar ölçer");
    expect(placementCapNote({ cappedAtC1: true }, managerT("en"))).toBe("Teil placement measures up to C1");
    expect(placementCapNote({ cappedAtC1: true }, managerT("de"))).toBe("Die Teil-Einstufung misst bis C1");
    expect(placementCapNote({}, managerT("en"))).toBeNull();
    expect(placementCapNote(null, managerT("en"))).toBeNull();
  });
});
