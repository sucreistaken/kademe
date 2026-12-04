import { describe, expect, it } from "vitest";
import type { DialogKey, ItemAnswer } from "../types";
import {
  chooseDialogLine,
  dialogExchange,
  dialogExtraSeconds,
  dialogLine,
  dialogRuleMatches,
  dialogShape,
  DIALOG_TURN_OVERHEAD_SECONDS,
  isDialogPart,
  normalizeDialogText,
  TEIL_DIALOG_SHAPES,
} from "./dialog";
import { TEIL_TEMPLATE } from "./template";

/** The plan's shapes table (D8): turns, preparation, seconds per turn, branching, line words, follow-up of. */
const TABLE: Array<[string, number, number, number, boolean, number, number, string | null]> = [
  ["A1:S3", 4, 30, 25, true, 3, 18, null],
  ["A2:S3", 5, 60, 30, true, 4, 25, null],
  ["B1:S3", 5, 60, 40, true, 5, 35, null],
  ["B1:S4", 3, 15, 40, false, 5, 40, "S2"],
  ["B2:S1", 3, 45, 40, true, 6, 40, null],
  ["B2:S3", 5, 90, 50, true, 8, 45, null],
  ["B2:S4", 3, 15, 45, false, 6, 40, "S2"],
  ["C1:S1", 3, 45, 40, true, 8, 50, null],
  ["C1:S4", 5, 90, 60, true, 8, 55, null],
];

const key = (over: Partial<DialogKey> = {}): DialogKey => ({
  kind: "DIALOG",
  voice: "C",
  turns: [
    { line: { say: "Hallo, wollen wir am Samstag ins Kino gehen?" } },
    { line: { say: "Gut, um wie viel Uhr treffen wir uns?" }, alt: { line: { say: "Schade. Hast du am Sonntag Zeit?" }, when: { any: ["keine zeit", "keine lust"], none: ["nicht keine zeit"] } } },
    { line: { say: "Super, dann bis Samstag. Was machen wir danach?" } },
  ],
  ...over,
});

describe("TEIL_DIALOG_SHAPES", () => {
  it("equal the plan's table", () => {
    expect(Object.keys(TEIL_DIALOG_SHAPES)).toEqual(TABLE.map((r) => r[0]));
    for (const [id, turns, thinkSeconds, answerSeconds, branching, min, max, followUpOf] of TABLE) {
      expect(TEIL_DIALOG_SHAPES[id], id).toEqual({ turns, thinkSeconds, answerSeconds, branching, lineWords: { min, max }, followUpOf });
    }
  });

  it("every DIALOG part of the template has a shape, and no other part", () => {
    const dialogParts = TEIL_TEMPLATE.filter(isDialogPart).map((p) => `${p.level}:${p.id}`);
    expect(dialogParts).toEqual(Object.keys(TEIL_DIALOG_SHAPES));
    for (const p of TEIL_TEMPLATE) expect(dialogShape(p.level, p.id) !== null, `${p.level} ${p.id}`).toBe(isDialogPart(p));
    expect(TEIL_TEMPLATE.filter((p) => p.components.some((c) => c.format === "DIALOG")).every(isDialogPart)).toBe(true);
  });

  it("every shape fits its part's template minutes with lines of average length (D12)", () => {
    for (const p of TEIL_TEMPLATE.filter(isDialogPart)) {
      const s = dialogShape(p.level, p.id)!;
      const average = (s.lineWords.min + s.lineWords.max) / 2;
      const seconds = s.thinkSeconds + s.turns * s.answerSeconds + s.turns * (average / 2.5) + s.turns * DIALOG_TURN_OVERHEAD_SECONDS;
      expect(seconds, `${p.level} ${p.id}`).toBeLessThanOrEqual(p.minutes * 60);
    }
  });

  it("dialogShape is null for a part that is no dialogue", () => {
    expect(dialogShape("A2", "S1")).toBeNull();
    expect(dialogShape("C2", "S3")).toBeNull();
  });
});

describe("normalizeDialogText", () => {
  it("folds case, umlauts and ß, turns punctuation into one space and pads", () => {
    expect(normalizeDialogText("Nein, Mittwoch geht's ÜBERHAUPT nicht!")).toBe(" nein mittwoch geht s ueberhaupt nicht ");
    expect(normalizeDialogText("Straße  -- Öl")).toBe(" strasse oel ");
    expect(normalizeDialogText("  ... ")).toBe(" ");
  });
});

describe("dialogRuleMatches", () => {
  it("matches whole words only", () => {
    expect(dialogRuleMatches({ any: ["keine zeit"] }, "Ich habe leider keine Zeit.")).toBe(true);
    expect(dialogRuleMatches({ any: ["keine zeit"] }, "Wir haben keinen Zeitplan.")).toBe(false);
  });

  it("a phrase ending in * matches a word prefix", () => {
    expect(dialogRuleMatches({ any: ["teuer*"] }, "Das ist mir zu teuere.")).toBe(true);
    expect(dialogRuleMatches({ any: ["teuer*"] }, "Das ist teuer")).toBe(true);
    expect(dialogRuleMatches({ any: ["teuer*"] }, "Das ist teurer")).toBe(false);
  });

  it("reads phrases and answers the same way (umlauts, ß, case)", () => {
    expect(dialogRuleMatches({ any: ["weiß nicht"] }, "Ich WEISS nicht genau")).toBe(true);
    expect(dialogRuleMatches({ any: ["schön"] }, "Das ist schoen")).toBe(true);
  });

  it("a none phrase vetoes the match", () => {
    const rule = { any: ["schlecht"], none: ["nicht schlecht"] };
    expect(dialogRuleMatches(rule, "Das ist schlecht.")).toBe(true);
    expect(dialogRuleMatches(rule, "Das ist nicht schlecht.")).toBe(false);
  });

  it("an empty rule or a phrase without letters never matches", () => {
    expect(dialogRuleMatches({ any: [] }, "alles")).toBe(false);
    expect(dialogRuleMatches({ any: ["*", " "] }, "alles")).toBe(false);
  });
});

