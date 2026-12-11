import { describe, expect, it } from "vitest";
import { analyzeWritingProcess, summaryValues, writingProcessVerdictOn } from "@/lib/writing-process/analysis";
import { buildTimeline, type EditOp, type GazeRun, type WritingChunk } from "@/lib/writing-process/log";

/** A tiny log writer: types, pauses, deletes, as a person at a keyboard would. */
function writer() {
  let t = 0;
  let text = "";
  const edits: EditOp[] = [];
  const gaze: GazeRun[] = [];
  return {
    type(s: string, msPerChar = 200, at = text.length) {
      for (const ch of s) {
        t += msPerChar;
        edits.push([t, "i", at, 1, ch]);
        text = text.slice(0, at) + ch + text.slice(at);
        at++;
      }
    },
    backspace(n: number, msPerKey = 150) {
      for (let k = 0; k < n; k++) {
        t += msPerKey;
        edits.push([t, "d", text.length - 1, 1]);
        text = text.slice(0, -1);
      }
    },
    paste(s: string) {
      t += 300;
      edits.push([t, "i", text.length, s.length, s]);
      text += s;
    },
    wait(ms: number) {
      t += ms;
    },
    look(cat: GazeRun[0], ms: number) {
      gaze.push([cat, t, t + ms]);
      t += ms;
    },
    get text() {
      return text;
    },
    chunk(): WritingChunk {
      return { id: "c1", session: "s1", seq: 0, startedAt: 1_000_000, initial: "", edits, gaze };
    },
  };
}

const SENTENCES = [
  "Liebe Frau Schmidt, ",
  "vielen Dank für Ihre Einladung. ",
  "Leider kann ich am Samstag nicht kommen, ",
  "weil meine Schwester Geburtstag hat. ",
  "Können wir uns nächste Woche treffen? ",
  "Viele Grüße, Ihre Anna",
];

describe("analyzeWritingProcess", () => {
  it("leaves a composing writer on normal: revisions, edits in the middle, pauses at boundaries", () => {
    const w = writer();
    for (const s of SENTENCES) {
      w.wait(6_000); // thinking before each sentence, at a boundary
      w.type(s, 220);
      w.type("xyz", 200);
      w.backspace(3);
    }
    // Goes back and adds a word in the middle.
    w.wait(4_000);
    w.type("sehr ", 250, 20);
    w.look("S", 1_000);
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!, { verdict: true });
    expect(r.features.finalLength).toBe(w.text.length);
    expect(r.features.revisionRatio).toBeGreaterThan(1.08);
    expect(r.features.nonLinearShare).toBeGreaterThan(0);
    expect(r.features.boundaryPauseShare).toBe(1);
    expect(r.features.glanceBurstCycles).toBe(0);
    expect(r.reasons).toEqual([]);
    expect(r.level).toBe("normal");
  });

  it("puts a copy-typist on review: straight through, mid-word pauses, look to the side then a fast burst", () => {
    const w = writer();
    const source = SENTENCES.join("").repeat(2);
    let i = 0;
    let side: GazeRun[0] = "L";
    while (i < source.length) {
      w.look(side, 2_000);
      side = side === "L" ? "R" : "L";
      w.wait(800);
      // 25 characters at 150 ms each: 400 per minute, then a stop mid-word.
      w.type(source.slice(i, i + 25), 150);
      i += 25;
    }
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!, { verdict: true });
    expect(r.features.revisionRatio).toBe(1);
    expect(r.features.nonLinearShare).toBe(0);
    expect(r.features.glanceBurstCycles).toBeGreaterThanOrEqual(10);
    expect(r.reasons).toContain("glanceBursts");
    expect(r.reasons).toContain("linear");
    expect(r.level).toBe("review");
  });

  it("keeps a keyboard looker on normal: looking down before typing never counts", () => {
    const w = writer();
    for (const s of SENTENCES) {
      w.look("D", 2_500);
      w.wait(500);
      w.type(s, 150);
      w.backspace(2);
      w.type(s.slice(-2), 150);
    }
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!, { verdict: true });
    expect(r.features.sideGlances).toBe(0);
    expect(r.features.glanceBurstCycles).toBe(0);
    expect(r.features.downShare).toBe(1);
    expect(r.reasons).not.toContain("glanceBursts");
    expect(r.level).toBe("normal");
  });

  it("finds a pasted block and a paste attempt event", () => {
    const w = writer();
    w.type("Hallo, ", 200);
    w.paste("ich schreibe Ihnen, weil ich eine Frage zu dem Kurs habe, der im Mai beginnt.");
    const timeline = buildTimeline([w.chunk()])!;
    const r = analyzeWritingProcess(timeline, { verdict: true, events: [{ type: "PASTE_ATTEMPT", at: 500, endedAt: null }] });
    expect(r.features.largeInserts).toBe(1);
    expect(r.features.pasteEvents).toBe(1);
    expect(r.reasons).toContain("paste");
    expect(r.marks.pastes).toHaveLength(2);
    expect(summaryValues(r.features).pastes).toBe(2);
  });

  it("gives no level without the flag, whatever the reasons", () => {
    const w = writer();
    w.paste("x".repeat(200));
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!);
    expect(r.reasons).toContain("paste");
    expect(r.level).toBeNull();
  });

  it("counts a focus loss followed by a fast burst", () => {
    const w = writer();
    w.wait(10_000);
    w.type("Ich habe eine Frage zum Kurs.", 120);
    w.wait(10_000);
    w.type("Wann beginnt der Kurs genau?", 120);
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!, {
      events: [
        { type: "FOCUS_LOST", at: 2_000, endedAt: 9_500 },
        { type: "TAB_HIDDEN", at: 16_000, endedAt: 23_000 },
      ],
    });
    expect(r.features.focusLosses).toBe(2);
    expect(r.features.focusBurstCycles).toBe(2);
    expect(r.reasons).toContain("focusBursts");
  });

  it("notes a speed far above the candidate's level", () => {
    const w = writer();
    w.type("Ich habe eine Frage zum Kurs und ich möchte wissen, wann er beginnt.", 100);
    const r = analyzeWritingProcess(buildTimeline([w.chunk()])!, { referenceLevel: "A1" });
    expect(r.features.typingCpm).toBeGreaterThan(550);
    expect(r.features.speedVsLevel).toBeGreaterThan(1.4);
    expect(r.reasons).toContain("fastForLevel");
  });
});

describe("writingProcessVerdictOn", () => {
  it("is off unless the flag says exactly on", () => {
    expect(writingProcessVerdictOn({})).toBe(false);
    expect(writingProcessVerdictOn({ WRITING_PROCESS_FLAG: "true" })).toBe(false);
    expect(writingProcessVerdictOn({ WRITING_PROCESS_FLAG: "on" })).toBe(true);
  });
});
