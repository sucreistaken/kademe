import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const dbFake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(dbFake) }));

import { auditLogs, items, stimuli, teilSets } from "@/db/schema";
import type { Executor } from "@/db/executor";
import type { EditDraft } from "@/lib/exam/teil/edit";
import { setContentHash } from "@/lib/exam/teil/set-file";
import type { ItemContent, ItemKey } from "@/lib/exam/types";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import {
  editRefusal,
  editSetOf,
  fileOfRows,
  isSpoken,
  judgeEdit,
  loadStoredVersion,
  panelWaive,
  panelWriteOf,
  restoreTeilSetVersion,
  saveTeilSetEdit,
  StaleVersionError,
  writePanelVersion,
  type StoredVersion,
} from "./teil-edit";
import { pictureToken, pictureTokenValid } from "./teil-picture";

const ORG = "o1";
const PIC = `bank/images/${"ab".repeat(8)}.webp`;
const NEW_PIC = `bank/images/${"cd".repeat(8)}.webp`;
const AUDIO = `bank/audio/${"ef".repeat(16)}.mp3`;
const at = new Date("2026-12-10T08:00:00Z");

type SetRow = StoredVersion["set"];
type StimulusRow = StoredVersion["stimuli"][number];
type ItemRow = StoredVersion["items"][number];

const setRow = (over: Partial<SetRow> = {}): SetRow => ({
  id: "set-v2",
  orgId: ORG,
  key: "official/invented/lesen-3",
  version: 2,
  level: "B1",
  part: "L3",
  format: "TF",
  source: "OFFICIAL",
  provider: "invented",
  sourceRef: { file: "invented.pdf", exam: "Test 1", part: "Lesen 3" },
  licenseNote: "invented",
  title: "Lesen 3",
  instruction: "Lesen Sie den Text.",
  status: "APPROVED",
  contentHash: "import-hash-2",
  blind: { agreed: true, solver: "x" },
  reviewedBy: null,
  reviewedAt: null,
  reviewVerdict: null,
  reviewNote: null,
  editedBy: null,
  editedAt: null,
  createdAt: at,
  updatedAt: at,
  ...over,
});

const stimulusRow = (over: Partial<StimulusRow> = {}): StimulusRow => ({
  id: "st1",
  orgId: ORG,
  section: "READING",
  level: "B1",
  title: "Ein Tag auf dem Markt",
  body: "Jeden Samstag kommt Frau Weber auf den Markt. Sie kauft Obst und Brot.",
  topic: "Alltag",
  speakers: null,
  audioKey: null,
  audioMime: null,
  audioDurationMs: null,
  audioSourceHash: null,
  maxPlays: null,
  origin: "TEACHER",
  aiRunId: null,
  seedKey: "seed-st1",
  courseForm: null,
  teilSetId: "set-v2",
  teilOrder: 0,
  images: [{ storageKey: PIC, w: 640, h: 480, alt: "Ein Markt" }],
  createdBy: null,
  createdAt: at,
  ...over,
});

const itemRow = (over: Partial<ItemRow> = {}): ItemRow => ({
  id: "it1",
  orgId: ORG,
  section: "READING",
  level: "B1",
  difficulty: 0.2,
  type: "TRUE_FALSE_NG",
  skillTag: "reading.detail",
  stimulusId: "st1",
  orderInStimulus: 1,
  prompt: "Richtig oder falsch?",
  content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Frau Weber geht am Samstag auf den Markt." }, { id: "s2", text: "Sie kauft Fleisch." }] } as ItemContent,
  answerKey: { kind: "TFNG", answers: { s1: "R", s2: "F" } } as ItemKey,
  rubric: null,
  explanation: null,
  points: 1,
  status: "APPROVED",
  origin: "TEACHER",
  aiRunId: null,
  createdBy: null,
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
  exposureCount: 12,
  seedKey: "seed-it1",
  courseForm: "B1.1:A",
  courseOrder: 3,
  teilSetId: "set-v2",
  teilOrder: 0,
  createdAt: at,
  updatedAt: at,
  ...over,
});

const stored = (over: Partial<StoredVersion> = {}): StoredVersion => ({
  set: setRow(),
  stimuli: [stimulusRow()],
  items: [itemRow()],
  newest: { id: "set-v2", version: 2 },
  versions: [
    { key: "official/invented/lesen-3", version: 2, contentHash: "import-hash-2", status: "APPROVED", reviewVerdict: null, editedAt: null },
    { key: "official/invented/lesen-3", version: 1, contentHash: "import-hash-1", status: "RETIRED", reviewVerdict: null, editedAt: null },
  ],
  editorName: null,
  ...over,
});

