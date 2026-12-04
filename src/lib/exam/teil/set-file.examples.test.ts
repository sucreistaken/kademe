import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { itemProblems, problemText } from "../validate";
import type { ItemContent, ItemKey, ItemRubric, ItemType } from "../types";
import { checkTeilSet } from "./check";
import { teilFormatOf } from "./format";
import { parseTeilSetFile, toCheckable } from "./set-file";
import { BUILT_FORMATS, FORMAT_EXAMPLES, SET_FILE_EXAMPLE, WRITING_LENGTH_EXAMPLES } from "./set-file.examples";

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
    expect(itemProblems(item).map(problemText)).toEqual([]);
    expect(teilFormatOf(item)).toBe(format);
  });

  it.each(BUILT_FORMATS)("the doc shows the %s example exactly", (format) => {
    expect(doc).toContain(JSON.stringify(FORMAT_EXAMPLES[format], null, 2));
  });

  it.each(Object.entries(WRITING_LENGTH_EXAMPLES))("the writing length %s example passes validateItem and the doc shows it exactly", (_, content) => {
    const ex = FORMAT_EXAMPLES.TEXT;
    const item = { type: "WRITING_PROMPT" as const, skillTag: ex.skillTag, prompt: ex.prompt, content: content as ItemContent, key: { kind: "NONE" } as ItemKey, rubric: ex.rubric as ItemRubric };
    expect(itemProblems(item).map(problemText)).toEqual([]);
    expect(doc).toContain(JSON.stringify(content, null, 2));
  });

  it("the whole-file example parses and passes the template checker", () => {
    const r = parseTeilSetFile(SET_FILE_EXAMPLE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(checkTeilSet(toCheckable(r.file, {}))).toEqual([]);
    expect(doc).toContain(JSON.stringify(SET_FILE_EXAMPLE, null, 2));
  });
});
