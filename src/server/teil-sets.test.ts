import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/db", () => ({ db: {} }));

import type { Executor } from "@/db/executor";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import { isServableSet, loadServableSets, teilSetServability, teilStockCounts } from "./teil-sets";

const fake: FakeDbState = { results: [], calls: [] };
const x = proxyDb(fake) as Executor;
const dialect = new PgDialect();
const wheres = () => fake.calls.filter(([op]) => op === "where").map(([, args]) => dialect.sqlToQuery(args[0] as never));

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
});

const set = (over: Partial<{ id: string; key: string; version: number; level: string; part: string; format: string; source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI"; status: string }> = {}) => ({
  id: "s1",
  key: "official/a/lesen-1",
  version: 1,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "OFFICIAL" as const,
  status: "APPROVED",
  ...over,
});
const approved = [{ status: "APPROVED" }];

describe("isServableSet", () => {
  it("serves an approved set of the part's format with approved items", () => {
    expect(isServableSet(set(), approved, [{ audioKey: null, speakers: null }])).toBe(true);
  });

  it("refuses a set that is not APPROVED", () => {
    expect(isServableSet(set({ status: "RETIRED" }), approved, [])).toBe(false);
    expect(isServableSet(set({ status: "DRAFT" }), approved, [])).toBe(false);
  });

  it("refuses a set its part does not serve (another provider's format, unknown part, C2)", () => {
    expect(isServableSet(set({ format: "TF" }), approved, [])).toBe(false);
    expect(isServableSet(set({ part: "L9" }), approved, [])).toBe(false);
    expect(isServableSet(set({ level: "C2" }), approved, [])).toBe(false);
  });

  it("refuses a set without items or with any item not approved (a set is never split)", () => {
    expect(isServableSet(set(), [], [])).toBe(false);
    expect(isServableSet(set(), [{ status: "APPROVED" }, { status: "DRAFT" }], [])).toBe(false);
  });

  it("refuses a listening set with a clip without audio", () => {
    const h = set({ part: "H1", format: "TF" });
    expect(isServableSet(h, approved, [{ audioKey: "bank/audio/a.mp3", speakers: [{ label: "A" }] }])).toBe(true);
    expect(isServableSet(h, approved, [{ audioKey: null, speakers: [{ label: "A" }] }])).toBe(false);
    expect(isServableSet(h, approved, [{ audioKey: null, speakers: null }])).toBe(false);
  });

  it("refuses a set of any part with a spoken stimulus without audio (C1 S5 source)", () => {
    const s5 = set({ level: "C1", part: "S5", format: "AUDIO" });
    expect(isServableSet(s5, approved, [{ audioKey: null, speakers: [{ label: "A" }] }])).toBe(false);
    expect(isServableSet(s5, approved, [{ audioKey: "bank/audio/s.mp3", speakers: [{ label: "A" }] }])).toBe(true);
    expect(isServableSet(s5, approved, [{ audioKey: null, speakers: [] }])).toBe(true);
  });
});

describe("teilSetServability", () => {
  const audio = [{ audioKey: "bank/audio/a.mp3", speakers: [{ label: "A" }] }];

  it("names the first reason a set is not served, or SERVABLE", () => {
    expect(teilSetServability(set(), approved, [])).toBe("SERVABLE");
    expect(teilSetServability(set({ status: "RETIRED" }), approved, [])).toBe("NOT_APPROVED");
    expect(teilSetServability(set({ level: "A1", part: "L1", format: "MC2" }), approved, [])).toBe("FORMAT_NOT_IN_PART");
    expect(teilSetServability(set(), [], [])).toBe("NO_ITEMS");
    expect(teilSetServability(set(), [{ status: "APPROVED" }, { status: "DRAFT" }], [])).toBe("ITEM_NOT_APPROVED");
    expect(teilSetServability(set({ part: "H1", format: "TF" }), approved, [{ audioKey: null, speakers: null }])).toBe("NO_AUDIO");
    expect(teilSetServability(set({ part: "H1", format: "TF" }), approved, audio)).toBe("SERVABLE");
    expect(teilSetServability(set({ level: "C1", part: "S5", format: "AUDIO" }), approved, [{ audioKey: null, speakers: [{ label: "A" }] }])).toBe("NO_AUDIO");
  });

  it("checks in order: status, format, items, item status, audio", () => {
    expect(teilSetServability(set({ status: "DRAFT", format: "TF" }), [], [])).toBe("NOT_APPROVED");
    expect(teilSetServability(set({ format: "TF" }), [], [{ audioKey: null, speakers: [{ label: "A" }] }])).toBe("FORMAT_NOT_IN_PART");
    expect(teilSetServability(set({ part: "H1", format: "TF" }), [], [{ audioKey: null, speakers: null }])).toBe("NO_ITEMS");
    expect(teilSetServability(set({ part: "H1", format: "TF" }), [{ status: "DRAFT" }], [{ audioKey: null, speakers: null }])).toBe("ITEM_NOT_APPROVED");
  });

  it("agrees with isServableSet on every case", () => {
    const cases: Array<Parameters<typeof isServableSet>> = [
      [set(), approved, []],
      [set({ status: "RETIRED" }), approved, []],
      [set({ format: "TF" }), approved, []],
      [set(), [], []],
      [set({ part: "H1", format: "TF" }), approved, [{ audioKey: null, speakers: null }]],
      [set({ part: "H1", format: "TF" }), approved, audio],
    ];
    for (const c of cases) expect(isServableSet(...c)).toBe(teilSetServability(...c) === "SERVABLE");
  });
});

