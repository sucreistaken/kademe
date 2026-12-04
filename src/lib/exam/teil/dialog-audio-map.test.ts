import { describe, expect, it } from "vitest";
import type { ItemKey } from "../types";
import { exportDialogAudio, parseDialogAudioMap, planDialogAudio, type DialogItemRow } from "./dialog-audio-map";

// Invented lines, not exam material.
const voicedKey: ItemKey = {
  kind: "DIALOG",
  voice: "C",
  turns: [
    { line: { say: "Hallo, hast du am Samstag Zeit?", audioKey: "bank/audio/el-aaaa.mp3", audioMs: 2100 } },
    {
      line: { say: "Gut, dann um zehn.", audioKey: "bank/audio/bbbb.mp3", audioMs: 1500 },
      alt: { line: { say: "Schade, dann am Sonntag?", audioKey: "bank/audio/cccc.mp3" }, when: { any: ["keine zeit"] } },
    },
  ],
};

const bareKey: ItemKey = {
  kind: "DIALOG",
  voice: "C",
  turns: [
    { line: { say: "Hallo, hast du am Samstag Zeit?" } },
    { line: { say: "Gut, dann um zehn." }, alt: { line: { say: "Schade, dann am Sonntag?" }, when: { any: ["keine zeit"] } } },
  ],
};

const row = (key: ItemKey, over: Partial<DialogItemRow> = {}): DialogItemRow => ({
  itemId: "item-1",
  setKey: "ai/a2-s3-dialog/invented",
  contentHash: "hash-1",
  teilOrder: 0,
  key,
  ...over,
});

describe("exportDialogAudio", () => {
  it("lists every voiced default and alternative line with its place and audio", () => {
    const map = exportDialogAudio([row(voicedKey), row({ kind: "CHOICE", correct: ["a"] }, { setKey: "x/not-a-dialogue" })]);
    expect(map.schema).toBe(1);
    expect(map.lines.map((l) => [l.turn, l.which, l.audioKey, l.audioMs])).toEqual([
      [0, "DEFAULT", "bank/audio/el-aaaa.mp3", 2100],
      [1, "DEFAULT", "bank/audio/bbbb.mp3", 1500],
      [1, "ALT", "bank/audio/cccc.mp3", undefined],
    ]);
    expect(map.lines[0]).toMatchObject({ set: "ai/a2-s3-dialog/invented", contentHash: "hash-1", item: 0, say: "Hallo, hast du am Samstag Zeit?" });
    expect(parseDialogAudioMap(JSON.parse(JSON.stringify(map))).ok).toBe(true);
  });

  it("skips lines that have no audio yet", () => {
    expect(exportDialogAudio([row(bareKey)]).lines).toEqual([]);
  });
});

describe("parseDialogAudioMap", () => {
  it("refuses another schema, unknown fields and keys outside the bank audio folder", () => {
    expect(parseDialogAudioMap({ schema: 2, lines: [] }).ok).toBe(false);
    const line = exportDialogAudio([row(voicedKey)]).lines[0];
    expect(parseDialogAudioMap({ schema: 1, lines: [{ ...line, extra: 1 }] }).ok).toBe(false);
    expect(parseDialogAudioMap({ schema: 1, lines: [{ ...line, audioKey: "../etc/passwd" }] }).ok).toBe(false);
  });
});

describe("planDialogAudio", () => {
  const map = exportDialogAudio([row(voicedKey)]);

  it("writes every mapped line into the same set imported elsewhere (other item id)", () => {
    const plan = planDialogAudio(map, [row(bareKey, { itemId: "item-on-prod" })]);
    expect(plan.unmatched).toEqual([]);
    expect(plan.write.map((w) => [w.itemId, w.turn, w.which, w.audioKey, w.audioMs])).toEqual([
      ["item-on-prod", 0, "DEFAULT", "bank/audio/el-aaaa.mp3", 2100],
      ["item-on-prod", 1, "DEFAULT", "bank/audio/bbbb.mp3", 1500],
      ["item-on-prod", 1, "ALT", "bank/audio/cccc.mp3", null],
    ]);
  });

  it("changes nothing on a second run and keeps other audio a line already has", () => {
    expect(planDialogAudio(map, [row(voicedKey)])).toMatchObject({ write: [], same: 3, kept: [], unmatched: [] });
    const other: ItemKey = { ...voicedKey, turns: [{ line: { say: "Hallo, hast du am Samstag Zeit?", audioKey: "bank/audio/other.mp3" } }, ...(voicedKey as { turns: unknown[] }).turns.slice(1)] } as ItemKey;
    const plan = planDialogAudio(map, [row(other)]);
    expect(plan.kept).toHaveLength(1);
    expect(plan.same).toBe(2);
    expect(plan.write).toEqual([]);
  });

  it("matches nothing when the set changed (other hash), the line is gone or its text differs", () => {
    expect(planDialogAudio(map, [row(bareKey, { contentHash: "hash-2" })]).unmatched).toHaveLength(3);
    const shorter: ItemKey = { kind: "DIALOG", voice: "C", turns: [{ line: { say: "Hallo, hast du am Samstag Zeit?" } }] };
    const plan = planDialogAudio(map, [row(shorter)]);
    expect(plan.write).toHaveLength(1);
    expect(plan.unmatched).toHaveLength(2);
    const edited: ItemKey = { kind: "DIALOG", voice: "C", turns: [{ line: { say: "Hallo, hast du Zeit?" } }] };
    expect(planDialogAudio(map, [row(edited)]).unmatched[0]).toMatch(/text differs/);
  });
});
