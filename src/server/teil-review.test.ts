import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/db", () => ({ db: {} }));
const built = vi.hoisted(() => ({ ids: [] as string[], extra: {} as Record<string, unknown> }));
vi.mock("@/lib/exam-flow", () => ({
  buildSnapshot: async (id: string) => {
    built.ids.push(id);
    return { id, content: { kind: "GAP", gaps: [] }, stimulus: null, ...built.extra };
  },
}));
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl: async (key: string) => `signed:${key}` }) }));

import type { Executor } from "@/db/executor";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import { listTeilSets, loadTeilSetPreview, openTeilReviewCount, teilCoverageOf, teilSetUsageOf } from "./teil-review";

const fake: FakeDbState = { results: [], calls: [] };
const x = proxyDb(fake) as Executor;
const dialect = new PgDialect();
const queries = (op: string) => fake.calls.filter(([o]) => o === op).map(([, args]) => dialect.sqlToQuery(args[0] as never));
const wheres = () => queries("where");

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  built.ids = [];
  built.extra = {};
});

const at = new Date("2026-12-04T10:00:00Z");
const setRow = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  key: "ai/b1/lesen-1-a",
  version: 1,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "AI",
  status: "APPROVED",
  verdict: null,
  provider: null,
  title: "Lesen 1",
  note: null,
  reviewedAt: null,
  reviewer: null,
  createdAt: at,
  ...over,
});
const matchItem = (id: string, setId = "s1") => ({
  id,
  setId,
  level: "B1",
  part: "L1",
  type: "MATCHING",
  content: { kind: "MATCHING", left: [{ id: "l1", text: "a" }, { id: "l2", text: "b" }], right: [{ id: "r1", text: "x" }, { id: "r2", text: "y" }] },
  key: { kind: "MATCHING", pairs: { l1: "r1", l2: "r2" } },
});
const response = (over: Record<string, unknown>) => ({ setId: "s1", itemId: "i1", runId: "run1", servedAt: at, score: 1, notReached: false, grading: null, teil: null, ...over });

describe("teilSetUsageOf", () => {
  it("asks for nothing without sets", async () => {
    expect((await teilSetUsageOf("org-1", [], x)).size).toBe(0);
    expect(fake.calls).toEqual([]);
  });

  it("counts the runs that served a set, not its responses, and scores units right over units served", async () => {
    const later = new Date("2026-12-05T10:00:00Z");
    fake.results = [
      [matchItem("i1"), matchItem("i2")],
      [
        response({ itemId: "i1", runId: "run1", score: 1 }),
        response({ itemId: "i2", runId: "run1", score: 0.5 }),
        response({ itemId: "i1", runId: "run2", score: 0, notReached: true, servedAt: later }),
      ],
    ];
    const usage = (await teilSetUsageOf("org-1", ["s1", "s2"], x)).get("s1")!;
    expect(usage.sittings).toBe(2);
    expect(usage.lastServedAt).toEqual(later);
    expect(usage.objective).toEqual({ share: 3 / 6, units: 6 });
    expect(usage.productive).toBeNull();
  });

  it("gives a set nobody sat zero usage", async () => {
    fake.results = [[matchItem("i1")], []];
    expect((await teilSetUsageOf("org-1", ["s1"], x)).get("s1")).toEqual({ sittings: 0, lastServedAt: null, objective: { share: null, units: 0 }, productive: null });
  });

  it("reads submitted runs of the org's sets only", async () => {
    fake.results = [[], []];
    await teilSetUsageOf("org-1", ["s1"], x);
    const [setItems, responses] = wheres();
    expect(setItems.sql).toContain('"teil_sets"."org_id" = $1');
    expect(responses.sql).toContain('"teil_sets"."org_id" = $1');
    expect(responses.sql).toContain('"section_runs"."submitted_at" is not null');
    expect(responses.params).toEqual(["org-1", "s1"]);
  });

  it("scores a writing set by its decided Teil gradings and counts an old-engine grading as graded only", async () => {
    const bands = { task_content: 4, coherence: 4, lexis: 4, grammar: 4, register: 4 };
    const writing = { id: "w1", setId: "s1", level: "A1", part: "W2", type: "WRITING_PROMPT", content: { kind: "WRITING", minWords: 30, maxWords: 50 }, key: { kind: "NONE" } };
    fake.results = [
      [writing],
      [
        response({ itemId: "w1", runId: "r1", score: null, teil: true, grading: { status: "CONFIRMED", teilProposal: null, teilBands: { bands } } }),
        response({ itemId: "w1", runId: "r2", score: null, teil: true, grading: { status: "AI_PROPOSED", teilProposal: null, teilBands: null } }),
        response({ itemId: "w1", runId: "r3", score: null, teil: false, grading: { status: "CONFIRMED", teilProposal: null, teilBands: null } }),
        response({ itemId: "w1", runId: "r4", score: null }),
      ],
    ];
    const usage = (await teilSetUsageOf("org-1", ["s1"], x)).get("s1")!;
    expect(usage.sittings).toBe(4);
    expect(usage.objective).toBeNull();
    expect(usage.productive).toEqual({ graded: 2, share: 1 });
  });
});