describe("loadServableSets", () => {
  it("asks for nothing without parts", async () => {
    expect(await loadServableSets("org-1", [], x)).toEqual({ sets: [], rows: [] });
    expect(fake.calls).toEqual([]);
  });

  it("asks for the org's approved sets of the given parts and their items and stimuli", async () => {
    fake.results = [[set({ id: "s1" })], [{ id: "i1", setId: "s1", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" }], []];
    await loadServableSets("org-1", [{ level: "B1", id: "L1" }, { level: "B1", id: "L3" }], x);
    const [sets, items, stimuli] = wheres();
    expect(sets.sql).toContain('"teil_sets"."org_id" = $1');
    expect(sets.sql).toContain('"teil_sets"."status" = $2');
    expect(sets.sql).toContain('"teil_sets"."level" = $3');
    expect(sets.sql).toContain('"teil_sets"."part" = $4');
    expect(sets.sql).toContain(" or ");
    expect(sets.params).toEqual(["org-1", "APPROVED", "B1", "L1", "B1", "L3"]);
    expect(items.sql).toContain('"items"."teil_set_id" in');
    expect(items.params).toEqual(["s1"]);
    expect(stimuli.sql).toContain('"stimuli"."teil_set_id" in');
  });

  it("stops after the sets query when there is none", async () => {
    fake.results = [[]];
    expect(await loadServableSets("org-1", [{ level: "B1", id: "L1" }], x)).toEqual({ sets: [], rows: [] });
    expect(wheres()).toHaveLength(1);
  });

  it("keeps servable sets only, by key, with their rows by set then teil_order (null last)", async () => {
    fake.results = [
      [
        set({ id: "sB", key: "official/b/lesen-1" }),
        set({ id: "sA", key: "official/a/lesen-1" }),
        set({ id: "sH", key: "official/a/hoeren-1", part: "H1", format: "TF" }),
        set({ id: "sX", key: "official/x/lesen-1" }),
      ],
      [
        { id: "b2", setId: "sB", teilOrder: 1, orderInStimulus: 2, status: "APPROVED" },
        { id: "a9", setId: "sA", teilOrder: null, orderInStimulus: 0, status: "APPROVED" },
        { id: "b1", setId: "sB", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" },
        { id: "a1", setId: "sA", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" },
        { id: "h1", setId: "sH", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" },
        { id: "x1", setId: "sX", teilOrder: 0, orderInStimulus: 1, status: "DRAFT" },
      ],
      [{ setId: "sH", audioKey: null, speakers: [{ label: "A", voice: "A" }] }],
    ];
    const r = await loadServableSets("org-1", [{ level: "B1", id: "L1" }, { level: "B1", id: "H1" }], x);
    expect(r.sets).toEqual([
      { id: "sA", key: "official/a/lesen-1", level: "B1", part: "L1", format: "MATCH", source: "OFFICIAL" },
      { id: "sB", key: "official/b/lesen-1", level: "B1", part: "L1", format: "MATCH", source: "OFFICIAL" },
    ]);
    expect(r.rows.map((row) => row.id)).toEqual(["a1", "a9", "b1", "b2"]);
    expect(r.rows[0]).toEqual({ id: "a1", setId: "sA", teilOrder: 0, orderInStimulus: 1 });
  });

  it("takes the newest version when two versions of a key stand", async () => {
    fake.results = [
      [set({ id: "v1", version: 1 }), set({ id: "v2", version: 2 })],
      [
        { id: "i1", setId: "v1", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" },
        { id: "i2", setId: "v2", teilOrder: 0, orderInStimulus: 1, status: "APPROVED" },
      ],
      [],
    ];
    const r = await loadServableSets("org-1", [{ level: "B1", id: "L1" }], x);
    expect(r.sets.map((s) => s.id)).toEqual(["v2"]);
    expect(r.rows.map((row) => row.id)).toEqual(["i2"]);
  });
});

describe("teilStockCounts", () => {
  it("counts servable sets per level, part and format, by source", async () => {
    fake.results = [
      [
        set({ id: "a", key: "official/a/l1" }),
        set({ id: "b", key: "publisher/b/l1", source: "PUBLISHER" }),
        set({ id: "c", key: "school/c/l1", source: "SCHOOL" }),
        set({ id: "d", key: "official/d/l3-tf", part: "L3", format: "TF" }),
        set({ id: "e", key: "official/e/l3-mc", part: "L3", format: "MC3" }),
        set({ id: "f", key: "official/f/a1-l1", level: "A1", part: "L1", format: "TF" }),
        set({ id: "g", key: "official/g/empty" }),
      ],
      ["a", "b", "c", "d", "e", "f"].map((id) => ({ id: `${id}1`, setId: id, teilOrder: 0, orderInStimulus: 1, status: "APPROVED" })),
      [],
    ];
    const counts = await teilStockCounts("org-1", x);
    expect(counts).toEqual([
      { level: "A1", part: "L1", format: "TF", sets: 1, bySource: { OFFICIAL: 1 } },
      { level: "B1", part: "L1", format: "MATCH", sets: 3, bySource: { OFFICIAL: 1, PUBLISHER: 1, SCHOOL: 1 } },
      { level: "B1", part: "L3", format: "MC3", sets: 1, bySource: { OFFICIAL: 1 } },
      { level: "B1", part: "L3", format: "TF", sets: 1, bySource: { OFFICIAL: 1 } },
    ]);
    const [where] = wheres();
    expect(where.sql).not.toContain('"level"');
    expect(where.params).toEqual(["org-1", "APPROVED"]);
  });
});
