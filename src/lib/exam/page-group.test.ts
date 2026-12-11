import { describe, expect, it } from "vitest";
import { listeningPosition } from "./navigation";
import { pageBlocks, pageGroupOf, pageKey, recordingRows, sameStimulus, sharesPage, twinStimulusIds, type PageRow, type PageSnapshot } from "./page-group";
import type { Cefr, ItemContent, Section, StimulusSnapshot } from "./types";
import type { TeilFormat, TeilItemTag, TeilLevel } from "./teil/types";

const CHOICE: ItemContent = { kind: "CHOICE", options: [{ id: "a", text: "A" }] };
const TFNG: ItemContent = { kind: "TFNG", statements: [{ id: "s1", text: "S" }], twoWay: true };
const MATCH: ItemContent = { kind: "MATCHING", left: [{ id: "l1", text: "1" }], right: [{ id: "r1", text: "A" }] };
const GAP: ItemContent = { kind: "GAP", gaps: [{ id: "g1", choices: ["x", "y", "z"] }] };
const SPEAK: ItemContent = { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 };

/** A text or clip; `body` defaults to its own id, so two stimuli differ unless a test gives them the same words. */
const stim = (id: string, section: "READING" | "LISTENING", over: { body?: string; audioKey?: string | null } = {}): StimulusSnapshot => ({
  id,
  section,
  level: "B1",
  title: id,
  body: over.body ?? `Text ${id}`,
  audioKey: over.audioKey !== undefined ? over.audioKey : section === "LISTENING" ? `audio/${id}.mp3` : null,
  audioDurationMs: null,
});

const tag = (setId: string, part: string, format: TeilFormat = "TF", level?: TeilLevel): TeilItemTag => ({
  setId,
  setKey: `k/${setId}`,
  source: "OFFICIAL",
  ...(level ? { level } : {}),
  part,
  format,
  title: "",
  instruction: "",
  order: 0,
});

function snap(o: { section?: Section; level?: Cefr; stimulus?: StimulusSnapshot | null; content?: ItemContent; set?: string; part?: string; setLevel?: TeilLevel }): PageSnapshot {
  const stimulus = o.stimulus ?? null;
  return {
    section: o.section ?? "READING",
    level: o.level ?? "B1",
    stimulusId: stimulus?.id ?? null,
    stimulus,
    content: o.content ?? CHOICE,
    ...(o.set ? { teil: tag(o.set, o.part ?? "L1", "TF", o.setLevel) } : {}),
  };
}

const row = (sequence: number, s: PageSnapshot, open = true): PageRow => ({ sequence, snapshot: s, open });
const seqs = (g: { members: PageRow[] } | null) => g?.members.map((m) => m.sequence) ?? null;

