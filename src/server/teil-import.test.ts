import { describe, expect, it } from "vitest";
import { parseTeilSetFile, setContentHash, type TeilSetFile } from "@/lib/exam/teil/set-file";
import { thetaForLevel } from "@/lib/exam/cefr";
import { isServedTeilSet } from "@/lib/exam/teil/served";
import {
  coverageCounts,
  coverageKey,
  coverageMarkdown,
  coverageRows,
  coverageText,
  decideTeilFile,
  itemProblemLines,
  itemRows,
  setRow,
  stimulusRows,
  teilImportRefusal,
  unservedSets,
  type LiveSet,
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

  it("lets only an MC2 set's choice items have two options", () => {
    const two = invented();
    for (const item of two.items) (item.content as { options: unknown[] }).options.pop();
    expect(itemProblemLines(two).every((line) => line.startsWith("CHOICE_TOO_FEW: "))).toBe(true);
    expect(itemProblemLines(two)).toHaveLength(4);
    expect(itemProblemLines({ ...two, format: "MC2" })).toEqual([]);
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

  it("names how many of a part's sets are the school's own", () => {
    const rows = coverageRows(new Map([[coverageKey("A1", "SB2", "WORDBANK"), 3], [coverageKey("B1", "L3", "TF"), 2]]), new Map([[coverageKey("A1", "SB2", "WORDBANK"), 3]]));
    expect(rows.find((r) => r.part === "SB2" && r.level === "A1")).toMatchObject({ sets: 3, school: 3 });
    const text = coverageText(rows);
    expect(text).toMatch(/A1 SB2\s+WORDBANK\s+3 set\(s\), 3 school\n/);
    expect(text).toMatch(/B1 L3\s+TF\s+2 set\(s\)\n/);
    expect(text).toContain("2 of 71 part components have a set, 1 of them a school set.".replace("71", String(rows.length)));
    expect(coverageMarkdown(rows)).toContain("| A1 | SB2 | WORDBANK | 8 | 3 | 3 |");
  });
});

describe("coverage report with unserved sets", () => {
  const live: LiveSet[] = [
    { key: "official/a/lesen-3-tf", version: 1, level: "B1", part: "L3", format: "TF" },
    { key: "official/b/hoeren-2-tf", version: 2, level: "A1", part: "H2", format: "TF" },
  ];

  it("never counts an unserved set as coverage and lists it in its own section", () => {
    const counts = coverageCounts(live);
    expect([...counts]).toEqual([[coverageKey("B1", "L3", "TF"), 1]]);
    expect(unservedSets(live).map((s) => s.key)).toEqual(["official/b/hoeren-2-tf"]);
    const rows = coverageRows(counts);
    expect(rows.find((r) => r.level === "A1" && r.part === "H2")?.sets).toBe(0);
    const text = coverageText(rows, [], unservedSets(live));
    expect(text).toMatch(/Unserved sets \(1\)\. In the bank, never served/);
    expect(text).toMatch(/A1 H2\s+TF\s+official\/b\/hoeren-2-tf v2/);
    expect(text).toMatch(/A1 H2\s+SHORT\s+0 set\(s\)\s+NO SET/);
    const md = coverageMarkdown(rows, [], unservedSets(live));
    expect(md).toContain("Unserved sets");
    expect(md).toContain("| A1 | H2 | TF | official/b/hoeren-2-tf v2 |");
    expect(md).toContain("| A1 | H2 | SHORT | 6 | none |");
    // Without unserved sets the report is as before.
    expect(coverageText(rows)).not.toContain("Unserved");
  });
});

/*
 * Dry runs on invented files: the decision the import makes for each (template check, item rules, plan), without
 * media or a database. The text is made up; the shapes are those of the official tasks the import used to refuse.
 */
describe("dry run of invented official sets that used to be refused", () => {
  const base = {
    schema: 1,
    source: "OFFICIAL",
    provider: "invented",
    sourceRef: { file: "invented.pdf", exam: "Modellsatz", part: "Teil 1" },
    licenseNote: "invented",
    instruction: "",
    answerSource: "Lösungen p. 1",
    blind: { agreed: true, solver: "second reader" },
  };
  const parse = (json: Record<string, unknown>): TeilSetFile => {
    const r = parseTeilSetFile({ ...base, ...json });
    if (!r.ok) throw new Error(r.errors.join("; "));
    return r.file;
  };
  const decide = (file: TeilSetFile) => decideTeilFile(file, [], { audioSeconds: {}, mediaProblems: [], allowUnverified: false });

  const writing = (length: Record<string, number>, source = "OFFICIAL") =>
    parse({
      key: "official/invented/schreiben-1",
      level: "B1",
      part: "W1",
      format: "TEXT",
      source,
      title: "Schreiben 1",
      stimuli: [],
      items: [
        {
          stimulus: null,
          type: "WRITING_PROMPT",
          skillTag: "writing.informal",
          prompt: "Sie waren am Wochenende auf einem Stadtfest. Schreiben Sie einer Freundin, was Sie dort erlebt haben.",
          content: { kind: "WRITING", ...length },
          key: { kind: "NONE" },
          rubric: { contentPoints: ["vom Fest erzählen", "einen Vorschlag machen"] },
        },
      ],
    });

  it("imports a writing task that prints a minimum only, about N words, or no length", () => {
    for (const length of [{ minWords: 150 }, { aboutWords: 80 }, {}] as Array<Record<string, number>>) {
      expect(decide(writing(length)), JSON.stringify(length)).toEqual({ kind: "CREATE", version: 1 });
    }
    // A school set of that part is still bound to the part's range.
    const school = decide(writing({ aboutWords: 80 }, "SCHOOL"));
    expect(school.kind === "REFUSE" && school.reasons).toEqual(["WORDS: Item 1 asks for about 80 words, the range is 70-100"]);
    // A broken length is still refused.
    const broken = decide(writing({ maxWords: 80 }));
    expect(broken.kind === "REFUSE" && broken.reasons[0]).toMatch(/^WRITING_RANGE: item 1: /);
  });

  const listeningTf = (waive?: string[]) =>
    parse({
      key: "official/invented/hoeren-2",
      level: "A1",
      part: "H2",
      format: "TF",
      title: "Hören 2",
      stimuli: [1, 2, 3].map((n) => ({ ref: "c" + n, title: "Ansage " + n, body: "A: Ansage Nummer " + n + ", der Zug fährt heute später ab.", speakers: [{ label: "A", voice: "A" }] })),
      items: [1, 2, 3].map((n) => ({
        stimulus: "c" + n,
        type: "TRUE_FALSE_NG",
        skillTag: "listening.detail",
        prompt: "Richtig oder falsch?",
        content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Der Zug " + n + " fährt pünktlich." }] },
        key: { kind: "TFNG", answers: { s1: "F" } },
      })),
      ...(waive ? { waive } : {}),
    });

  it("imports another provider's format unserved when the file waives FORMAT_NOT_IN_PART, and refuses it otherwise", () => {
    const refused = decide(listeningTf());
    expect(refused.kind === "REFUSE" && refused.reasons).toEqual(["FORMAT_NOT_IN_PART: Format TF is not a component of A1 H2"]);
    const file = listeningTf(["FORMAT_NOT_IN_PART"]);
    expect(decide(file)).toEqual({ kind: "CREATE", version: 1 });
    expect(isServedTeilSet(file)).toBe(false);
    expect(coverageCounts([{ ...file, version: 1 }]).size).toBe(0);
  });

  it("imports a 20-minute preparation time when the file waives SPEAKING_THINK_TIME", () => {
    const speaking = (waive?: string[]) =>
      parse({
        key: "official/invented/sprechen-1",
        level: "C1",
        part: "S3",
        format: "AUDIO",
        title: "Sprechen 1",
        stimuli: [],
        items: [
          {
            stimulus: null,
            type: "SPEAKING_PROMPT",
            skillTag: "speaking.presentation",
            prompt: "Halten Sie einen kurzen Vortrag über die Zukunft der Arbeit in Ihrer Stadt.",
            content: { kind: "SPEAKING", thinkSeconds: 1200, answerSeconds: 300, maxTakes: 1 },
            key: { kind: "NONE" },
            rubric: { contentPoints: ["Thema einleiten", "Beispiele nennen", "Schluss"] },
          },
        ],
        ...(waive ? { waive } : {}),
      });
    const refused = decide(speaking());
    expect(refused.kind === "REFUSE" && refused.reasons).toEqual(["SPEAKING_THINK_TIME: item 1: speaking think time must be 0 to 300 seconds"]);
    expect(decide(speaking(["SPEAKING_THINK_TIME"]))).toEqual({ kind: "CREATE", version: 1 });
  });

  it("imports texts matched to numbered pictures, unserved at a part of another format, with both waivers", () => {
    const pictures = (waive?: string[]) =>
      parse({
        key: "official/invented/lesen-3",
        level: "A1",
        part: "L1",
        format: "MATCH",
        title: "Lesen 3",
        stimuli: [{ ref: "t1", title: "Texte A bis C", body: "Text A: Heute ist das Café geschlossen. Text B: Der Bus fährt nicht. Text C: Bitte nicht rauchen." }],
        items: [
          {
            stimulus: "t1",
            type: "MATCHING",
            skillTag: "reading.detail",
            prompt: "Welches Bild passt zu welchem Text? Ein Bild ist zu viel.",
            content: {
              kind: "MATCHING",
              left: ["A", "B", "C"].map((l) => ({ id: "l" + l, text: "Text " + l })),
              right: [1, 2, 3, 4].map((n) => ({ id: "r" + n, text: "Bild " + n, image: { file: "media/bild-" + n + ".png", alt: "eine Szene " + n } })),
            },
            key: { kind: "MATCHING", pairs: { lA: "r2", lB: "r4", lC: "r1" } },
          },
        ],
        ...(waive ? { waive } : {}),
      });
    const refused = decide(pictures());
    expect(refused.kind === "REFUSE" && refused.reasons.map((r) => r.split(":")[0])).toEqual([
      "FORMAT_NOT_IN_PART",
      "MATCH_IMAGE_NOT_LETTERED",
      "MATCH_IMAGE_NOT_LETTERED",
      "MATCH_IMAGE_NOT_LETTERED",
      "MATCH_IMAGE_NOT_LETTERED",
    ]);
    const file = pictures(["FORMAT_NOT_IN_PART", "MATCH_IMAGE_NOT_LETTERED"]);
    expect(decide(file)).toEqual({ kind: "CREATE", version: 1 });
    expect(isServedTeilSet(file)).toBe(false);
  });
});
