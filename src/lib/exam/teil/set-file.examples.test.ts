import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { itemProblems, problemText } from "../validate";
import type { DialogTurnKey, ItemContent, ItemKey, ItemRubric, ItemType } from "../types";
import { checkTeilSet } from "./check";
import { chooseDialogLine } from "./dialog";
import { teilFormatOf, teilUnits } from "./format";
import { parseTeilSetFile, toCheckable } from "./set-file";
import {
  BUILT_FORMATS,
  DIALOG_SET_EXAMPLE,
  FORM_SET_EXAMPLE,
  FORMAT_EXAMPLES,
  SET_FILE_EXAMPLE,
  SHOWN_AS_SET,
  SPEAKING_STEPS_SET_EXAMPLE,
  WRITING_LENGTH_EXAMPLES,
} from "./set-file.examples";

const doc = readFileSync(path.join(process.cwd(), "docs/TEIL-SETS.md"), "utf8");

describe("docs/TEIL-SETS.md examples", () => {
  it.each(BUILT_FORMATS)("the %s example passes validateItem and teilFormatOf", (format) => {
    const ex = FORMAT_EXAMPLES[format];
    const item = {
      type: ex.type as ItemType,
      skillTag: ex.skillTag,
      prompt: ex.prompt,
      content: ex.content as ItemContent,
      key: ex.key as ItemKey,
      rubric: (ex.rubric ?? null) as ItemRubric | null,
    };
    // Only an MC2 set's items may have two options (the Teil import passes the option).
    expect(itemProblems(item, { twoOptions: format === "MC2" }).map(problemText)).toEqual([]);
    expect(teilFormatOf(item)).toBe(format);
  });

  it("the MC2 example needs the two-option rule: the default check refuses it", () => {
    const ex = FORMAT_EXAMPLES.MC2;
    const item = { type: ex.type as ItemType, skillTag: ex.skillTag, prompt: ex.prompt, content: ex.content as ItemContent, key: ex.key as ItemKey };
    expect(itemProblems(item).map((p) => p.code)).toEqual(["CHOICE_TOO_FEW"]);
  });

  it.each(BUILT_FORMATS.filter((f) => !SHOWN_AS_SET.includes(f)))("the doc shows the %s example exactly", (format) => {
    expect(doc).toContain(JSON.stringify(FORMAT_EXAMPLES[format], null, 2));
  });

  it.each(Object.entries(WRITING_LENGTH_EXAMPLES))("the writing length %s example passes validateItem and the doc shows it exactly", (_, content) => {
    const ex = FORMAT_EXAMPLES.TEXT;
    const item = { type: "WRITING_PROMPT" as const, skillTag: ex.skillTag, prompt: ex.prompt, content: content as ItemContent, key: { kind: "NONE" } as ItemKey, rubric: ex.rubric as ItemRubric };
    expect(itemProblems(item).map(problemText)).toEqual([]);
    expect(doc).toContain(JSON.stringify(content, null, 2));
  });

  it.each([
    ["B1 L3 TF", SET_FILE_EXAMPLE],
    ["A1 W1 FORM", FORM_SET_EXAMPLE],
    ["A1 S1 speaking steps", SPEAKING_STEPS_SET_EXAMPLE],
    ["A2 S3 dialogue", DIALOG_SET_EXAMPLE],
  ] as const)("the whole-file %s example parses, passes the template checker and the item rules, and the doc shows it exactly", (_, example) => {
    const r = parseTeilSetFile(example);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(checkTeilSet(toCheckable(r.file, {}))).toEqual([]);
    for (const item of r.file.items) {
      const problems = itemProblems({ type: item.type, prompt: item.prompt, content: item.content as ItemContent, key: item.key as ItemKey, rubric: (item.rubric ?? null) as ItemRubric | null, skillTag: item.skillTag });
      expect(problems.map(problemText)).toEqual([]);
    }
    expect(doc).toContain(JSON.stringify(example, null, 2));
  });

  it("the FORM set counts its five fields as five units, at the part's format", () => {
    const [item] = FORM_SET_EXAMPLE.items;
    const shaped = { type: item.type as ItemType, skillTag: item.skillTag, content: item.content as ItemContent, key: item.key as ItemKey };
    expect(teilFormatOf(shaped)).toBe("FORM");
    expect(teilUnits(shaped)).toBe(5);
  });

  it("the dialogue set has the A2 S3 shape: Jonas, voice C, five turns of 30 s, 60 s preparation, alternatives on turns 2 and 4", () => {
    const [item] = DIALOG_SET_EXAMPLE.items;
    const shaped = { type: item.type as ItemType, skillTag: item.skillTag, content: item.content as ItemContent, key: item.key as ItemKey };
    expect(teilFormatOf(shaped)).toBe("DIALOG");
    expect(item.content.dialog.partner).toBe("Jonas");
    expect(item.key.voice).toBe("C");
    expect(item.content.dialog.turns.map((t) => t.answerSeconds)).toEqual([30, 30, 30, 30, 30]);
    expect(item.content.thinkSeconds).toBe(60);
    expect(item.key.turns.map((t, k) => ("alt" in t ? k + 1 : null)).filter((k) => k !== null)).toEqual([2, 4]);
    expect(item.rubric.contentPoints.length).toBeGreaterThan(0);
    expect(item.rubric.studentPoints.length).toBeGreaterThan(0);
    expect(DIALOG_SET_EXAMPLE.blind.agreed).toBe(true);
    expect(JSON.stringify(DIALOG_SET_EXAMPLE)).not.toMatch(/audioKey|audioMs/);
  });

  it("the dialogue's rules route a refusal and a car to the alternatives, other answers to the default", () => {
    const turns = DIALOG_SET_EXAMPLE.items[0].key.turns as DialogTurnKey[];
    expect(chooseDialogLine(turns[1], "Ich weiß nicht, du kannst entscheiden.")).toBe("ALT");
    expect(chooseDialogLine(turns[1], "Wir fahren an den See.")).toBe("DEFAULT");
    expect(chooseDialogLine(turns[3], "Ich fahre mit meinem Auto.")).toBe("ALT");
    expect(chooseDialogLine(turns[3], "Ich habe auch kein Auto, nehmen wir den Bus.")).toBe("DEFAULT");
  });

  it("the speaking set's three steps of 25 s fill its answer time", () => {
    const content = SPEAKING_STEPS_SET_EXAMPLE.items[0].content;
    expect(content.steps.map((s) => s.answerSeconds)).toEqual([25, 25, 25]);
    expect(content.answerSeconds).toBe(75);
  });
});