const draftOf = (v: StoredVersion): EditDraft => {
  const base = editSetOf(v);
  return {
    instruction: base.instruction,
    stimuli: base.stimuli.map((s) => ({ id: s.id, title: s.title, body: s.body, images: s.images.map((i) => ({ ...i })) })),
    items: base.items.map((i) => ({ id: i.id, prompt: i.prompt, content: structuredClone(i.content), key: structuredClone(i.key) })),
  };
};

describe("judgeEdit: an edit is an import of a changed set", () => {
  it("makes the next version of the key from the edited texts and key", () => {
    const v = stored();
    const d = draftOf(v);
    d.stimuli[0].body = "Jeden Samstag geht Frau Weber auf den Markt am Rathaus. Sie kauft Obst und Brot.";
    d.items[0].key = { kind: "TFNG", answers: { s1: "R", s2: "R" } };
    const r = judgeEdit(v, d, {});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.version).toBe(3);
    expect(r.edited.items[0].key).toEqual({ kind: "TFNG", answers: { s1: "R", s2: "R" } });
    expect(r.file.stimuli[0].body).toContain("am Rathaus");
  });

  it("says when nothing changed", () => {
    expect(judgeEdit(stored(), draftOf(stored()), {})).toEqual({ ok: false, code: "NO_CHANGE" });
  });

  it("refuses with each reason at its place: an item rule, a locked field, a picture without its upload", () => {
    const v = stored();
    const d = draftOf(v);
    d.items[0].key = { kind: "TFNG", answers: { s1: "R", s2: "NG" } };
    const rule = judgeEdit(v, d, {});
    expect(rule).toMatchObject({ ok: false, code: "REFUSED", problems: [{ code: "ITEM", at: { item: "it1" }, problem: { code: "TFNG_TWO_WAY_NG" } }] });

    const locked = draftOf(v);
    (locked.items[0].content as Extract<ItemContent, { kind: "TFNG" }>).statements.pop();
    expect(judgeEdit(v, locked, {})).toMatchObject({ ok: false, code: "REFUSED", problems: [{ code: "LOCKED" }] });

    const added = draftOf(v);
    added.stimuli[0].images.push({ storageKey: NEW_PIC, w: 800, h: 600, alt: "Ein Stand" });
    expect(judgeEdit(v, added, { [NEW_PIC]: "123.forged" })).toMatchObject({ ok: false, code: "REFUSED", problems: [{ code: "PICTURE_UPLOAD" }] });
    expect(judgeEdit(v, added, { [NEW_PIC]: pictureToken({ storageKey: NEW_PIC, w: 800, h: 600 }) }).ok).toBe(true);
    // The proof is for one size: a page that claims another is refused.
    const resized = draftOf(v);
    resized.stimuli[0].images.push({ storageKey: NEW_PIC, w: 1, h: 1, alt: "Ein Stand" });
    expect(judgeEdit(v, resized, { [NEW_PIC]: pictureToken({ storageKey: NEW_PIC, w: 800, h: 600 }) }).ok).toBe(false);
  });

  it("goes through the import's decision: a refusal there comes back in its own words", () => {
    // An AI set needs its agreed blind solve, also in the panel: a writing task that fits B1 W1 but has none.
    const writing = itemRow({
      type: "WRITING_PROMPT",
      skillTag: "writing.informal",
      stimulusId: null,
      prompt: "Schreiben Sie Ihrem Freund eine E-Mail.",
      content: { kind: "WRITING", minWords: 70, maxWords: 100 },
      answerKey: { kind: "NONE" },
      rubric: { contentPoints: ["Ort und Zeit nennen"] },
    });
    const v = stored({ set: setRow({ source: "AI", blind: null, part: "W1", format: "TEXT" }), stimuli: [], items: [writing] });
    const d = draftOf(v);
    d.instruction = "Neu.";
    const r = judgeEdit(v, d, {});
    expect(r).toMatchObject({ ok: false, code: "REFUSED" });
    expect(r.ok === false && r.code === "REFUSED" && r.problems.map((p) => (p.code === "TEMPLATE" ? p.message : p.code)).join(" ")).toMatch(/blind solve/);
  });

  it("edits a version the panel wrote, and one a teacher retired", () => {
    const panel = stored({ set: setRow({ editedAt: at, editedBy: "u0" }), versions: [{ key: "official/invented/lesen-3", version: 2, contentHash: "p", status: "APPROVED", reviewVerdict: null, editedAt: at }] });
    const d = draftOf(panel);
    d.instruction = "Neu.";
    expect(judgeEdit(panel, d, {})).toMatchObject({ ok: true, version: 3 });
    const retired = stored({ set: setRow({ status: "RETIRED", reviewVerdict: "RETIRED" }), versions: [{ key: "official/invented/lesen-3", version: 2, contentHash: "x", status: "RETIRED", reviewVerdict: "RETIRED", editedAt: null }] });
    expect(judgeEdit(retired, { ...draftOf(retired), instruction: "Neu." }, {})).toMatchObject({ ok: true, version: 3 });
  });
});