describe("teilCoverageOf", () => {
  it("reads the org's sets, their items, stimuli and submitted sittings", async () => {
    fake.results = [
      [setRow(), setRow({ id: "s2", key: "ai/b1/lesen-1-b" })],
      [
        { setId: "s1", status: "APPROVED" },
        { setId: "s2", status: "APPROVED" },
      ],
      [],
      [{ setId: "s1", sittings: 3 }],
    ];
    const rows = await teilCoverageOf("org-1", x);
    const b1l1 = rows.find((r) => r.level === "B1" && r.part === "L1")!;
    expect(b1l1).toMatchObject({ servable: 2, neverServed: 1, toReview: 2 });
    const all = wheres();
    expect(all).toHaveLength(4);
    for (const w of all) expect(w.sql).toContain('"teil_sets"."org_id" = $1');
    expect(all[3].sql).toContain('"section_runs"."submitted_at" is not null');
  });

  it("reads the items' scripts as well, so a dialogue whose partner lines have no audio is not servable", async () => {
    const dialogue = setRow({ id: "d1", key: "ai/b1-s4-dialog/fragen-1", part: "S4", format: "DIALOG" });
    const turns = [{ line: { say: "Erzählen Sie bitte ein Beispiel." } }, { line: { say: "Was würden Sie ändern?" } }, { line: { say: "Und was sagen Sie dazu?" } }];
    const voiced = (k: number) => ({ kind: "DIALOG", voice: "D", turns: turns.map((t, i) => (i < k ? { line: { ...t.line, audioKey: `bank/audio/${i}.wav`, audioMs: 4000 } } : t)) });
    fake.results = [[dialogue], [{ setId: "d1", status: "APPROVED", key: voiced(2) }], [], []];
    const part = (await teilCoverageOf("org-1", x)).find((r) => r.level === "B1" && r.part === "S4")!;
    expect(part).toMatchObject({ servable: 0, unserved: { NO_AUDIO: 1 } });
    const itemSelect = fake.calls.filter(([op]) => op === "select")[1][1][0] as Record<string, unknown>;
    expect(Object.keys(itemSelect)).toContain("key");

    fake.results = [[dialogue], [{ setId: "d1", status: "APPROVED", key: voiced(3) }], [], []];
    expect((await teilCoverageOf("org-1", x)).find((r) => r.level === "B1" && r.part === "S4")).toMatchObject({ servable: 1 });
  });
});

