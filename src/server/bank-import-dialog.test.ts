import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/db", () => ({ db: new Proxy({}, { get: () => () => { throw new Error("database reached"); } }) }));
vi.mock("@/lib/tts", () => ({ synthesize: vi.fn(), ttsAvailable: () => false }));

import { DIALOG_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import type { DialogKey } from "@/lib/exam/types";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import { dialogLinesWithoutAudio, writeDialogLineAudio } from "./bank-import";

/* The partner-audio pass of `pnpm bank:tts` (plan 2026-12-04 step 6, P5.2) against the fake database. */

const fake: FakeDbState = { results: [], calls: [] };
const x = proxyDb(fake) as never;
/** A stand-in for `db.transaction`: runs the callback on the fake, which records every call. */
const tx = { transaction: async (cb: (t: unknown) => Promise<unknown>) => cb(proxyDb(fake)) } as never;
const dialect = new PgDialect();

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
});

const script = () => structuredClone(DIALOG_SET_EXAMPLE.items[0].key) as unknown as DialogKey;
const content = DIALOG_SET_EXAMPLE.items[0].content;

describe("dialogLinesWithoutAudio", () => {
  it("lists per dialogue item the lines without audio, with the set key, the partner and the voice", async () => {
    const partly = script();
    for (const t of partly.turns) t.line.audioKey = "bank/audio/x.mp3";
    const done = script();
    for (const t of done.turns) {
      t.line.audioKey = "bank/audio/x.mp3";
      if (t.alt) t.alt.line.audioKey = "bank/audio/y.mp3";
    }
    fake.results = [
      [
        { itemId: "i1", orgId: "o1", setKey: "ai/a", content, key: script() },
        { itemId: "i2", orgId: "o1", setKey: null, content, key: partly },
        { itemId: "i3", orgId: "o2", setKey: "ai/c", content, key: done },
      ],
    ];
    const pending = await dialogLinesWithoutAudio(x);
    expect(pending.map((p) => [p.itemId, p.orgId, p.setKey, p.partner, p.voice, p.missing.length])).toEqual([
      ["i1", "o1", "ai/a", "Jonas", "C", 7],
      ["i2", "o1", null, "Jonas", "C", 2],
    ]);
    expect(pending[1].missing).toEqual([
      { turn: 1, which: "ALT", say: partly.turns[1].alt!.line.say },
      { turn: 3, which: "ALT", say: partly.turns[3].alt!.line.say },
    ]);
    const where = dialect.sqlToQuery(fake.calls.find(([op]) => op === "where")![1][0] as never);
    expect(where.sql).toContain(`"answer_key"->>'kind' = 'DIALOG'`);
    expect(where.sql).toContain(`"status" <> $1`);
    expect(where.params).toEqual(["RETIRED"]);
  });
});

describe("writeDialogLineAudio", () => {
  it("writes one line's audio under a row lock, every other field of the script untouched", async () => {
    const key = script();
    fake.results = [[{ key }]];
    expect(await writeDialogLineAudio("i1", 3, "ALT", { key: "bank/audio/z.mp3", durationMs: 5100 }, tx)).toBe(true);
    expect(fake.calls.some(([op, args]) => op === "for" && args[0] === "update")).toBe(true);
    const set = fake.calls.find(([op]) => op === "set")![1][0] as { answerKey: DialogKey; updatedAt: Date };
    const expected = script();
    expected.turns[3].alt!.line = { ...expected.turns[3].alt!.line, audioKey: "bank/audio/z.mp3", audioMs: 5100 };
    expect(set.answerKey).toEqual(expected);
    expect(set.updatedAt).toBeInstanceOf(Date);
    expect(fake.calls.filter(([op]) => op === "update")).toHaveLength(1);
  });

  it("is idempotent: a line that already has audio is left alone and nothing is written", async () => {
    const key = script();
    key.turns[0].line.audioKey = "bank/audio/first.mp3";
    fake.results = [[{ key }]];
    expect(await writeDialogLineAudio("i1", 0, "DEFAULT", { key: "bank/audio/second.mp3", durationMs: 1 }, tx)).toBe(false);
    expect(fake.calls.some(([op]) => op === "update" || op === "set")).toBe(false);
  });

  it("writes nothing for a missing item, a turn the script lacks or an alternative it lacks", async () => {
    fake.results = [[]];
    expect(await writeDialogLineAudio("gone", 0, "DEFAULT", { key: "k", durationMs: 1 }, tx)).toBe(false);
    fake.results = [[{ key: script() }]];
    expect(await writeDialogLineAudio("i1", 0, "ALT", { key: "k", durationMs: 1 }, tx)).toBe(false);
    expect(fake.calls.some(([op]) => op === "update")).toBe(false);
  });
});
