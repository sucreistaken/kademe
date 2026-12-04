import { describe, expect, it } from "vitest";
import { canAdvance, MIN_STEP_MS, stepAt } from "./speaking-steps";

const three = [{ answerSeconds: 25 }, { answerSeconds: 25 }, { answerSeconds: 25 }];

describe("stepAt", () => {
  it("starts on the first question with its whole time", () => {
    expect(stepAt(0, three, [])).toEqual({ index: 0, remainingMs: 25_000, startedMs: 0, done: false });
  });

  it("moves on by itself when a question's time is up", () => {
    expect(stepAt(30_000, three, [])).toEqual({ index: 1, remainingMs: 20_000, startedMs: 25_000, done: false });
    expect(stepAt(50_000, three, [])).toMatchObject({ index: 2, remainingMs: 25_000 });
  });

  it("starts the next question when the candidate moved on early", () => {
    expect(stepAt(5_000, three, [5_000])).toEqual({ index: 1, remainingMs: 25_000, startedMs: 5_000, done: false });
    expect(stepAt(29_000, three, [5_000])).toMatchObject({ index: 1, remainingMs: 1_000 });
    expect(stepAt(30_000, three, [5_000])).toMatchObject({ index: 2, startedMs: 30_000 });
  });

  it("gives the last question the rest of the recording, so time saved earlier is not lost", () => {
    expect(stepAt(30_000, three, [5_000])).toMatchObject({ index: 2, remainingMs: 45_000 });
    expect(stepAt(10_000, three, [5_000, 8_000])).toMatchObject({ index: 2, remainingMs: 65_000 });
  });

  it("is done once the recording's time (the sum of the steps) is over", () => {
    expect(stepAt(75_000, three, [])).toEqual({ index: 2, remainingMs: 0, startedMs: 50_000, done: true });
    expect(stepAt(90_000, three, [5_000])).toMatchObject({ index: 2, remainingMs: 0, done: true });
  });

  it("ignores a press that has not happened yet, or one at the very start of a question (a double click)", () => {
    expect(stepAt(3_000, three, [5_000])).toMatchObject({ index: 0, remainingMs: 22_000 });
    expect(stepAt(6_000, three, [5_000, 5_000])).toMatchObject({ index: 1, startedMs: 5_000 });
    expect(stepAt(1_000, three, [0])).toMatchObject({ index: 0 });
  });

  it("handles a task without steps as one long answer", () => {
    expect(stepAt(1_000, [], [])).toEqual({ index: 0, remainingMs: 0, startedMs: 0, done: true });
  });
});

describe("canAdvance", () => {
  it("allows moving on from a question that has run a moment, never from the last one", () => {
    expect(canAdvance(0, three, [])).toBe(false);
    expect(canAdvance(MIN_STEP_MS, three, [])).toBe(true);
    expect(canAdvance(5_000 + MIN_STEP_MS - 1, three, [5_000])).toBe(false);
    expect(canAdvance(60_000, three, [])).toBe(false);
    expect(canAdvance(80_000, three, [])).toBe(false);
  });
});
