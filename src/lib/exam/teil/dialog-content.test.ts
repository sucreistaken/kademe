import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { DialogKey, ItemKey } from "../types";
import { checkTeilSet } from "./check";
import { dialogReviewPath, dialogReviewProblems } from "./dialog-review";
import { parseTeilSetFile, toCheckable } from "./set-file";
import { itemProblemLines } from "@/server/teil-import";

/*
 * Every dialogue set the school wrote (content/teil-sets/ai/<level>/s<n>-dialog-*.set.json, plan 2026-12-04 step 6):
 * it parses, passes the template and the item rules, carries no audio and no em-dash, its partner lines and rules
 * follow content/teil-sets/ai/DIALOG-WRITING-RULES.md where a machine can tell, and its recorded blind review passes
 * the import's gate. A writer runs this file after `teil:dialog-check --record`.
 */

const ROOT = path.resolve(__dirname, "../../../../content/teil-sets/ai");

function dialogueFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return dialogueFiles(full);
    return /^s\d+-dialog-.*\.set\.json$/.test(e.name) ? [full] : [];
  });
}

const files = dialogueFiles(ROOT).sort();

/** Characters a partner line never holds: TTS reads digits, colons, brackets and the like badly (rules, "Lines"). */
const LINE_FORBIDDEN = /[0-9:;()[\]{}/*&%§#@<>|_"]/;
const PHRASES_PER_RULE = { min: 4, max: 12 } as const;

describe("dialogue sets in content/teil-sets/ai", () => {
  it("finds the follow-up sets at least", () => {
    const names = files.map((f) => path.relative(ROOT, f));
    for (const level of ["b1", "b2"]) for (const n of [1, 2, 3]) expect(names).toContain(`${level}/s4-dialog-rueckfragen-${n}.set.json`);
  });

  describe.each(files.map((f) => [path.relative(ROOT, f), f]))("%s", (_name, file) => {
    const raw = fs.readFileSync(file, "utf8");
    const parsed = parseTeilSetFile(JSON.parse(raw));

    it("parses as a DIALOG set of source AI with no em-dash and no audio fields", () => {
      expect(parsed.ok ? [] : parsed.errors).toEqual([]);
      if (!parsed.ok) return;
      expect(parsed.file).toMatchObject({ format: "DIALOG", source: "AI" });
      expect(raw).not.toContain("—");
      expect(raw).not.toMatch(/"audio(Key|Ms)"/);
    });

    it("passes the template check and the item rules", () => {
      if (!parsed.ok) return;
      expect(checkTeilSet(toCheckable(parsed.file, {}))).toEqual([]);
      expect(itemProblemLines(parsed.file)).toEqual([]);
    });

    it("has partner lines without digits, colons or brackets, and lower-case rules of 4 to 12 phrases", () => {
      if (!parsed.ok) return;
      const key = parsed.file.items[0].key as ItemKey as DialogKey;
      const lines = key.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say] : [])]);
      expect(lines.filter((l) => LINE_FORBIDDEN.test(l))).toEqual([]);
      for (const t of key.turns) {
        if (!t.alt) continue;
        const phrases = [...t.alt.when.any, ...(t.alt.when.none ?? [])];
        expect(phrases.filter((p) => p !== p.toLowerCase())).toEqual([]);
        expect(t.alt.when.any.length).toBeGreaterThanOrEqual(PHRASES_PER_RULE.min);
        expect(t.alt.when.any.length).toBeLessThanOrEqual(PHRASES_PER_RULE.max);
      }
    });

    it("has a recorded blind review that the import accepts", () => {
      if (!parsed.ok) return;
      const reviewFile = dialogReviewPath(file);
      const review: unknown = fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, "utf8")) : null;
      expect(dialogReviewProblems(parsed.file, review)).toEqual([]);
      expect(parsed.file.blind?.agreed).toBe(true);
    });
  });
});