describe("the version written as a set file", () => {
  it("names stimuli by id and media by storage key, with the problem codes the stored version had as its waive", () => {
    const v = stored({
      stimuli: [stimulusRow({ audioKey: AUDIO, audioDurationMs: 31500, speakers: [{ label: "A", voice: "A" }], maxPlays: 2, images: [{ storageKey: PIC, w: 1, h: 1, alt: "x", card: "Text 1" } as never] })],
    });
    const file = fileOfRows(editSetOf(v), v, ["WORDBANK_FEW_DISTRACTORS"]);
    expect(file.stimuli[0]).toMatchObject({ ref: "st1", audio: { file: AUDIO }, maxPlays: 2, images: [{ file: PIC, alt: "x", card: "Text 1" }] });
    expect(file.items[0].stimulus).toBe("st1");
    expect(file).toMatchObject({ answerSource: "panel", waive: ["WORDBANK_FEW_DISTRACTORS"], blind: { agreed: true, solver: "x" } });
    // Its hash changes with every edited field and with a picture's card.
    const moved = editSetOf(v);
    moved.stimuli[0].images = [{ storageKey: PIC, w: 1, h: 1, alt: "x", card: "Text 2" }];
    expect(setContentHash(fileOfRows(moved, v, []))).not.toBe(setContentHash(fileOfRows(editSetOf(v), v, [])));
  });

  it("keeps FORMAT_NOT_IN_PART for an official set its part does not serve", () => {
    const unserved = stored({ set: setRow({ level: "A1", part: "H2" }), stimuli: [stimulusRow({ audioKey: AUDIO, section: "LISTENING" })] });
    expect(panelWaive(editSetOf(unserved))).toContain("FORMAT_NOT_IN_PART");
    expect(panelWaive(editSetOf(stored()))).toEqual([]);
  });

  it("reads a text of a listening part, or with audio or speakers, as a recording", () => {
    expect(isSpoken("B1", "H2", { audioKey: null, speakers: null })).toBe(true);
    expect(isSpoken("B1", "L3", { audioKey: AUDIO, speakers: null })).toBe(true);
    expect(isSpoken("B1", "S1", { audioKey: null, speakers: [{ label: "A", voice: "A" }] })).toBe(true);
    expect(isSpoken("B1", "L3", { audioKey: null, speakers: null })).toBe(false);
  });

  it("opens only the newest version of a key in the editor, never a dialogue, nor a school or AI set its part no longer takes", () => {
    expect(editRefusal(stored())).toBeNull();
    expect(editRefusal(stored({ newest: { id: "set-v3", version: 3 } }))).toBe("NOT_NEWEST");
    expect(editRefusal(stored({ set: setRow({ format: "DIALOG" }) }))).toBe("DIALOG");
    expect(editRefusal(stored({ set: setRow({ source: "SCHOOL", part: "H1", format: "MC3" }) }))).toBe("UNSERVED");
    // An official set of another provider's format is kept unserved on purpose and stays editable.
    expect(editRefusal(stored({ set: setRow({ part: "H1", format: "MC3" }) }))).toBeNull();
  });
});

