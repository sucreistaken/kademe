import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Where a finished exam recording lands (plan 2026-12-04 step 6, P1.3): a dialogue turn's recording on its own turn
 * (through the dialogue server, under the answer's row lock), every other recording on `answer.mediaAssetId` as before.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));
const io = vi.hoisted(() => ({
  attached: [] as unknown[],
  attachResult: true,
  reopened: [] as string[],
}));
vi.mock("@/server/dialog-turn", () => ({
  attachDialogRecording: async (asset: unknown) => {
    io.attached.push(asset);
    return io.attachResult;
  },
}));
vi.mock("@/lib/exam-results", () => ({
  reopenGradingForMedia: async (id: string) => {
    io.reopened.push(id);
  },
}));

import { languageExamModule } from "./module";

const asset = (over: Record<string, unknown>) =>
  ({ id: "m1", orgId: "o1", attemptId: "at1", sectionRunId: "sr1", itemResponseId: "ir1", storageKey: "k", mime: "audio/webm", status: "READY", dialogTurn: null, ...over }) as never;

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  io.attached = [];
  io.attachResult = true;
  io.reopened = [];
});

describe("onMediaComplete", () => {
  it("attaches a dialogue turn's recording to turns[2], never to mediaAssetId, and reopens the grading", async () => {
    await languageExamModule.attempts.onMediaComplete(asset({ id: "m7", dialogTurn: 2 }));
    expect(io.attached).toEqual([expect.objectContaining({ id: "m7", itemResponseId: "ir1", dialogTurn: 2 })]);
    expect(io.reopened).toEqual(["ir1"]);
    // No write of its own: the answer is changed only by the dialogue server.
    expect(fake.calls.filter(([m]) => m === "update" || m === "set")).toEqual([]);
  });

  it("a second recording for a turn that has one changes nothing and reopens nothing", async () => {
    io.attachResult = false;
    await languageExamModule.attempts.onMediaComplete(asset({ dialogTurn: 0 }));
    expect(io.reopened).toEqual([]);
  });

  it("a monologue recording still becomes answer.mediaAssetId and supersedes a typed alternative", async () => {
    fake.results = [[{ id: "ir1", answer: { text: "getippt", usedTextAlternative: true } }], []];
    await languageExamModule.attempts.onMediaComplete(asset({ id: "m9" }));
    expect(io.attached).toEqual([]);
    const set = fake.calls.find(([m]) => m === "set")?.[1][0] as { answer: unknown };
    expect(set.answer).toEqual({ text: "getippt", mediaAssetId: "m9" });
    expect(io.reopened).toEqual(["ir1"]);
  });
});
