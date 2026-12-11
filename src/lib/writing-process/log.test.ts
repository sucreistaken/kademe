import { describe, expect, it } from "vitest";
import {
  GazeRunBuilder,
  buildTimeline,
  classifyGaze,
  diffEdit,
  editOps,
  parseChunk,
  replaySteps,
  textAt,
  type EditOp,
  type WritingChunk,
} from "@/lib/writing-process/log";

describe("diffEdit and editOps", () => {
  it("reads typing, backspace, an overwritten selection and an insert in the middle", () => {
    expect(diffEdit("Hall", "Hallo")).toEqual({ pos: 4, deleted: 0, inserted: "o" });
    expect(diffEdit("Hallo", "Hall")).toEqual({ pos: 4, deleted: 1, inserted: "" });
    expect(diffEdit("ein Hund", "ein Katze")).toEqual({ pos: 4, deleted: 4, inserted: "Katze" });
    expect(diffEdit("aa", "aaa")).toEqual({ pos: 2, deleted: 0, inserted: "a" });
    expect(editOps("ein Hund", "ein Katze", 5)).toEqual([
      [5, "d", 4, 4],
      [5, "i", 4, 5, "Katze"],
    ]);
    expect(diffEdit("x", "x")).toBeNull();
  });

  it("replays a sequence of changes back to the exact text", () => {
    const states = ["", "I", "Ic", "Ich", "Ich ", "Ich bin", "Ich bn", "Ich bin", "Ja, ich bin", "Ja, ich bin da."];
    const edits: EditOp[] = [];
    states.slice(1).forEach((s, i) => edits.push(...editOps(states[i], s, (i + 1) * 100)));
    const timeline = buildTimeline([{ id: "a", session: "s", seq: 0, startedAt: 0, initial: "", edits, gaze: [] }])!;
    expect(replaySteps(timeline).final).toBe("Ja, ich bin da.");
    expect(textAt(timeline, 350)).toBe("Ich");
    expect(textAt(timeline, 0)).toBe("");
  });
});

describe("buildTimeline", () => {
  it("orders sessions, drops a retried chunk and starts a later session from its own initial text", () => {
    const chunks: WritingChunk[] = [
      { id: "b1", session: "B", seq: 0, startedAt: 60_000, initial: "Hallo Welt", edits: [[1_000, "i", 10, 1, "!"]], gaze: [] },
      { id: "a1", session: "A", seq: 0, startedAt: 0, initial: "", edits: [[100, "i", 0, 5, "Hallo"]], gaze: [["S", 0, 500]] },
      { id: "a1", session: "A", seq: 0, startedAt: 0, initial: "", edits: [[100, "i", 0, 5, "Hallo"]], gaze: [["S", 0, 500]] },
      { id: "a2", session: "A", seq: 1, startedAt: 0, edits: [], gaze: [["S", 500, 900]] },
    ];
    const t = buildTimeline(chunks)!;
    expect(t.sessions).toHaveLength(2);
    expect(t.sessions[0].gaze).toEqual([["S", 0, 900]]);
    expect(t.sessions[1].offset).toBe(60_000);
    expect(t.sessions[1].edits[0][0]).toBe(61_000);
    // The " Welt" chunk of session A was lost; session B's initial text still makes the end right.
    expect(replaySteps(t).final).toBe("Hallo Welt!");
  });
});

describe("gaze", () => {
  it("classifies a frame; a turned head wins over a lowered one", () => {
    const base = { faces: 1, yawDeg: 0, pitchDeg: 0, eyesLeft: false, eyesRight: false };
    expect(classifyGaze(base)).toBe("S");
    expect(classifyGaze({ ...base, faces: 0 })).toBe("A");
    expect(classifyGaze({ ...base, pitchDeg: -30 })).toBe("D");
    expect(classifyGaze({ ...base, pitchDeg: -30, yawDeg: 40 })).toBe("L");
    expect(classifyGaze({ ...base, yawDeg: -40 })).toBe("R");
    expect(classifyGaze({ ...base, eyesRight: true })).toBe("R");
  });

  it("builds runs and keeps an open run going across a cut", () => {
    const b = new GazeRunBuilder();
    for (const [cat, t] of [["S", 0], ["S", 500], ["L", 1_000], ["L", 1_500], ["L", 2_000]] as const) b.push(cat, t);
    expect(b.take()).toEqual([
      ["S", 0, 1_000],
      ["L", 1_000, 2_000],
    ]);
    b.push("L", 2_500);
    expect(b.take()).toEqual([["L", 2_000, 2_500]]);
    // A long gap (the model paused) closes the run at its last sample.
    b.push("S", 9_000);
    b.push("S", 9_500);
    expect(b.take()).toEqual([["S", 9_000, 9_500]]);
  });
});

describe("parseChunk", () => {
  it("accepts a chunk and drops malformed entries", () => {
    const c = parseChunk({
      id: "x",
      session: "s",
      seq: 0,
      startedAt: 1,
      initial: "",
      edits: [[1, "i", 0, 99, "ab"], [2, "x", 0, 1], "bad", [3, "d", 1, 1]],
      gaze: [["S", 0, 1], ["Q", 0, 1]],
    });
    expect(c?.edits).toEqual([
      [1, "i", 0, 2, "ab"],
      [3, "d", 1, 1],
    ]);
    expect(c?.gaze).toEqual([["S", 0, 1]]);
    expect(parseChunk({ id: "x" })).toBeNull();
    expect(parseChunk(null)).toBeNull();
  });
});