describe("chooseDialogLine and dialogLine", () => {
  const k = key();

  it("plays the default without an answer, without an alternative or without a match", () => {
    expect(chooseDialogLine(k.turns[1], null)).toBe("DEFAULT");
    expect(chooseDialogLine(k.turns[0], "keine Zeit")).toBe("DEFAULT");
    expect(chooseDialogLine(k.turns[1], "Ja, gern!")).toBe("DEFAULT");
  });

  it("plays the alternative when its rule matches", () => {
    expect(chooseDialogLine(k.turns[1], "Am Samstag habe ich keine Zeit.")).toBe("ALT");
  });

  it("returns the chosen line; ALT on a turn without an alternative is the default", () => {
    expect(dialogLine(k, 1, "ALT").say).toBe("Schade. Hast du am Sonntag Zeit?");
    expect(dialogLine(k, 1, "DEFAULT").say).toBe("Gut, um wie viel Uhr treffen wir uns?");
    expect(dialogLine(k, 0, "ALT").say).toBe("Hallo, wollen wir am Samstag ins Kino gehen?");
    expect(() => dialogLine(k, 3, "DEFAULT")).toThrow(RangeError);
  });
});

describe("dialogExtraSeconds", () => {
  it("without audio: the per-turn overhead only", () => {
    expect(dialogExtraSeconds(key())).toBe(3 * DIALOG_TURN_OVERHEAD_SECONDS);
  });

  it("with audio: the longer line per turn, rounded up to whole seconds, plus the overhead", () => {
    const k = key();
    k.turns[0].line.audioMs = 2500;
    k.turns[1].line.audioMs = 3000;
    k.turns[1].alt!.line.audioMs = 4200;
    k.turns[2].line.audioMs = 1100;
    // 2500 + 4200 + 1100 = 7800 ms -> 8 s
    expect(dialogExtraSeconds(k)).toBe(8 + 3 * DIALOG_TURN_OVERHEAD_SECONDS);
  });
});

describe("dialogExchange", () => {
  const k = key();
  const partner = (line: "DEFAULT" | "ALT") => ({ line, reason: "NO_ALT" as const, from: null, ms: 0, at: "2026-12-04T10:00:00Z", serves: 1 });
  const answer: ItemAnswer = {
    turns: [
      { partner: partner("DEFAULT"), mediaAssetId: "m0" },
      { partner: { ...partner("ALT"), reason: "MATCH", from: "TRANSCRIPT" }, text: "Ja, am Sonntag geht es." },
    ],
  };

  it("is incomplete while a recorded turn has no transcript", () => {
    const r = dialogExchange(k, answer, () => null);
    expect(r.complete).toBe(false);
    expect(r.turns[0]).toEqual({ partner: k.turns[0].line.say, line: "DEFAULT", answer: "", typed: false, empty: true, mediaAssetId: "m0", durationMs: 0 });
  });

  it("is complete with every transcript; typed turns and unserved turns need none", () => {
    const r = dialogExchange(k, answer, (id) => (id === "m0" ? { text: "Ja, gern. Am Samstag habe ich keine Zeit.", durationMs: 9000 } : null));
    expect(r.complete).toBe(true);
    expect(r.turns).toEqual([
      { partner: k.turns[0].line.say, line: "DEFAULT", answer: "Ja, gern. Am Samstag habe ich keine Zeit.", typed: false, empty: false, mediaAssetId: "m0", durationMs: 9000 },
      { partner: "Schade. Hast du am Sonntag Zeit?", line: "ALT", answer: "Ja, am Sonntag geht es.", typed: true, empty: false, mediaAssetId: null, durationMs: 0 },
      { partner: "", line: null, answer: "", typed: false, empty: true, mediaAssetId: null, durationMs: 0 },
    ]);
  });

  it("a turn closed without anything and a recording with an empty transcript are empty", () => {
    const r = dialogExchange(k, { turns: [{ partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), mediaAssetId: "m1" }] }, () => ({ text: "  ", durationMs: 4000 }));
    expect(r.complete).toBe(true);
    expect(r.turns.map((t) => [t.empty, t.typed])).toEqual([
      [true, false],
      [true, false],
      [true, false],
    ]);
  });

  it("a null answer: every turn unserved and the exchange complete", () => {
    const r = dialogExchange(k, null, () => null);
    expect(r.complete).toBe(true);
    expect(r.turns.every((t) => t.line === null && t.partner === "" && t.empty)).toBe(true);
  });
});
