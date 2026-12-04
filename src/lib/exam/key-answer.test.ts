import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import { reviewCard } from "@/components/panel/result/review-cards";
import { answerFor, keyAnswer, wrongAnswer } from "./key-answer";
import { answerFor as simulateAnswerFor } from "@/server/simulate";
import { BUILT_FORMATS, FORM_SET_EXAMPLE, FORMAT_EXAMPLES, type ExampleItem } from "./teil/set-file.examples";
import type { ItemSnapshot } from "./types";

/** An invented example item as the engine would serve it. */
const snapshot = (item: ExampleItem, id: string): ItemSnapshot =>
  ({
    id,
    section: "READING",
    level: "B1",
    difficulty: 0,
    type: item.type,
    skillTag: item.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: item.prompt,
    content: item.content,
    key: item.key,
    rubric: item.rubric ?? null,
    points: 1,
    stimulus: null,
  }) as ItemSnapshot;

const examples: Array<[string, ItemSnapshot]> = [
  ...BUILT_FORMATS.map((f): [string, ItemSnapshot] => [f, snapshot(FORMAT_EXAMPLES[f], f)]),
  ["FORM set", snapshot(FORM_SET_EXAMPLE.items[0] as ExampleItem, "form")],
];

/** Every unit of a card, as "correct" / "wrong" / "blank" marks. Empty for writing and speaking (no key). */
function marks(s: ItemSnapshot, answer = keyAnswer(s)): string[] {
  const card = reviewCard(s, answer);
  switch (card.kind) {
    case "GAP":
      return card.segments.flatMap((g) => (g.kind === "gap" ? [g.mark] : []));
    case "CHOICE":
    case "TEXT":
      return [card.mark];
    case "TFNG":
    case "MATCHING":
      return card.rows.map((r) => r.mark);
    default:
      return [];
  }
}

describe("keyAnswer", () => {
  it.each(examples)("marks every unit of the %s example correct", (_name, s) => {
    const m = marks(s);
    if (s.content.kind === "WRITING" || s.content.kind === "SPEAKING") {
      expect(reviewCard(s, keyAnswer(s)).kind).toBe("OTHER");
      return;
    }
    expect(m.length).toBeGreaterThan(0);
    expect(m.every((x) => x === "correct")).toBe(true);
  });

  it("fills every gap of a text: right equals total", () => {
    for (const f of ["CLOZE_MC3", "CLOZE_MC4", "WORDBANK"] as const) {
      const card = reviewCard(snapshot(FORMAT_EXAMPLES[f], f), keyAnswer(snapshot(FORMAT_EXAMPLES[f], f)));
      expect(card.kind === "GAP" && card.right === card.total && card.total > 0, f).toBe(true);
    }
  });

  it("is the scripted student's right answer; wrongAnswer its wrong one", () => {
    for (const [, s] of examples) {
      expect(keyAnswer(s)).toEqual(answerFor(s, true));
      expect(wrongAnswer(s)).toEqual(answerFor(s, false));
    }
    expect(simulateAnswerFor).toBe(answerFor);
  });

  it("gives an answer the key marks wrong", () => {
    const s = snapshot(FORMAT_EXAMPLES.MC3, "mc3");
    expect(marks(s, wrongAnswer(s))).toEqual(["wrong"]);
  });
});
