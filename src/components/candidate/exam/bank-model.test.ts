import { describe, expect, it } from "vitest";
import { bankHasLetters, bankLetter, bankPick, saysOnceRule } from "./bank-model";

const POOL = ["so", "ob", "damit", "gegen", "als"];
const ORDER = ["g1", "g2", "g3"];

describe("bankPick: a click on a box word for the current gap", () => {
  it("fills the current gap and makes the next empty gap current", () => {
    expect(bankPick(POOL, ORDER, {}, "g1", 0)).toEqual({ gaps: { g1: "so" }, next: "g2" });
  });

  it("wraps round to an earlier empty gap", () => {
    expect(bankPick(POOL, ORDER, { g2: "ob" }, "g3", 2)).toEqual({ gaps: { g2: "ob", g3: "damit" }, next: "g1" });
  });

  it("replaces the current gap's word, the old word is free again", () => {
    expect(bankPick(POOL, ORDER, { g1: "so" }, "g1", 1).gaps).toEqual({ g1: "ob" });
  });

  it("moves a word another gap holds here and empties that gap, which becomes the next current", () => {
    expect(bankPick(POOL, ORDER, { g1: "so", g3: "damit" }, "g2", 0)).toEqual({ gaps: { g2: "so", g3: "damit" }, next: "g1" });
  });

  it("empties the current gap when its own word is clicked again; the gap stays current", () => {
    expect(bankPick(POOL, ORDER, { g1: "so", g2: "ob" }, "g1", 0)).toEqual({ gaps: { g2: "ob" }, next: null });
  });

  it("stays on the gap when no other gap is empty", () => {
    expect(bankPick(POOL, ORDER, { g1: "so", g2: "ob" }, "g3", 3)).toEqual({ gaps: { g1: "so", g2: "ob", g3: "gegen" }, next: null });
  });

  it("treats two equal words as two: the second copy fills a gap without taking the first away", () => {
    const pool = ["nach", "nach", "Brot"];
    expect(bankPick(pool, ORDER, { g1: "nach" }, "g2", 1)).toEqual({ gaps: { g1: "nach", g2: "nach" }, next: "g3" });
  });

  it("ignores an index outside the box", () => {
    expect(bankPick(POOL, ORDER, { g1: "so" }, "g2", 9)).toEqual({ gaps: { g1: "so" }, next: null });
  });
});

describe("the box's letters and its rule line", () => {
  it("letters the words a, b, c ... in box order", () => {
    expect([0, 1, 14].map(bankLetter)).toEqual(["a", "b", "o"]);
  });

  it("shows letters only when an instruction names the box by letters", () => {
    expect(bankHasLetters(["Entscheiden Sie, welches Wort aus dem Kasten (a-o) in die Lücken passt."])).toBe(true);
    expect(bankHasLetters([undefined, "Wörter a bis o"])).toBe(true);
    expect(bankHasLetters(["Setzen Sie die passenden Wörter in die Lücken ein."])).toBe(false);
  });

  it("knows when the instruction already says each word once or some are left over", () => {
    expect(saysOnceRule(["Jedes Wort passt nur in eine Lücke, einige Wörter bleiben übrig."])).toBe(true);
    expect(saysOnceRule(["Bei jedem Text bleiben drei Wörter übrig."])).toBe(true);
    expect(saysOnceRule(["Entscheiden Sie, welches Wort aus dem Kasten (a-o) in die Lücken passt."])).toBe(false);
  });
});
