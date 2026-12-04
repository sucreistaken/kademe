import type { ItemAnswer, ItemSnapshot } from "./types";

/*
 * An item's key written as a student's answer, or a wrong answer of the same shape. The scripted student
 * (src/server/simulate.ts) answers with it, and the bank's Teil set preview fills the review cards with the key
 * (`reviewCard(snapshot, keyAnswer(snapshot))`), so the teacher reads every unit as the key marks it right.
 */

/** The key as an answer when `correct`, else an answer the key marks wrong (as far as the item allows). */
export function answerFor(snap: ItemSnapshot, correct: boolean): ItemAnswer {
  const { content: c, key: k } = snap;
  if (c.kind === "CHOICE" && k.kind === "CHOICE") {
    if (correct) return { choiceIds: [...k.correct] };
    const wrong = c.options.find((o) => !k.correct.includes(o.id));
    return { choiceIds: wrong ? [wrong.id] : [] };
  }
  if (c.kind === "TFNG" && k.kind === "TFNG") {
    const flip = c.twoWay ? ({ R: "F", F: "R", NG: "R" } as const) : ({ R: "F", F: "NG", NG: "R" } as const);
    return {
      tfng: Object.fromEntries(c.statements.map((s) => [s.id, correct ? k.answers[s.id] : flip[k.answers[s.id]]])),
    };
  }
  if (c.kind === "GAP" && k.kind === "GAP") {
    return {
      gaps: Object.fromEntries(
        c.gaps.map((g) => [g.id, correct ? k.answers[g.id][0] : (g.choices?.find((x) => !k.answers[g.id].includes(x)) ?? "xyz")]),
      ),
    };
  }
  if (c.kind === "MATCHING" && k.kind === "MATCHING") {
    const lefts = c.left.map((l) => l.id);
    return {
      matches: Object.fromEntries(
        lefts.map((l, i) => [l, correct ? k.pairs[l] : k.pairs[lefts[(i + 1) % lefts.length]]]),
      ),
    };
  }
  if (c.kind === "SHORT_TEXT" && k.kind === "SHORT_TEXT") return { text: correct ? k.accepted[0] : "falsch" };
  return {};
}

/** The key as a student's answer: every gap, statement, row and choice as the key has it. */
export const keyAnswer = (snap: ItemSnapshot): ItemAnswer => answerFor(snap, true);

/** An answer the key marks wrong, of the same shape. */
export const wrongAnswer = (snap: ItemSnapshot): ItemAnswer => answerFor(snap, false);