describe("pageKey", () => {
  it("groups a Teil reading or listening question by its part: the set's level and the part id", () => {
    expect(pageKey(snap({ set: "S1", part: "L3", setLevel: "B1", stimulus: stim("t1", "READING") }))).toBe("part:B1:L3");
    expect(pageKey(snap({ set: "S1", part: "H1", setLevel: "B1", section: "LISTENING", stimulus: stim("c1", "LISTENING"), content: TFNG }))).toBe("part:B1:H1");
    expect(pageKey(snap({ set: "S1", part: "L2", setLevel: "B1", content: MATCH }))).toBe("part:B1:L2");
  });

  it("reads the level from the set, and from the item on a snapshot served before the tag carried it", () => {
    // An audited text moved one level down: a B2 item in a B1 set belongs to the B1 part.
    expect(pageKey(snap({ set: "S1", part: "H1", setLevel: "B1", level: "B2", section: "LISTENING", stimulus: stim("c1", "LISTENING") }))).toBe("part:B1:H1");
    expect(pageKey(snap({ set: "S1", part: "H1", level: "B2", section: "LISTENING", stimulus: stim("c1", "LISTENING") }))).toBe("part:B2:H1");
  });

  it("leaves an exam without Teil sets on the recording rule: a recording groups, a text does not", () => {
    expect(pageKey(snap({ section: "LISTENING", stimulus: stim("c1", "LISTENING") }))).toBe("clip:c1");
    expect(pageKey(snap({ stimulus: stim("t1", "READING") }))).toBeNull();
    expect(pageKey(snap({}))).toBeNull();
  });

  it("never puts a Teil gap text, a grammar part or a productive task on a part page", () => {
    expect(pageKey(snap({ set: "S1", content: GAP, stimulus: stim("t1", "READING") }))).toBeNull();
    expect(pageKey(snap({ set: "S1", part: "SB1", section: "GRAMMAR", stimulus: stim("t1", "READING") }))).toBeNull();
    expect(pageKey(snap({ set: "S1", part: "W1", section: "WRITING", content: GAP, stimulus: stim("t1", "READING") }))).toBeNull();
    // A Teil listening gap text keeps today's one-recording page.
    expect(pageKey(snap({ set: "S1", part: "H2", section: "LISTENING", content: GAP, stimulus: stim("c1", "LISTENING") }))).toBe("clip:c1");
  });

  it("gives a speaking task with a recorded source its own page, Teil or not", () => {
    expect(pageKey(snap({ set: "S1", part: "S1", section: "SPEAKING", content: SPEAK, stimulus: stim("c1", "LISTENING") }))).toBeNull();
    expect(pageKey(snap({ section: "SPEAKING", content: SPEAK, stimulus: stim("c1", "LISTENING") }))).toBeNull();
  });
});

describe("pageGroupOf: a Teil part is one page", () => {
  // B1 Lesen: L1 one matching set; L3 = a true/false set (two texts) and a choice set (one text), drawn in that order.
  const lesen = [
    row(1, snap({ set: "A", part: "L1", setLevel: "B1", stimulus: stim("t0", "READING"), content: MATCH })),
    row(2, snap({ set: "B", part: "L3", setLevel: "B1", stimulus: stim("t1", "READING"), content: TFNG })),
    row(3, snap({ set: "B", part: "L3", setLevel: "B1", stimulus: stim("t2", "READING"), content: TFNG })),
    row(4, snap({ set: "C", part: "L3", setLevel: "B1", stimulus: stim("t3", "READING") })),
    row(5, snap({ set: "C", part: "L3", setLevel: "B1", stimulus: stim("t3", "READING") })),
  ];

  it("puts every question of every set drawn for the part on the page, in draw order, whichever one is asked for", () => {
    for (const s of [2, 3, 4, 5]) expect(seqs(pageGroupOf(lesen, s, false))).toEqual([2, 3, 4, 5]);
    expect(pageGroupOf(lesen, 4, false)?.teilPart).toBe(true);
  });

  it("keeps a reading part of one question with its text on a part page (2026-12-11)", () => {
    expect(seqs(pageGroupOf(lesen, 1, false))).toEqual([1]);
  });

  it("keeps one part id at two levels apart (a placement serves B1 and B2 parts in one section)", () => {
    const rows = [
      row(1, snap({ set: "A", part: "L2", setLevel: "A1", stimulus: stim("t1", "READING") })),
      row(2, snap({ set: "A", part: "L2", setLevel: "A1", stimulus: stim("t1", "READING") })),
      row(3, snap({ set: "B", part: "L2", setLevel: "A2", stimulus: stim("t2", "READING") })),
      row(4, snap({ set: "B", part: "L2", setLevel: "A2", stimulus: stim("t2", "READING") })),
    ];
    expect(seqs(pageGroupOf(rows, 2, false))).toEqual([1, 2]);
    expect(seqs(pageGroupOf(rows, 3, false))).toEqual([3, 4]);
  });

  it("groups a listening part across its clips, and keeps a one-question recording on its page", () => {
    const hoeren = [
      row(1, snap({ set: "H", part: "H1", section: "LISTENING", stimulus: stim("c1", "LISTENING") })),
      row(2, snap({ set: "H", part: "H1", section: "LISTENING", stimulus: stim("c2", "LISTENING") })),
      row(3, snap({ set: "H", part: "H1", section: "LISTENING", stimulus: stim("c2", "LISTENING") })),
      row(4, snap({ set: "I", part: "H2", section: "LISTENING", stimulus: stim("c3", "LISTENING"), content: MATCH })),
    ];
    expect(seqs(pageGroupOf(hoeren, 1, false))).toEqual([1, 2, 3]);
    expect(seqs(pageGroupOf(hoeren, 4, false))).toEqual([4]);
    expect(pageGroupOf(hoeren, 4, false)?.teilPart).toBe(true);
  });

  it("one way: lists only the open questions of the part", () => {
    const rows = [row(1, lesen[1].snapshot, false), row(2, lesen[2].snapshot), row(3, lesen[3].snapshot)];
    expect(seqs(pageGroupOf(rows, 2, true))).toEqual([2, 3]);
    // One open question of a reading part left: still its part page, with only that question (2026-12-11).
    expect(seqs(pageGroupOf([row(1, lesen[1].snapshot, false), row(2, lesen[2].snapshot, false), row(3, lesen[3].snapshot)], 3, true))).toEqual([3]);
  });
});

