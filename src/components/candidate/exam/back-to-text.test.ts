import { describe, expect, it } from "vitest";
import { backButton, backReduce, textOutOfView, workingText, type BackState } from "./back-to-text";

// The window between the top bar and the bottom bar: 60 to 660 on screen.
const view = { top: 60, bottom: 660 };

describe("workingText", () => {
  const questions = [
    { id: "q1", text: "t1", box: { top: -400, bottom: 40 } },
    { id: "q2", text: "t1", box: { top: 50, bottom: 300 } },
    { id: "q3", text: "t2", box: { top: 320, bottom: 900 } },
  ];

  it("is the text of the first question on screen when none was touched", () => {
    expect(workingText(questions, null, view)).toBe("t1");
  });

  it("is the text of the question last touched while it is on screen", () => {
    expect(workingText(questions, "q3", view)).toBe("t2");
  });

  it("forgets a touched question that has left the screen", () => {
    expect(workingText(questions, "q1", view)).toBe("t1");
    expect(workingText(questions.slice(2), "q1", view)).toBe("t2");
  });

  it("does not count a question of which only a sliver shows", () => {
    const sliver = [{ id: "q1", text: "t1", box: { top: -400, bottom: 70 } }, ...questions.slice(2)];
    expect(workingText(sliver, null, view)).toBe("t2");
  });

  it("is null when no question shows", () => {
    expect(workingText([{ id: "q1", text: "t1", box: { top: 700, bottom: 900 } }], null, view)).toBeNull();
    expect(workingText([], null, view)).toBeNull();
  });
});

describe("textOutOfView", () => {
  it("is out of view above, below or with only a line showing", () => {
    expect(textOutOfView({ top: -900, bottom: 20 }, view)).toBe(true);
    expect(textOutOfView({ top: -900, bottom: 120 }, view)).toBe(true);
    expect(textOutOfView({ top: 700, bottom: 1500 }, view)).toBe(true);
  });

  it("is in view with reading room showing, or a short text shown whole", () => {
    expect(textOutOfView({ top: -900, bottom: 200 }, view)).toBe(false);
    expect(textOutOfView({ top: 100, bottom: 400 }, view)).toBe(false);
    expect(textOutOfView({ top: 600, bottom: 650 }, view)).toBe(false);
  });
});

describe("the back button", () => {
  const auto: BackState = { mode: "auto" };

  it("offers the text only while it is out of view", () => {
    expect(backButton(auto, true)).toBe("text");
    expect(backButton(auto, false)).toBeNull();
  });

  it("turns into 'back to the question' after going to the text, until it is used", () => {
    const there = backReduce(auto, { type: "toText", y: 1800, text: "t1" });
    expect(there).toEqual({ mode: "return", y: 1800, text: "t1", left: false });
    expect(backButton(there, false)).toBe("question");
    expect(backButton(there, true)).toBe("question");
    expect(backReduce(there, { type: "returned" })).toEqual(auto);
  });

  it("is not reset by the first steps of the scroll to the text, only by coming back after being away", () => {
    let s = backReduce(auto, { type: "toText", y: 1800, text: "t1" });
    s = backReduce(s, { type: "scrolled", y: 1790 });
    expect(s.mode).toBe("return");
    s = backReduce(s, { type: "scrolled", y: 400 });
    expect(s).toMatchObject({ mode: "return", left: true });
    s = backReduce(s, { type: "scrolled", y: 1500 });
    expect(s.mode).toBe("return");
    s = backReduce(s, { type: "scrolled", y: 1830 });
    expect(s).toEqual(auto);
  });

  it("starts over on a new screen", () => {
    expect(backReduce(backReduce(auto, { type: "toText", y: 10, text: "t" }), { type: "reset" })).toEqual(auto);
    expect(backReduce(auto, { type: "scrolled", y: 5 })).toBe(auto);
  });
});
