import { describe, expect, it } from "vitest";
import { parseTeilSetFile, setContentHash, type TeilSetFile } from "@/lib/exam/teil/set-file";
import { thetaForLevel } from "@/lib/exam/cefr";
import {
  coverageKey,
  coverageMarkdown,
  coverageRows,
  coverageText,
  itemProblemLines,
  itemRows,
  setRow,
  stimulusRows,
  teilImportRefusal,
  type MediaLookup,
} from "./teil-import";

function invented(): TeilSetFile {
  const r = parseTeilSetFile({
    schema: 1,
    key: "publisher/invented/horen-1",
    level: "A1",
    part: "H1",
    format: "MC3",
    source: "OFFICIAL",
    provider: "invented",
    sourceRef: { file: "invented.pdf", exam: "Test 1", part: "Hören 1" },
    licenseNote: "invented",
    title: "Hören 1",
    instruction: "Hören Sie.",
    stimuli: [
      {
        ref: "c1",
        title: "Clip 1",
        body: "A: Hallo.\nB: Guten Tag.",
        speakers: [{ label: "A", voice: "A" }, { label: "B", voice: "B" }],
        audio: { file: "media/c1.mp3" },
        maxPlays: 2,
        images: [{ file: "media/p.png", alt: "Ein Bild" }],
      },
      { ref: "c2", title: "Clip 2", body: "A: Tschüss.", speakers: [{ label: "A", voice: "A" }] },
    ],
    items: [
      choice("c1", "Frage eins", "media/a.png"),
      choice("c1", "Frage zwei"),
      choice("c2", "Frage drei"),
      choice(null, "Frage vier", undefined, 3),
    ],
    answerSource: "Lösungen p. 1",
    blind: { agreed: true, solver: "x" },
  });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.file;
}

function choice(stimulus: string | null, prompt: string, image?: string, points?: number) {
  return {
    stimulus,
    type: "SINGLE_CHOICE",
    skillTag: "listening.detail",
    prompt,
    content: {
      kind: "CHOICE",
      options: [
        { id: "a", text: "Erste", ...(image ? { image: { file: image, alt: "Bild a" } } : {}) },
        { id: "b", text: "Zweite" },
        { id: "c", text: "Dritte" },
      ],
    },
    key: { kind: "CHOICE", correct: ["a"] },
    ...(points ? { points } : {}),
  };
}

const KEY = `bank/images/${"ab".repeat(8)}.webp`;
const media: MediaLookup = {
  image: (ref) => ({ storageKey: KEY, w: 640, h: 480, alt: ref.alt ?? "" }),
  audio: (file) => (file === "media/c1.mp3" ? { key: `bank/audio/${"cd".repeat(16)}.mp3`, mime: "audio/mpeg", durationMs: 31500 } : undefined),
};

describe("setRow", () => {
  it("carries the file's fields, APPROVED, the hash and the blind result", () => {
    const f = invented();
    const row = setRow(f, "org-1", 3);
    expect(row).toMatchObject({ orgId: "org-1", key: f.key, version: 3, level: "A1", part: "H1", format: "MC3", source: "OFFICIAL", status: "APPROVED", provider: "invented" });
    expect(row.contentHash).toBe(setContentHash(f));
    expect(row.blind).toEqual({ agreed: true, solver: "x" });
    expect(row).not.toHaveProperty("id");
  });
});

describe("stimulusRows", () => {
  it("takes the section from the part's skill, orders by index, links the recording and leaves the set id and seed fields out", () => {
    const rows = stimulusRows(invented(), "org-1", media);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      orgId: "org-1",
      section: "LISTENING",
      level: "A1",
      title: "Clip 1",
      teilOrder: 0,
      origin: "TEACHER",
      maxPlays: 2,
      audioKey: `bank/audio/${"cd".repeat(16)}.mp3`,
      audioMime: "audio/mpeg",
      audioDurationMs: 31500,
      audioSourceHash: null,
    });
    expect(rows[0].images).toEqual([{ storageKey: KEY, w: 640, h: 480, alt: "Ein Bild" }]);
    expect(rows[1]).toMatchObject({ teilOrder: 1, audioKey: null, audioMime: null, audioDurationMs: null, maxPlays: null, images: null });
    for (const r of rows) {
      expect(r).not.toHaveProperty("teilSetId");
      expect(r).not.toHaveProperty("seedKey");
      expect(r).not.toHaveProperty("courseForm");
    }
  });
});