describe("pageGroupOf: every other exam is unchanged", () => {
  const rows = [
    row(1, snap({ stimulus: stim("t1", "READING") })),
    row(2, snap({ stimulus: stim("t1", "READING") })),
    row(3, snap({ section: "LISTENING", stimulus: stim("c1", "LISTENING") })),
    row(4, snap({ section: "LISTENING", stimulus: stim("c1", "LISTENING") })),
    row(5, snap({ section: "LISTENING", stimulus: stim("c2", "LISTENING") })),
  ];

  it("reading questions stay one per page", () => {
    expect(pageGroupOf(rows, 1, false)).toBeNull();
    expect(pageGroupOf(rows, 2, false)).toBeNull();
  });

  it("listening questions share the page of their own recording only, never as a part page", () => {
    expect(seqs(pageGroupOf(rows, 4, false))).toEqual([3, 4]);
    expect(pageGroupOf(rows, 4, false)?.teilPart).toBe(false);
    expect(seqs(pageGroupOf(rows, 5, false))).toEqual([5]);
  });

  it("an unknown sequence has no page", () => {
    expect(pageGroupOf(rows, 9, false)).toBeNull();
  });
});

describe("sharesPage", () => {
  it("is true within one part or one recording, false across them and for a page of its own", () => {
    const a = snap({ set: "S", part: "L3", stimulus: stim("t1", "READING") });
    const b = snap({ set: "T", part: "L3", stimulus: stim("t2", "READING") });
    const c = snap({ set: "U", part: "L2", stimulus: stim("t1", "READING") });
    expect(sharesPage(a, b)).toBe(true);
    expect(sharesPage(a, c)).toBe(false);
    const clip = snap({ section: "LISTENING", stimulus: stim("c1", "LISTENING") });
    expect(sharesPage(clip, snap({ section: "LISTENING", stimulus: stim("c1", "LISTENING") }))).toBe(true);
    expect(sharesPage(clip, snap({ section: "LISTENING", stimulus: stim("c2", "LISTENING") }))).toBe(false);
    const text = snap({ stimulus: stim("t1", "READING") });
    expect(sharesPage(text, text)).toBe(false);
  });
});