describe("panelWriteOf", () => {
  it("copies the rows with the edit written over them: audio and origin kept, seed keys, course forms and exposure not", () => {
    const v = stored({ stimuli: [stimulusRow({ audioKey: AUDIO, audioMime: "audio/mpeg", audioDurationMs: 31500, audioSourceHash: "tts-hash", maxPlays: 2 })] });
    const edited = editSetOf(v);
    edited.instruction = "Neu.";
    edited.stimuli[0].title = "Markttag";
    edited.items[0].prompt = "Richtig oder falsch? (neu)";
    const w = panelWriteOf(v, edited, { orgId: ORG, userId: "owner" }, { contentHash: "panel-hash", action: "bank.teil.edit", meta: { from: 2 } }, at);
    expect(w.expectNewest).toBe("set-v2");
    expect(w.set).toMatchObject({ key: v.set.key, instruction: "Neu.", status: "APPROVED", contentHash: "panel-hash", editedBy: "owner", editedAt: at, reviewVerdict: null, blind: { agreed: true, solver: "x" } });
    expect(w.stimuli[0]).toMatchObject({ from: "st1", title: "Markttag", audioKey: AUDIO, audioMime: "audio/mpeg", audioDurationMs: 31500, audioSourceHash: "tts-hash", maxPlays: 2, teilOrder: 0 });
    expect(w.stimuli[0]).not.toHaveProperty("seedKey");
    expect(w.items[0]).toMatchObject({ stimulusFrom: "st1", prompt: "Richtig oder falsch? (neu)", difficulty: 0.2, orderInStimulus: 1, teilOrder: 0, status: "APPROVED", origin: "TEACHER" });
    for (const field of ["seedKey", "courseForm", "courseOrder", "exposureCount", "id"]) expect(w.items[0]).not.toHaveProperty(field);
  });

  it("gives an AI set the editor's review, so it does not come back to the review list", () => {
    const v = stored({ set: setRow({ source: "AI" }) });
    const w = panelWriteOf(v, editSetOf(v), { orgId: ORG, userId: "owner" }, { contentHash: "h", action: "a", meta: {} }, at);
    expect(w.set).toMatchObject({ reviewVerdict: "FINE", reviewedBy: "owner", reviewedAt: at });
  });
});

describe("writePanelVersion", () => {
  const fake: FakeDbState = { results: [], calls: [] };
  const x = proxyDb(fake) as Executor;
  const dialect = new PgDialect();
  beforeEach(() => {
    fake.results = [];
    fake.calls = [];
  });

  /** The update / insert chains in call order, each with its table and the values it wrote. */
  function writes(): Array<{ kind: string; table: unknown; values: unknown }> {
    const out: Array<{ kind: string; table: unknown; values: unknown }> = [];
    for (const [op, args] of fake.calls) {
      if (op === "update" || op === "insert") out.push({ kind: op, table: args[0], values: null });
      if ((op === "set" || op === "values") && out.length) out[out.length - 1].values = args[0];
    }
    return out;
  }

  const write = (source: "OFFICIAL" | "SCHOOL" = "OFFICIAL") => {
    const v = stored({ set: setRow({ source }) });
    return panelWriteOf(v, editSetOf(v), { orgId: ORG, userId: "owner" }, { contentHash: "h", action: "bank.teil.edit", meta: { from: 2 } }, at);
  };

  it("locks the key's newest row, retires it and its items, and writes version + 1 with its rows linked", async () => {
    fake.results = [[{ id: "set-v2", version: 2, source: "OFFICIAL", editedAt: null }], [], [], [{ id: "set-v3" }], [{ id: "st-new" }], [], []];
    expect(await writePanelVersion(x, write())).toEqual({ id: "set-v3", version: 3 });
    expect(fake.calls.some(([op, args]) => op === "for" && args[0] === "update")).toBe(true);
    const w = writes();
    expect(w.map((r) => [r.kind, r.table])).toEqual([
      ["update", teilSets],
      ["update", items],
      ["insert", teilSets],
      ["insert", stimuli],
      ["insert", items],
      ["insert", auditLogs],
    ]);
    expect(w[0].values).toMatchObject({ status: "RETIRED" });
    expect(w[1].values).toMatchObject({ status: "RETIRED" });
    expect(w[2].values).toMatchObject({ version: 3, status: "APPROVED", editedBy: "owner" });
    expect(w[3].values).toMatchObject({ teilSetId: "set-v3" });
    expect(w[4].values).toMatchObject([{ teilSetId: "set-v3", stimulusId: "st-new" }]);
    expect(w[5].values).toMatchObject({ action: "bank.teil.edit", subjectId: "set-v3", meta: { key: "official/invented/lesen-3", version: 3, from: 2 } });
    // The retirement is scoped to the org and to the locked row.
    const firstUpdateWhere = fake.calls.filter(([op]) => op === "where")[1][1][0];
    expect(dialect.sqlToQuery(firstUpdateWhere as never).params).toEqual([ORG, "set-v2"]);
  });

  it("leaves the school's own bank rows of a SCHOOL set alone: only its set row is retired", async () => {
    fake.results = [[{ id: "set-v2", version: 2, source: "SCHOOL", editedAt: null }], [], [{ id: "set-v3" }], [{ id: "st-new" }], [], []];
    await writePanelVersion(x, write("SCHOOL"));
    expect(writes().map((r) => [r.kind, r.table])).toEqual([
      ["update", teilSets],
      ["insert", teilSets],
      ["insert", stimuli],
      ["insert", items],
      ["insert", auditLogs],
    ]);
  });

  it("retires the copies of a SCHOOL version the panel wrote", async () => {
    fake.results = [[{ id: "set-v2", version: 2, source: "SCHOOL", editedAt: at }], [], [], [{ id: "set-v3" }], [{ id: "st-new" }], [], []];
    await writePanelVersion(x, write("SCHOOL"));
    expect(writes().filter((r) => r.kind === "update").map((r) => r.table)).toEqual([teilSets, items]);
  });

  it("refuses when another version became the newest since the page loaded, writing nothing", async () => {
    fake.results = [[{ id: "set-v3", version: 3, source: "OFFICIAL", editedAt: at }]];
    await expect(writePanelVersion(x, write())).rejects.toBeInstanceOf(StaleVersionError);
    expect(writes()).toEqual([]);
  });
});