describe("itemRows", () => {
  const ids = { c1: "stim-1", c2: "stim-2" };

  it("numbers teilOrder by index and orderInStimulus per stimulus from 1, with status, origin, difficulty and default points", () => {
    const rows = itemRows(invented(), "org-1", media, ids);
    expect(rows.map((r) => r.teilOrder)).toEqual([0, 1, 2, 3]);
    expect(rows.map((r) => r.stimulusId)).toEqual(["stim-1", "stim-1", "stim-2", null]);
    expect(rows.map((r) => r.orderInStimulus)).toEqual([1, 2, 1, 0]);
    expect(rows.map((r) => r.points)).toEqual([1, 1, 1, 3]);
    for (const r of rows) {
      expect(r).toMatchObject({ orgId: "org-1", section: "LISTENING", level: "A1", status: "APPROVED", origin: "TEACHER", createdBy: null, rubric: null, explanation: null });
      expect(r.difficulty).toBe(thetaForLevel("A1", "MID"));
      expect(r).not.toHaveProperty("seedKey");
      expect(r).not.toHaveProperty("courseForm");
      expect(r).not.toHaveProperty("teilSetId");
    }
  });

  it("turns the file's picture references into bank pictures", () => {
    const [first, second] = itemRows(invented(), "org-1", media, ids);
    const options = (first.content as { options: Array<{ image?: unknown }> }).options;
    expect(options[0].image).toEqual({ storageKey: KEY, w: 640, h: 480, alt: "Bild a" });
    expect(options[1].image).toBeUndefined();
    expect((second.content as { options: Array<{ image?: unknown }> }).options[0].image).toBeUndefined();
  });

  it("refuses an item whose stimulus has no row", () => {
    expect(() => itemRows(invented(), "org-1", media, { c1: "stim-1" })).toThrow(/c2/);
  });
});

describe("itemProblemLines", () => {
  it("has no problem for the invented file and names the code first otherwise", () => {
    expect(itemProblemLines(invented())).toEqual([]);
    const bad = invented();
    (bad.items[0].content as { options: Array<{ image?: { alt: string } }> }).options[0].image!.alt = "";
    expect(itemProblemLines(bad)[0]).toMatch(/^IMAGE_ALT_EMPTY: item 1: /);
  });
});

describe("teilImportRefusal", () => {
  const url = (name: string, port = "5434") => `postgresql://kademe:kademe@localhost:${port}/${name}`;
  it("accepts _teil and _check databases and refuses the others unless allowed", () => {
    expect(teilImportRefusal(url("kademe_teil"), false)).toBeNull();
    expect(teilImportRefusal(url("kademe_bank_check"), false)).toBeNull();
    expect(teilImportRefusal(url("kademe_platform"), false)).toMatch(/_teil/);
    expect(teilImportRefusal(url("kademe_platform"), true)).toBeNull();
  });
  it("always refuses the shared database, other ports and a missing url", () => {
    expect(teilImportRefusal(url("kademe"), true)).toMatch(/shared/);
    expect(teilImportRefusal(url("kademe_teil", "5432"), true)).toMatch(/5434/);
    expect(teilImportRefusal(undefined, true)).toMatch(/DATABASE_URL/);
  });
});

describe("coverage report", () => {
  it("marks template parts with no set and counts the others", () => {
    const rows = coverageRows(new Map([[coverageKey("B1", "L3", "TF"), 2]]));
    const tf = rows.find((r) => r.level === "B1" && r.part === "L3" && r.format === "TF")!;
    const mc = rows.find((r) => r.level === "B1" && r.part === "L3" && r.format === "MC3")!;
    expect(tf.sets).toBe(2);
    expect(mc.sets).toBe(0);
    const text = coverageText(rows, [{ key: "a/b", reasons: ["UNITS: wrong"] }]);
    expect(text).toMatch(/B1 L3\s+MC3\s+0 set\(s\)\s+NO SET/);
    expect(text).toMatch(/B1 L3\s+TF\s+2 set\(s\)\n/);
    expect(text).toContain("a/b");
    const md = coverageMarkdown(rows, [{ key: "a/b", reasons: ["UNITS: wrong"] }]);
    expect(md).toContain("| B1 | L3 | TF | 6 | 2 |");
    expect(md).toContain("| B1 | L3 | MC3 | 6 | none |");
  });
});
