import { describe, expect, it } from "vitest";
import { auditClip, correctionCues, overlap, spokenText, contentWords } from "./listening-audit";
import type { SeedItem, SeedStimulus } from "./types";

const stimulus = (body: string, level: SeedStimulus["level"] = "A2"): SeedStimulus => ({
  key: "l-test",
  section: "LISTENING",
  level,
  title: "Test",
  topic: "Alltag",
  body,
  speakers: [
    { label: "Mira", voice: "A" },
    { label: "Daniel", voice: "B" },
  ],
});

const choice = (options: string[], correct: string): SeedItem => ({
  section: "LISTENING",
  level: "A2",
  type: "SINGLE_CHOICE",
  skillTag: "listening.detail",
  stimulusKey: "l-test",
  prompt: "Wann treffen sie sich?",
  content: { kind: "CHOICE", options: options.map((text, i) => ({ id: "abcd"[i], text })) },
  key: { kind: "CHOICE", correct: [correct] },
});

describe("listening audit helpers", () => {
  it("drops speaker labels and short words", () => {
    expect(spokenText("Mira: Hallo Daniel.\nDaniel: Hallo!")).toBe("Hallo Daniel. Hallo!");
    expect(contentWords("Am Montag um neun Uhr")).toEqual(["montag", "neun"]);
  });

  it("measures the share of an option's words heard in the clip", () => {
    const script = new Set(["montag", "neun", "büro"]);
    expect(overlap("Montag im Büro", script)).toBe(1);
    expect(overlap("Freitag zehn", script)).toBe(0);
  });

  it("finds a self-correction", () => {
    expect(correctionCues("Mira: Am Dienstag. Nein, warte, am Mittwoch.")).toContain("nein, ...");
    expect(correctionCues("Mira: Das Treffen ist am Dienstag.")).toEqual([]);
  });
});

describe("auditClip", () => {
  it("asks for a new clip when nobody corrects anything and flags a key that echoes the script", () => {
    const a = auditClip({
      key: "l-test",
      stimulus: stimulus("Mira: Wir treffen uns Montag im Büro.\nDaniel: Gut."),
      items: [choice(["Montag im Büro", "Freitag zuhause", "Sonntag draußen"], "a")],
    });
    expect(a.verdict).toBe("REWRITE_CLIP");
    expect(a.reasons.join(" ")).toMatch(/key echoes script/);
    expect(a.reasons.join(" ")).toMatch(/distractors not heard/);
  });

  it("keeps a clip whose distractors are heard and corrected", () => {
    const a = auditClip({
      key: "l-test",
      stimulus: stimulus("Mira: Treffen wir uns Montag? Nein, warte, Montag geht nicht. Lieber Mittwoch.\nDaniel: Mittwoch passt. Donnerstag oder Freitag wäre auch gegangen."),
      items: [choice(["Donnerstag", "Mittwoch", "Freitag"], "b")],
    });
    expect(a.cues.length).toBeGreaterThan(0);
    expect(a.verdict).toBe("KEEP");
  });
});

describe("correction cues in announcements", () => {
  it("counts a moved appointment and a changed price", () => {
    expect(correctionCues("Herr Weiß: Ihr Termin am Dienstag geht leider nicht. Bitte kommen Sie am Mittwoch.")).not.toEqual([]);
    expect(correctionCues("Ansage: Ein Kilo kostet zwei Euro, nicht drei Euro wie sonst.")).not.toEqual([]);
  });
});