describe("listTeilSets", () => {
  it("filters the newest version of each key of the org and builds each row", async () => {
    fake.results = [[setRow()], [{ setId: "s1", status: "APPROVED" }], [], [matchItem("i1")], []];
    const rows = await listTeilSets("org-1", { level: "B1", source: "AI", review: "OPEN" }, x);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "s1", servability: "SERVABLE", verdict: null, usage: { sittings: 0 } });
    const all = wheres();
    expect(all).toHaveLength(5);
    for (const w of all) expect(w.sql).toContain('"teil_sets"."org_id" = $1');
    expect(all[0].sql).toContain('not exists (select 1 from "teil_sets" "newer_version"');
    expect(all[0].sql).toContain('"teil_sets"."review_verdict" is null');
    expect(all[0].params).toEqual(["org-1", "B1", "AI", "APPROVED"]);
    expect(fake.calls.find(([op]) => op === "limit")?.[1]).toEqual([200]);
  });

  it("stops after the list when nothing matches", async () => {
    fake.results = [[]];
    expect(await listTeilSets("org-1", { review: "ALL" }, x)).toEqual([]);
    expect(wheres()).toHaveLength(1);
  });
});

describe("openTeilReviewCount", () => {
  it("counts the org's open AI sets", async () => {
    fake.results = [[{ n: 7 }]];
    expect(await openTeilReviewCount("org-1", x)).toBe(7);
    const [w] = wheres();
    expect(w.sql).toContain('"teil_sets"."org_id" = $1');
    expect(w.params).toEqual(["org-1", "AI", "APPROVED"]);
  });
});

describe("loadTeilSetPreview", () => {
  it("is null for another org's set", async () => {
    fake.results = [[]];
    expect(await loadTeilSetPreview("org-1", "s-other", x)).toBeNull();
    const [w] = wheres();
    expect(w.sql).toContain('"teil_sets"."org_id" = $1');
    expect(w.params).toEqual(["org-1", "s-other"]);
  });

  it("serves the snapshots in set order, with every version and the row", async () => {
    fake.results = [
      [{ ...setRow(), instruction: "Lesen Sie.", licenseNote: "", sourceRef: null, blind: { agreed: true, solver: "x" } }],
      [
        { id: "s1", version: 2, status: "APPROVED", verdict: null },
        { id: "s0", version: 1, status: "RETIRED", verdict: null },
      ],
      [{ id: "i2" }, { id: "i1" }],
      [{ setId: "s1", status: "APPROVED" }],
      [],
      [matchItem("i1")],
      [],
    ];
    const preview = await loadTeilSetPreview("org-1", "s1", x);
    expect(preview?.snapshots.map((s) => s.id)).toEqual(["i2", "i1"]);
    expect(built.ids).toEqual(["i2", "i1"]);
    expect(preview?.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(preview?.row).toMatchObject({ id: "s1", servability: "SERVABLE" });
    expect(preview?.part).toMatchObject({ level: "B1", id: "L1" });
    const order = queries("orderBy");
    expect(order.at(-1)?.sql).toBe('"items"."teil_order" asc nulls last');
    for (const w of wheres()) expect(w.sql).toContain('"teil_sets"."org_id" = $1');
  });

  it("signs a dialogue's partner lines, default and alternative, by their audio keys", async () => {
    built.extra = {
      content: { kind: "SPEAKING", thinkSeconds: 15, answerSeconds: 80, maxTakes: 1, dialog: { partner: "Lea", turns: [{ answerSeconds: 40 }, { answerSeconds: 40 }] } },
      key: { kind: "DIALOG", voice: "D", turns: [{ line: { say: "Erste Frage?", audioKey: "bank/audio/l0.wav" } }, { line: { say: "Zweite Frage?" }, alt: { line: { say: "Andere Frage?", audioKey: "bank/audio/a1.wav" }, when: { any: ["nein"] } } }] },
    };
    fake.results = [
      [{ ...setRow({ part: "S3", level: "A2", format: "DIALOG" }), instruction: "Sprechen Sie.", licenseNote: "", sourceRef: null, blind: null }],
      [{ id: "s1", version: 1, status: "APPROVED", verdict: null }],
      [{ id: "i1" }],
      [{ setId: "s1", status: "APPROVED" }],
      [],
      [],
      [],
    ];
    const preview = await loadTeilSetPreview("org-1", "s1", x);
    expect(preview?.media.i1).toEqual({ audioUrl: null, imageUrls: {}, lineUrls: { "bank/audio/l0.wav": "signed:bank/audio/l0.wav", "bank/audio/a1.wav": "signed:bank/audio/a1.wav" } });
  });
});
