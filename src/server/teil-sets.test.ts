import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/db", () => ({ db: {} }));

import type { Executor } from "@/db/executor";
import { teilFormatOf } from "@/lib/exam/teil/format";
import { parseTeilSetFile } from "@/lib/exam/teil/set-file";
import { DIALOG_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import { teilPart } from "@/lib/exam/teil/template";
import type { DialogKey, ItemContent, ItemKey } from "@/lib/exam/types";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import { itemRows } from "./teil-import";
import { isServableSet, loadServableSets, teilSetServability, teilStockCounts } from "./teil-sets";

const fake: FakeDbState = { results: [], calls: [] };
const x = proxyDb(fake) as Executor;
const dialect = new PgDialect();
const wheres = () => fake.calls.filter(([op]) => op === "where").map(([, args]) => dialect.sqlToQuery(args[0] as never));

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
});

const set = (
  over: Partial<{ id: string; key: string; version: number; level: string; part: string; format: string; source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI"; status: string; instruction: string }> = {},
) => ({
  id: "s1",
  key: "official/a/lesen-1",
  version: 1,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "OFFICIAL" as const,
  status: "APPROVED",
  instruction: "",
  ...over,
});
const approved = [{ status: "APPROVED" }];
/** B1 Hören 1's format as the template has it now (it moved from MC3 to TF in 77671a4): a listening part, served. */
const B1_H1_FORMAT = teilPart("B1", "H1")!.components[0].format;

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
    const h = set({ part: "H1", format: B1_H1_FORMAT });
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

  describe("a dialogue (step 6): every partner line needs its audio", () => {
    const a2s3 = set({ key: "ai/example/a2-s3-dialog-ausflug", level: "A2", part: "S3", format: "DIALOG", source: "AI" });
    /** The example's script with audio on every line, then `unvoice` takes some away. */
    const script = (unvoice: (key: DialogKey) => void = () => {}): DialogKey => {
      const key = structuredClone(DIALOG_SET_EXAMPLE.items[0].key) as DialogKey;
      key.turns.forEach((t, k) => {
        t.line.audioKey = `bank/audio/${k}.mp3`;
        t.line.audioMs = 3000;
        if (t.alt) Object.assign(t.alt.line, { audioKey: `bank/audio/${k}-alt.mp3`, audioMs: 3500 });
      });
      unvoice(key);
      return key;
    };

    it("serves a voiced dialogue", () => {
      expect(isServableSet(a2s3, [{ status: "APPROVED", key: script() }], [])).toBe(true);
    });

    it("refuses an unvoiced dialogue, a missing default line and a missing alternative line", () => {
      expect(isServableSet(a2s3, [{ status: "APPROVED", key: DIALOG_SET_EXAMPLE.items[0].key as DialogKey }], [])).toBe(false);
      expect(isServableSet(a2s3, [{ status: "APPROVED", key: script((k) => delete k.turns[2].line.audioKey) }], [])).toBe(false);
      expect(isServableSet(a2s3, [{ status: "APPROVED", key: script((k) => delete k.turns[3].alt!.line.audioKey) }], [])).toBe(false);
    });

    it("never asks other keys for audio", () => {
      expect(isServableSet(set(), [{ status: "APPROVED", key: { kind: "NONE" } }], [])).toBe(true);
      expect(isServableSet(set(), [{ status: "APPROVED", key: null }], [])).toBe(true);
    });

    it("the doc's example imports through itemRows with its script unchanged and as a dialogue", () => {
      const r = parseTeilSetFile(DIALOG_SET_EXAMPLE);
      if (!r.ok) throw new Error(r.errors.join("; "));
      const media = { image: () => ({ storageKey: "", w: 0, h: 0, alt: "" }), audio: () => undefined };
      const [row] = itemRows(r.file, "org-1", media, {});
      expect(row.answerKey).toEqual(DIALOG_SET_EXAMPLE.items[0].key);
      expect(row.content).toEqual(DIALOG_SET_EXAMPLE.items[0].content);
      expect(teilFormatOf({ type: row.type!, skillTag: row.skillTag!, content: row.content as ItemContent })).toBe("DIALOG");
      // Unvoiced as imported: not servable until `pnpm bank:tts` has written every line's audio.
      expect(isServableSet(a2s3, [{ status: row.status!, key: row.answerKey as ItemKey }], [])).toBe(false);
    });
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
    expect(await loadServableSets("org-1", [], x)).toEqual({ sets: [], partners: [], rows: [] });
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

  it("reads each item's key with its status, and leaves out a dialogue whose lines have no audio yet", async () => {
    const unvoiced = structuredClone(DIALOG_SET_EXAMPLE.items[0].key) as DialogKey;
    fake.results = [
      [set({ id: "d1", key: "ai/example/a2-s3-dialog-ausflug", level: "A2", part: "S3", format: "DIALOG", source: "AI" })],
      [{ id: "i1", setId: "d1", teilOrder: 0, orderInStimulus: 0, status: "APPROVED", key: unvoiced }],
      [],
    ];
    expect(await loadServableSets("org-1", [{ level: "A2", id: "S3" }], x)).toEqual({ sets: [], partners: [], rows: [] });
    const itemSelect = fake.calls.filter(([op]) => op === "select")[1][1][0] as Record<string, unknown>;
    expect(Object.keys(itemSelect)).toContain("key");
  });

  it("stops after the sets query when there is none", async () => {
    fake.results = [[]];
    expect(await loadServableSets("org-1", [{ level: "B1", id: "L1" }], x)).toEqual({ sets: [], partners: [], rows: [] });
    expect(wheres()).toHaveLength(1);
  });

  it("keeps servable sets only, by key, with their rows by set then teil_order (null last)", async () => {
    fake.results = [
      [
        set({ id: "sB", key: "official/b/lesen-1" }),
        set({ id: "sA", key: "official/a/lesen-1" }),
        set({ id: "sH", key: "official/a/hoeren-1", part: "H1", format: B1_H1_FORMAT }),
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

  describe("split official tasks (B1 Hören 1 serves true/false; its choice half is a partner)", () => {
    const TWO = "Sie hören nun fünf kurze Texte. Zu jedem Text lösen Sie zwei Aufgaben.";
    const tfItem = (id: string, setId: string, stimulusId: string, order: number) => ({ id, setId, stimulusId, teilOrder: order, orderInStimulus: 0, status: "APPROVED" });
    const clip = (id: string, setId: string, audioKey: string, textHash: string) => ({ id, setId, audioKey, speakers: null, textHash });
    const statement = { type: "TRUE_FALSE_NG", content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Text" }] }, key: { kind: "TFNG", answers: { s1: "R" } } };

    it("loads the unserved half as a partner, marks a pair's rows with their clip, and draws a short set last", async () => {
      fake.results = [
        [
          { ...set({ id: "xTf", key: "publisher/x/hoeren-1-tf", part: "H1", format: "TF", source: "PUBLISHER", instruction: TWO }), sourceRef: { part: "Hören Teil 1 (Aufgaben 1, 3, 5, 7, 9)" } },
          { ...set({ id: "xMc", key: "publisher/x/hoeren-1-mc3", part: "H1", format: "MC3", source: "PUBLISHER", instruction: TWO }), sourceRef: { part: "Hören Teil 1 (Aufgaben 2, 4, 6, 8, 10)" } },
          set({ id: "yTf", key: "publisher/y/hoeren-1-tf", part: "H1", format: "TF", source: "PUBLISHER", instruction: TWO }),
          set({ id: "zTf", key: "publisher/z/hoeren-1", part: "H1", format: "TF", source: "PUBLISHER", instruction: "Sie hören fünf Texte." }),
          // A choice set with no served half to ride with, and one without audio: neither is a partner.
          set({ id: "wMc", key: "publisher/w/hoeren-1-mc3", part: "H1", format: "MC3", source: "PUBLISHER" }),
          set({ id: "vMc", key: "publisher/z/hoeren-1-mc3", part: "H1", format: "MC3", source: "PUBLISHER" }),
        ],
        [
          tfItem("x1", "xTf", "cx1", 0),
          tfItem("x2", "xTf", "cx2", 1),
          tfItem("m1", "xMc", "cm1", 0),
          tfItem("m2", "xMc", "cm2", 1),
          tfItem("y1", "yTf", "cy1", 0),
          tfItem("z1", "zTf", "cz1", 0),
          tfItem("w1", "wMc", "cw1", 0),
          tfItem("v1", "vMc", "cv1", 0),
        ],
        [
          clip("cx1", "xTf", "a1", "h1"),
          clip("cx2", "xTf", "a2", "h2"),
          clip("cm1", "xMc", "a1", "h1"),
          clip("cm2", "xMc", "a2", "h2"),
          clip("cy1", "yTf", "a3", "h3"),
          clip("cz1", "zTf", "a4", "h4"),
          clip("cw1", "wMc", "a5", "h5"),
          { id: "cv1", setId: "vMc", audioKey: null, speakers: null, textHash: "h6" },
        ],
        // The items of the one set that promises more than it holds (its units per text).
        [{ setId: "yTf", stimulusId: "cy1", ...statement }],
      ];
      const r = await loadServableSets("org-1", [{ level: "B1", id: "H1" }], x);
      expect(r.sets.map((s) => [s.id, s.lastResort ?? false])).toEqual([
        ["xTf", false],
        ["yTf", true],
        ["zTf", false],
      ]);
      expect(r.partners.map((s) => s.id)).toEqual(["wMc", "xMc"]);
      expect(r.rows.filter((row) => row.stimulusKey !== undefined)).toEqual([
        { id: "x1", setId: "xTf", teilOrder: 0, orderInStimulus: 0, stimulusKey: "a1|h1", firstTask: 1 },
        { id: "x2", setId: "xTf", teilOrder: 1, orderInStimulus: 0, stimulusKey: "a2|h2", firstTask: 1 },
        { id: "m1", setId: "xMc", teilOrder: 0, orderInStimulus: 0, stimulusKey: "a1|h1", firstTask: 2 },
        { id: "m2", setId: "xMc", teilOrder: 1, orderInStimulus: 0, stimulusKey: "a2|h2", firstTask: 2 },
      ]);
      const [, , stimuliWhere, suspects] = wheres();
      expect(stimuliWhere.sql).toContain('"stimuli"."teil_set_id" in');
      expect(suspects.params).toEqual(["yTf"]);
    });

    it("asks for no item contents when no set promises more than it may hold", async () => {
      fake.results = [[set({ id: "zTf", key: "publisher/z/hoeren-1", part: "H1", format: "TF", source: "PUBLISHER" })], [tfItem("z1", "zTf", "cz1", 0)], [clip("cz1", "zTf", "a4", "h4")]];
      const r = await loadServableSets("org-1", [{ level: "B1", id: "H1" }], x);
      expect(r.sets.map((s) => s.id)).toEqual(["zTf"]);
      expect(wheres()).toHaveLength(3);
    });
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
