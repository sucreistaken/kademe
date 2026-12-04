import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl: async (key: string) => `https://signed/${key}` }) }));

import { loadResultView } from "./panel";

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
});

const head = {
  assessment: { id: "a1", orgId: "o1" },
  exam: { blueprintId: "b1", blueprintName: "Abschlusstest A2", blueprintSnapshot: { sections: [{ section: "SPEAKING", enabled: true }] }, mode: "COURSE_TEST", claimedLevel: null },
  candidate: { id: "c1", fullName: "Anna Muster" },
  attempt: { id: "t1" },
  result: null,
};
const run = { id: "run-s", section: "SPEAKING", orderIndex: 0 };
const asset = (id: string, status = "READY") => ({ id, storageKey: `media/${id}.webm`, status });

/** The params of every `where` the loader sent, rendered as SQL. */
const whereParams = () =>
  fake.calls
    .filter(([op]) => op === "where")
    .map(([, args]) => new PgDialect().sqlToQuery(args[0] as never).params);

describe("loadResultView, a dialogue answer", () => {
  it("loads the media, signed URLs and transcripts of every turn's recording, besides a monologue's", async () => {
    const dialogue = {
      id: "r1",
      sectionRunId: "run-s",
      sequence: 1,
      answer: { turns: [{ mediaAssetId: "m0" }, { mediaAssetId: "m1" }, { text: "getippt" }, { mediaAssetId: "m3" }, { mediaAssetId: "m4" }, { mediaAssetId: "m5" }] },
    };
    const monologue = { id: "r2", sectionRunId: "run-s", sequence: 2, answer: { mediaAssetId: "mm" } };
    const media = ["m0", "m1", "m3", "m4", "m5", "mm"].map((id) => asset(id));
    const transcripts = [{ mediaAssetId: "m1", text: "Ja, gerne.", words: [] }];
    // head, runs, responses, gradings (none: no revisions), media, transcripts (no result: no result revisions; no users).
    fake.results = [[head], [run], [dialogue, monologue], [], media, transcripts];

    const view = await loadResultView("o1", "a1");

    const ids = ["m0", "m1", "m3", "m4", "m5", "mm"];
    const params = whereParams();
    // The media query and the transcript query each ask for all six recordings.
    expect(params.filter((p) => ids.every((id) => p.includes(id)))).toHaveLength(2);
    expect(Object.keys(view!.mediaUrls).sort()).toEqual(ids);
    expect(view!.mediaUrls.m3).toBe("https://signed/media/m3.webm");
    expect(view!.transcripts).toEqual(transcripts);
  });

  it("signs only playable recordings and asks for no media when no answer holds one", async () => {
    fake.results = [[head], [run], [{ id: "r1", sectionRunId: "run-s", sequence: 1, answer: { turns: [{ mediaAssetId: "m0" }, { mediaAssetId: "m1" }] } }], [], [asset("m0", "UPLOADING"), asset("m1", "INCOMPLETE")], []];
    const view = await loadResultView("o1", "a1");
    expect(Object.keys(view!.mediaUrls)).toEqual(["m1"]);

    fake.results = [[head], [run], [{ id: "r1", sectionRunId: "run-s", sequence: 1, answer: { turns: [{ text: "Hallo" }, { closedEmpty: true }] } }], []];
    fake.calls = [];
    const typedOnly = await loadResultView("o1", "a1");
    expect(typedOnly!.media).toEqual([]);
    expect(typedOnly!.transcripts).toEqual([]);
    // head, runs, responses, gradings: no media or transcript query.
    expect(fake.calls.filter(([op]) => op === "where")).toHaveLength(4);
  });
});