describe("loading, saving and restoring through the database", () => {
  beforeEach(() => {
    dbFake.results = [];
    dbFake.calls = [];
  });
  const dialect = new PgDialect();
  /** The four reads of loadStoredVersion: the set with its editor, the key's versions, its stimuli, its items. */
  const queue = (v: StoredVersion, versions = v.versions.map((x, i) => ({ id: i === 0 ? v.newest.id : `old-${x.version}`, ...x }))) => [[{ set: v.set, editorName: null }], versions, v.stimuli, v.items];

  it("reads one version of the org with its rows in set order, the key's versions newest first", async () => {
    dbFake.results = queue(stored());
    const v = await loadStoredVersion(ORG, "set-v2");
    expect(v).toMatchObject({ newest: { id: "set-v2", version: 2 }, versions: [{ version: 2 }, { version: 1 }] });
    const wheres = dbFake.calls.filter(([op]) => op === "where").map(([, args]) => dialect.sqlToQuery(args[0] as never).params);
    expect(wheres[0]).toEqual([ORG, "set-v2"]);
    expect(wheres[1]).toEqual([ORG, "official/invented/lesen-3"]);
    expect(wheres[2]).toEqual([ORG, "set-v2"]);
    expect(wheres[3]).toEqual([ORG, "set-v2"]);
  });

  it("answers another org's set or an older version or a dialogue without writing", async () => {
    dbFake.results = [[]];
    expect(await saveTeilSetEdit({ id: "owner", orgId: ORG }, "nope", draftOf(stored()), {})).toEqual({ ok: false, code: "NOT_FOUND" });
    const older = stored({ newest: { id: "set-v3", version: 3 } });
    dbFake.results = queue(older);
    expect(await saveTeilSetEdit({ id: "owner", orgId: ORG }, "set-v2", draftOf(older), {})).toEqual({ ok: false, code: "NOT_NEWEST" });
    const dialogue = stored({ set: setRow({ format: "DIALOG" }) });
    dbFake.results = queue(dialogue);
    expect(await saveTeilSetEdit({ id: "owner", orgId: ORG }, "set-v2", draftOf(dialogue), {})).toEqual({ ok: false, code: "DIALOG" });
    expect(dbFake.calls.some(([op]) => op === "transaction" || op === "insert" || op === "update")).toBe(false);
  });

  it("restores only an older version whose content differs from the newest one", async () => {
    dbFake.results = queue(stored());
    expect(await restoreTeilSetVersion({ id: "owner", orgId: ORG }, "set-v2")).toEqual({ ok: false, code: "NEWEST" });
    const v1 = stored({ set: setRow({ id: "set-v1", version: 1, contentHash: "import-hash-2" }) });
    dbFake.results = queue(v1);
    expect(await restoreTeilSetVersion({ id: "owner", orgId: ORG }, "set-v1")).toEqual({ ok: false, code: "SAME" });
    expect(dbFake.calls.some(([op]) => op === "transaction")).toBe(false);
  });
});

describe("the upload proof of a picture", () => {
  it("holds for its key and size until it expires", () => {
    const p = { storageKey: NEW_PIC, w: 800, h: 600 };
    const token = pictureToken(p);
    expect(pictureTokenValid(p, token)).toBe(true);
    expect(pictureTokenValid({ ...p, w: 801 }, token)).toBe(false);
    expect(pictureTokenValid({ ...p, storageKey: PIC }, token)).toBe(false);
    expect(pictureTokenValid(p, pictureToken(p, Date.now() - 2 * 24 * 60 * 60 * 1000))).toBe(false);
    expect(pictureTokenValid(p, undefined)).toBe(false);
    expect(pictureTokenValid({ ...p, storageKey: "media/elsewhere.webp" }, token)).toBe(false);
  });
});
