import { describe, expect, it } from "vitest";
import { SITTING_OF } from "@/lib/exam/teil/config";
import { TEIL_SECTION, TEIL_SKILLS } from "@/lib/exam/teil/types";
import type { CandidateState, SectionSummary } from "@/lib/exam-flow";
import { isDialogPart } from "@/lib/exam/teil/dialog";
import { teilParts } from "@/lib/exam/teil/template";
import { TEIL_LEVELS } from "@/lib/exam/teil/types";
import { teilPartLabelOf } from "@/lib/exam/safe";
import { currentSitting, DIALOG_PART_NAME, durationParts, partStarts, sittingSummary, sittingTwoAhead, teilPartChip, teilSittingOf } from "./teil-screens";

const summary = (section: SectionSummary["section"], position: number, minutes: number, done = false): SectionSummary => ({
  section,
  position,
  minutes,
  itemsLabel: "3",
  navigable: section !== "WRITING" && section !== "SPEAKING",
  textOnly: false,
  textKinds: [],
  done,
});

const b2 = [summary("READING", 1, 57), summary("GRAMMAR", 2, 30), summary("LISTENING", 3, 45), summary("WRITING", 4, 65), summary("SPEAKING", 5, 8)];

describe("sittings", () => {
  it("splits modules the way the Teil config does", () => {
    for (const skill of TEIL_SKILLS) expect(teilSittingOf(TEIL_SECTION[skill])).toBe(SITTING_OF[skill]);
  });

  it("sums the minutes per sitting of a two-sitting exam, in order", () => {
    expect(sittingSummary(b2, 2)).toEqual([
      { sitting: 1, minutes: 132, sections: ["READING", "GRAMMAR", "LISTENING"] },
      { sitting: 2, minutes: 73, sections: ["WRITING", "SPEAKING"] },
    ]);
  });

  it("gives one sitting for a one-sitting exam, and drops an empty sitting", () => {
    expect(sittingSummary(b2, 1)).toEqual([{ sitting: 1, minutes: 205, sections: ["READING", "GRAMMAR", "LISTENING", "WRITING", "SPEAKING"] }]);
    expect(sittingSummary([summary("WRITING", 1, 65)], 2)).toEqual([{ sitting: 2, minutes: 65, sections: ["WRITING"] }]);
  });

  it("names the sitting of the section on screen", () => {
    const teil = (sitting: 1 | 2 | null, sittings: 1 | 2 = 2): Pick<CandidateState, "teil"> => ({ teil: { purpose: "FINAL", level: "B2", sittings, sitting } });
    expect(currentSitting(teil(2), "READING")).toBe(2);
    expect(currentSitting(teil(null), "WRITING")).toBe(2);
    expect(currentSitting(teil(null), "LISTENING")).toBe(1);
    expect(currentSitting(teil(2, 1), "WRITING")).toBe(1);
    expect(currentSitting({}, "WRITING")).toBe(1);
  });

  it("describes the second sitting ahead only on its check", () => {
    const state = (sitting: 1 | 2 | null, sections = b2): Pick<CandidateState, "teil" | "sections"> => ({ teil: { purpose: "FINAL", level: "B2", sittings: 2, sitting }, sections });
    const done = b2.map((s) => (s.position <= 3 ? { ...s, done: true } : s));
    expect(sittingTwoAhead(state(2, done))).toEqual({ sections: ["WRITING", "SPEAKING"], minutes: 73 });
    expect(sittingTwoAhead(state(1, done))).toBeNull();
    expect(sittingTwoAhead({ sections: done })).toBeNull();
    expect(sittingTwoAhead(state(2, b2.map((s) => ({ ...s, done: true }))))).toBeNull();
  });
});

describe("durations", () => {
  it("says seconds below two minutes and minutes from two minutes on", () => {
    expect(durationParts(30)).toEqual({ kind: "SECONDS", seconds: 30 });
    expect(durationParts(119)).toEqual({ kind: "SECONDS", seconds: 119 });
    expect(durationParts(120)).toEqual({ kind: "MINUTES", minutes: 2 });
    expect(durationParts(1200)).toEqual({ kind: "MINUTES", minutes: 20 });
    expect(durationParts(150)).toEqual({ kind: "MINUTES_SECONDS", minutes: 2, seconds: 30 });
  });
});

describe("part dividers in the progress strip", () => {
  const e = (sequence: number, part?: string) => ({ sequence, filled: 0, total: 1, flagged: false, ...(part ? { part } : {}) });

  it("marks the first entry of every part after the first", () => {
    expect([...partStarts([e(1, "L1"), e(2, "L1"), e(3, "L2"), e(4, "L3"), e(5, "L3")])]).toEqual([3, 4]);
  });

  it("marks nothing when the entries name no parts", () => {
    expect(partStarts([e(1), e(2), e(3)]).size).toBe(0);
  });
});

describe("a dialogue part in the section intro (D14)", () => {
  it("is named 'Gespräch mit einer Computerstimme' after its German label", () => {
    expect(teilPartChip("A2", { id: "S3", label: "Sprechen 3" })).toEqual({ label: "Sprechen 3: Gespräch mit einer Computerstimme", dialog: true });
    expect(teilPartChip("A2", { id: "S2", label: "Sprechen 2" })).toEqual({ label: "Sprechen 2", dialog: false });
    expect(teilPartChip(undefined, { id: "S3", label: "Sprechen 3" })).toEqual({ label: "Sprechen 3", dialog: false });
  });

  it("is exactly a template part made of DIALOG components, at every level", () => {
    for (const level of TEIL_LEVELS)
      for (const part of teilParts(level)) {
        const chip = teilPartChip(level, { id: part.id, label: teilPartLabelOf(part.id) });
        expect(chip.dialog, `${level} ${part.id}`).toBe(isDialogPart(part));
        expect(chip.label.endsWith(DIALOG_PART_NAME)).toBe(isDialogPart(part));
      }
  });
});