describe("sameStimulus", () => {
  it("is the same id, or the same kind, words (whitespace aside) and audio file", () => {
    expect(sameStimulus(stim("a", "READING", { body: "Hallo  Welt" }), stim("b", "READING", { body: "Hallo\nWelt" }))).toBe(true);
    expect(sameStimulus(stim("a", "READING", { body: "Hallo" }), stim("b", "READING", { body: "Tschüss" }))).toBe(false);
    expect(sameStimulus(stim("a", "LISTENING", { body: "T", audioKey: "x.mp3" }), stim("b", "LISTENING", { body: "T", audioKey: "x.mp3" }))).toBe(true);
    expect(sameStimulus(stim("a", "LISTENING", { body: "T", audioKey: "x.mp3" }), stim("b", "LISTENING", { body: "T", audioKey: "y.mp3" }))).toBe(false);
    expect(sameStimulus(stim("a", "LISTENING", { body: "T", audioKey: null }), stim("b", "READING", { body: "T" }))).toBe(false);
    expect(sameStimulus(stim("a", "READING", { body: " " }), stim("b", "READING", { body: "" }))).toBe(false);
    expect(sameStimulus(stim("a", "READING"), null)).toBe(false);
  });
});

describe("pageBlocks", () => {
  it("splits a part page by text or recording in order of first appearance; a question without a text is its own block", () => {
    const members = [
      row(4, snap({ set: "S", stimulus: stim("t2", "READING") })),
      row(1, snap({ set: "S", stimulus: stim("t1", "READING") })),
      row(2, snap({ set: "S", stimulus: stim("t1", "READING") })),
      row(3, snap({ set: "S", stimulus: stim("t2", "READING") })),
      row(5, snap({ set: "S" })),
      row(6, snap({ set: "S" })),
    ];
    expect(pageBlocks(members).map((b) => [b.stimulusIds, b.members.map((m) => m.sequence)])).toEqual([
      [["t1"], [1, 2]],
      [["t2"], [3, 4]],
      [[], [5]],
      [[], [6]],
    ]);
  });

  it("shows a recording two sets share once, with both sets' questions under it in sequence order", () => {
    // Hören 1 of a Modelltest: each clip has a choice question (set M) and a true/false question (set T).
    const clip = (id: string, set: string) => snap({ set, part: "H1", section: "LISTENING", stimulus: stim(id, "LISTENING", { body: `Clip ${id.slice(1)}`, audioKey: `a${id.slice(1)}.mp3` }) });
    const members = [row(1, clip("m1", "M")), row(2, clip("m2", "M")), row(3, clip("t1", "T")), row(4, clip("t2", "T"))];
    expect(pageBlocks(members).map((b) => [b.stimulusIds, b.members.map((m) => m.sequence)])).toEqual([
      [["m1", "t1"], [1, 3]],
      [["m2", "t2"], [2, 4]],
    ]);
    expect(twinStimulusIds(members, 3, false)).toEqual(["m1"]);
    expect(twinStimulusIds(members, 1, false)).toEqual(["t1"]);
    // Counted once: two recordings in the section, not four.
    const recordings = recordingRows(members);
    expect(listeningPosition(recordings, recordings.find((r) => r.sequence === 4)!.stimulusId)).toEqual({ index: 2, total: 2 });
  });
});

describe("twinStimulusIds and recordingRows outside a shared recording", () => {
  it("has no twins for a recording of its own, an exam without Teil sets, or the same words in another part", () => {
    const same = { body: "Gleich", audioKey: "g.mp3" };
    const rows = [
      row(1, snap({ set: "A", part: "H1", section: "LISTENING", stimulus: stim("c1", "LISTENING", same) })),
      row(2, snap({ set: "B", part: "H2", section: "LISTENING", stimulus: stim("c2", "LISTENING", same) })),
      row(3, snap({ section: "LISTENING", stimulus: stim("c3", "LISTENING", same) })),
      row(4, snap({ section: "LISTENING", stimulus: stim("c4", "LISTENING", same) })),
    ];
    for (const s of [1, 2, 3, 4]) expect(twinStimulusIds(rows, s, false)).toEqual([]);
    expect(recordingRows(rows).map((r) => r.stimulusId)).toEqual(["c1", "c2", "c3", "c4"]);
  });
});
