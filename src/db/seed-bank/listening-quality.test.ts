import { describe, expect, it } from "vitest";
import { SEED_BANK } from "./index";
import { courseSeed } from "./course-seed";
import { COURSE_FORMS_SEED } from "./course-tests";
import type { SeedItem } from "./types";

/**
 * Listening-only length cues (2026-12-03 audit): a solver who never heard a
 * clip should not find the key by picking the longest or the shortest option.
 * bank-quality.test.ts checks this pooled with reading, which hid a listening
 * level where the key was nearly always the shortest option.
 */
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
const MAX_LONGEST = 0.3;
const MAX_SHORTEST = 0.4;
/** Fewer single-choice items than this and a share says nothing. */
const MIN_ITEMS = 6;

function lengthCues(items: SeedItem[]) {
  let n = 0;
  let shortest = 0;
  let longest = 0;
  for (const i of items) {
    if (i.section !== "LISTENING" || i.content.kind !== "CHOICE" || i.key.kind !== "CHOICE" || i.key.correct.length !== 1) continue;
    const lens = i.content.options.map((o) => o.text.length);
    if (lens.every((l) => l === lens[0])) continue;
    const keyId = i.key.correct[0];
    const key = i.content.options.find((o) => o.id === keyId);
    if (!key) continue;
    n++;
    if (key.text.length === Math.min(...lens)) shortest++;
    if (key.text.length === Math.max(...lens)) longest++;
  }
  return { n, shortest, longest };
}

const course = courseSeed(COURSE_FORMS_SEED).items.map((c) => c.item);

describe.each([
  ["bank", SEED_BANK.items],
  ["course tests", course],
] as const)("listening length cues: %s", (_name, items) => {
  for (const level of LEVELS) {
    const t = lengthCues(items.filter((i) => i.level === level));
    if (t.n < MIN_ITEMS) continue;
    it(`${level}: the key is rarely the longest or the shortest option`, () => {
      expect(t.longest / t.n, `${level}: key longest in ${t.longest} of ${t.n}`).toBeLessThanOrEqual(MAX_LONGEST);
      expect(t.shortest / t.n, `${level}: key shortest in ${t.shortest} of ${t.n}`).toBeLessThanOrEqual(MAX_SHORTEST);
    });
  }
});
