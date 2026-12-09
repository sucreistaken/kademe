import { beforeEach, describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { Executor } from "@/db/executor";
import { parseTeilSetFile, setContentHash, type TeilSetFile } from "@/lib/exam/teil/set-file";
import { thetaForLevel } from "@/lib/exam/cefr";
import { recordDialogReview, type DialogSample } from "@/lib/exam/teil/dialog-review";
import { isServedTeilSet } from "@/lib/exam/teil/served";
import { DIALOG_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import type { DialogKey } from "@/lib/exam/types";
import { proxyDb, type FakeDbState } from "@/server/create/test-fake-db";
import {
  coverageCounts,
  coverageKey,
  coverageMarkdown,
  coverageRows,
  coverageText,
  coverageVoicedCounts,
  decideTeilFile,
  dialogCardProblems,
  itemProblemLines,
  itemRows,
  loadCardSnapshot,
  loadLiveSets,
  setRow,
  stimulusRows,
  teilDbMode,
  teilImportRefusal,
  unservedSets,
  unvoicedSets,
  type CardSnapshot,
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
    expect(rows[0].images?.[0]).not.toHaveProperty("card");
    expect(rows[1]).toMatchObject({ teilOrder: 1, audioKey: null, audioMime: null, audioDurationMs: null, maxPlays: null, images: null });
    for (const r of rows) {
      expect(r).not.toHaveProperty("teilSetId");
      expect(r).not.toHaveProperty("seedKey");
      expect(r).not.toHaveProperty("courseForm");
    }
  });

  it("keeps a picture's card, so the screen can draw it inside that card of the text", () => {
    const f = invented();
    f.stimuli[0].images = [{ file: "media/p.png", alt: "Ein Bild", card: "Text 3" }, { file: "media/p.png", alt: "Noch eins" }];
    const rows = stimulusRows(f, "org-1", media);
    expect(rows[0].images).toEqual([
      { storageKey: KEY, w: 640, h: 480, alt: "Ein Bild", card: "Text 3" },
      { storageKey: KEY, w: 640, h: 480, alt: "Noch eins" },
    ]);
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
  it("reaches production only with --production and a matching --confirm-db, like the top-up", () => {
    const prod = "postgresql://kademe:secret@127.0.0.1:5434/kademe";
    const mode = (...args: string[]) => teilDbMode(args);
    expect(teilImportRefusal(prod, mode("--production", "--confirm-db=127.0.0.1:5434/kademe"))).toBeNull();
    expect(teilImportRefusal(prod, mode("--production"))).toMatch(/--confirm-db=127\.0\.0\.1:5434\/kademe/);
    expect(teilImportRefusal(prod, mode("--production", "--confirm-db=127.0.0.1:5434/kademe_teil"))).toMatch(/does not match/);
    expect(teilImportRefusal(prod, mode("--confirm-db=127.0.0.1:5434/kademe"))).toMatch(/only works together with --production/);
    expect(teilImportRefusal(prod, mode("--production", "--allow-working-db", "--confirm-db=127.0.0.1:5434/kademe"))).toMatch(/cannot be combined/);
    expect(teilImportRefusal(prod, mode("--allow-working-db"))).toMatch(/shared/);
  });
  it("reads the database flags from the arguments", () => {
    expect(teilDbMode(["root", "--dry-run"])).toEqual({ allowWorkingDb: false, production: false });
    expect(teilDbMode(["--production", "--confirm-db=127.0.0.1:5434/kademe"])).toEqual({ allowWorkingDb: false, production: true, confirmDb: "127.0.0.1:5434/kademe" });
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

  it("lists an official four-option (MC4) set under the unserved sets, never as coverage", () => {
    const mc4: LiveSet = { key: "official/c/lesen-3-mc4", version: 1, level: "B2", part: "L3", format: "MC4" };
    expect(coverageCounts([mc4]).size).toBe(0);
    const rows = coverageRows(coverageCounts([mc4]));
    expect(rows.some((r) => r.format === "MC4")).toBe(false);
    expect(coverageText(rows, [], unservedSets([mc4]))).toMatch(/Unserved sets \(1\)[^\n]*\n {2}B2 L3\s+MC4\s+official\/c\/lesen-3-mc4 v1/);
    expect(coverageMarkdown(rows, [], unservedSets([mc4]))).toContain("| B2 | L3 | MC4 | official/c/lesen-3-mc4 v1 |");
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

  const fourOptions = (options: number, json: Record<string, unknown> = {}) =>
    parse({
      key: "official/invented/lesen-3",
      level: "B2",
      part: "L3",
      format: "MC4",
      title: "Lesen 3",
      stimuli: [{ ref: "t1", title: "Ein Text", body: "Die Bibliothek der Stadt bleibt im August wegen Bauarbeiten geschlossen." }],
      items: [1, 2].map((n) => ({
        stimulus: "t1",
        type: "SINGLE_CHOICE",
        skillTag: "reading.detail",
        prompt: "Frage " + n + ": Was steht im Text?",
        content: { kind: "CHOICE", options: Array.from({ length: options }, (_, i) => ({ id: "abcdef"[i], text: "Aussage " + (i + 1) + "." })) },
        key: { kind: "CHOICE", correct: ["a"] },
      })),
      waive: ["FORMAT_NOT_IN_PART"],
      ...json,
    });

  it("imports an official four-option (MC4) set unserved, with the default item rules, and never an AI one", () => {
    const file = fourOptions(4);
    expect(itemProblemLines(file)).toEqual([]);
    expect(decide(file)).toEqual({ kind: "CREATE", version: 1 });
    expect(isServedTeilSet(file)).toBe(false);
    expect(unservedSets([{ ...file, version: 1 }]).map((s) => s.format)).toEqual(["MC4"]);
    expect(coverageCounts([{ ...file, version: 1 }]).size).toBe(0);
    const unwaived = decide(fourOptions(4, { waive: undefined }));
    expect(unwaived.kind === "REFUSE" && unwaived.reasons).toEqual(["FORMAT_NOT_IN_PART: Format MC4 is not a component of B2 L3"]);
    const ai = decide(fourOptions(4, { source: "AI", waive: undefined }));
    expect(ai.kind === "REFUSE" && ai.reasons).toContain("FORMAT_NOT_IN_PART: Format MC4 is not a component of B2 L3");
  });

  it("refuses a choice of five or six options as a shape that is not built", () => {
    for (const n of [5, 6]) {
      const refused = decide(fourOptions(n));
      expect(refused.kind === "REFUSE" && refused.reasons, String(n)).toEqual([
        `ITEM_FORMAT: Item 1 has ${n} options: a choice of five or more options is not built (only MC2, MC3 and MC4 are).`,
        `ITEM_FORMAT: Item 2 has ${n} options: a choice of five or more options is not built (only MC2, MC3 and MC4 are).`,
      ]);
    }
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

/*
 * Dialogue sets (plan 2026-12-04 step 6, P5.1 and P5.3). The F5 example is an AI dialogue; the official variant is the
 * same script written on an invented card set.
 */
describe("dialogue sets", () => {
  const SAMPLES: DialogSample[] = [
    { turn: 1, kind: "COOPERATIVE", answer: "Ich möchte gern an den See fahren." },
    { turn: 1, kind: "CONTRARY", answer: "Ich weiß nicht, entscheide du." },
    { turn: 2, kind: "COOPERATIVE", answer: "Dann am Samstag um drei Uhr." },
    { turn: 2, kind: "CONTRARY", answer: "Samstag geht nicht, lieber am Sonntag." },
    { turn: 3, kind: "COOPERATIVE", answer: "Wir fahren mit dem Bus." },
    { turn: 3, kind: "CONTRARY", answer: "Ich nehme mein Auto." },
    { turn: 4, kind: "COOPERATIVE", answer: "Ich bringe Brötchen mit." },
    { turn: 4, kind: "CONTRARY", answer: "Ich bringe nichts mit, wir essen dort." },
  ];

  const parse = (json: unknown): TeilSetFile => {
    const r = parseTeilSetFile(json);
    if (!r.ok) throw new Error(r.errors.join("; "));
    return r.file;
  };
  const aiDialogue = () => parse(structuredClone(DIALOG_SET_EXAMPLE));
  const officialDialogue = () =>
    parse({
      ...structuredClone(DIALOG_SET_EXAMPLE),
      key: "official/invented/sprechen-3-dialog",
      source: "OFFICIAL",
      provider: "invented",
      sourceRef: { file: "invented.pdf", exam: "Modellsatz", part: "Sprechen 3" },
      card: { set: "official/invented/sprechen-3" },
    });
  /** The file with its recorded review and blind block, as `teil:dialog-check --record` leaves them. */
  const reviewed = (file: TeilSetFile) => {
    const r = recordDialogReview(file, { solver: "reviewer-x", overall: { fits: true }, samples: SAMPLES.map((x) => ({ ...x, fits: true })) });
    if (!r.ok) throw new Error(r.problems.join("; "));
    return { file: { ...file, blind: r.blind }, review: JSON.parse(JSON.stringify(r.review)) as unknown };
  };
  const decide = (file: TeilSetFile, opts: { review?: unknown; cardProblems?: string[]; allowUnverified?: boolean } = {}) =>
    decideTeilFile(file, [], { audioSeconds: {}, mediaProblems: [], allowUnverified: opts.allowUnverified ?? false, review: opts.review, cardProblems: opts.cardProblems });

  describe("dialogCardProblems", () => {
    const file = officialDialogue();
    const card: CardSnapshot = { key: "official/invented/sprechen-3", level: "A2", part: "S3", prompt: file.items[0].prompt, instruction: file.instruction, images: ["bank/images/a.webp", "bank/images/b.webp"] };

    it("accepts a dialogue whose prompt, instruction and pictures equal the card set's", () => {
      expect(dialogCardProblems(file, card, null, ["bank/images/a.webp", "bank/images/b.webp"])).toEqual([]);
      expect(dialogCardProblems(aiDialogue(), null, null, [])).toEqual([]);
    });

    it("refuses a card set that is not in the bank, and a missing partner card", () => {
      expect(dialogCardProblems(file, null, null, [])).toEqual(["CARD_NOT_FOUND: official/invented/sprechen-3 has no live set in the bank: import the card set first"]);
      const pair = { ...file, card: { set: card.key, partnerSet: "official/invented/sprechen-3-b" } };
      expect(dialogCardProblems(pair, card, null, card.images)).toEqual(["CARD_NOT_FOUND: official/invented/sprechen-3-b has no live set in the bank: import the card set first"]);
      expect(dialogCardProblems(pair, card, { ...card, key: "official/invented/sprechen-3-b" }, card.images)).toEqual([]);
    });

    it("refuses a changed prompt or instruction, pictures in another order and a card of another part", () => {
      expect(dialogCardProblems(file, { ...card, prompt: card.prompt + " " }, null, card.images)).toEqual(["CARD_MISMATCH: prompt differs from official/invented/sprechen-3"]);
      expect(dialogCardProblems(file, { ...card, instruction: "Sprechen Sie." }, null, card.images)).toEqual(["CARD_MISMATCH: instruction differs from official/invented/sprechen-3"]);
      expect(dialogCardProblems(file, card, null, [...card.images].reverse())).toEqual(["CARD_MISMATCH: pictures differ from official/invented/sprechen-3"]);
      expect(dialogCardProblems(file, { ...card, part: "S1" }, null, card.images)).toEqual(["CARD_MISMATCH: official/invented/sprechen-3 is A2 S1, the dialogue A2 S3"]);
    });
  });

  describe("loadCardSnapshot", () => {
    const fake: FakeDbState = { results: [], calls: [] };
    const x = proxyDb(fake) as Executor;
    beforeEach(() => {
      fake.results = [];
      fake.calls = [];
    });

    it("reads the newest version of the key and its single item", async () => {
      fake.results = [
        [{ id: "set-2", key: "official/c", version: 2, status: "APPROVED", level: "A2", part: "S3", instruction: "Sprechen Sie." }],
        [{ prompt: "Die Karte.", content: { kind: "SPEAKING", images: [{ storageKey: "bank/images/a.webp" }, { storageKey: "bank/images/b.webp" }] } }],
      ];
      expect(await loadCardSnapshot("org-1", "official/c", x)).toEqual({ key: "official/c", level: "A2", part: "S3", prompt: "Die Karte.", instruction: "Sprechen Sie.", images: ["bank/images/a.webp", "bank/images/b.webp"] });
      const dialect = new PgDialect();
      const first = dialect.sqlToQuery(fake.calls.find(([op]) => op === "where")![1][0] as never);
      expect(first.params).toEqual(["org-1", "official/c"]);
      expect(fake.calls.some(([op]) => op === "orderBy")).toBe(true);
    });

    it("is null when the key is missing, its newest version is retired or it holds more than one item", async () => {
      fake.results = [[]];
      expect(await loadCardSnapshot("org-1", "official/c", x)).toBeNull();
      fake.results = [[{ id: "set-2", key: "official/c", version: 2, status: "RETIRED", level: "A2", part: "S3", instruction: "" }]];
      expect(await loadCardSnapshot("org-1", "official/c", x)).toBeNull();
      fake.results = [[{ id: "set-2", key: "official/c", version: 2, status: "APPROVED", level: "A2", part: "S3", instruction: "" }], [{ prompt: "a", content: {} }, { prompt: "b", content: {} }]];
      expect(await loadCardSnapshot("org-1", "official/c", x)).toBeNull();
    });
  });

  describe("decideTeilFile on a dialogue", () => {
    it("imports an AI dialogue without a card once its blind review is recorded", () => {
      const { file, review } = reviewed(aiDialogue());
      expect(decide(file, { review })).toEqual({ kind: "CREATE", version: 1 });
    });

    it("refuses a dialogue without its review file, or with a review of an older version", () => {
      const { file, review } = reviewed(aiDialogue());
      const missing = decide(file);
      expect(missing.kind === "REFUSE" && missing.reasons).toEqual([expect.stringMatching(/^DIALOG_REVIEW: no review file next to the set/)]);
      const changed = structuredClone(file);
      (changed.items[0].key as DialogKey).turns[4].line.say = "Prima. Und was machen wir, wenn es am Wochenende regnet?";
      const stale = decide(changed, { review });
      expect(stale.kind === "REFUSE" && stale.reasons).toEqual(["DIALOG_REVIEW: the set changed after its review: review it again"]);
    });

    it("refuses an official dialogue whose card does not match, and one without an agreed review even with --allow-unverified", () => {
      const { file, review } = reviewed(officialDialogue());
      expect(decide(file, { review, cardProblems: [] })).toEqual({ kind: "CREATE", version: 1 });
      const mismatch = decide(file, { review, cardProblems: ["CARD_MISMATCH: prompt differs from official/invented/sprechen-3"] });
      expect(mismatch.kind === "REFUSE" && mismatch.reasons).toEqual(["CARD_MISMATCH: prompt differs from official/invented/sprechen-3"]);
      const unverified = decide({ ...file, blind: undefined }, { review, cardProblems: [], allowUnverified: true });
      expect(unverified.kind === "REFUSE" && unverified.reasons).toEqual([expect.stringMatching(/^DIALOG_REVIEW: no agreed blind review/)]);
    });

    it("stamps every dialogue item AI-written, whatever the set's source, and keeps the script as the key", () => {
      const official = officialDialogue();
      const [row] = itemRows(official, "org-1", media, {});
      expect(row).toMatchObject({ origin: "AI", type: "SPEAKING_PROMPT", section: "SPEAKING", stimulusId: null });
      expect(row.answerKey).toEqual(official.items[0].key);
      expect(itemRows(aiDialogue(), "org-1", media, {})[0].origin).toBe("AI");
      expect(itemRows(invented(), "org-1", media, { c1: "s1", c2: "s2" }).every((r) => r.origin === "TEACHER")).toBe(true);
    });
  });

  describe("coverage of the dialogue parts (n sets, m voiced)", () => {
    const live: LiveSet[] = [
      { key: "ai/a2-s3-dialog/ausflug", version: 1, level: "A2", part: "S3", format: "DIALOG", source: "AI", voiced: true },
      { key: "ai/a2-s3-dialog/kino", version: 2, level: "A2", part: "S3", format: "DIALOG", source: "AI", voiced: false },
      { key: "ai/b1-s4-dialog/rueckfragen-1", version: 1, level: "B1", part: "S4", format: "DIALOG", source: "AI", voiced: false },
      { key: "official/a/lesen-3-tf", version: 1, level: "B1", part: "L3", format: "TF" },
    ];

    it("counts the voiced sets and lists the unvoiced ones", () => {
      expect([...coverageVoicedCounts(live)]).toEqual([[coverageKey("A2", "S3", "DIALOG"), 1]]);
      expect(unvoicedSets(live).map((s) => s.key)).toEqual(["ai/a2-s3-dialog/kino", "ai/b1-s4-dialog/rueckfragen-1"]);
      const rows = coverageRows(coverageCounts(live), new Map(), coverageVoicedCounts(live));
      expect(rows.find((r) => r.level === "A2" && r.part === "S3")).toMatchObject({ sets: 2, voiced: 1 });
      expect(rows.find((r) => r.level === "B1" && r.part === "L3" && r.format === "TF")?.voiced).toBeUndefined();
      const text = coverageText(rows, [], [], unvoicedSets(live));
      expect(text).toMatch(/A2 S3\s+DIALOG\s+2 set\(s\), 1 voiced\n/);
      expect(text).toMatch(/B1 S4\s+DIALOG\s+1 set\(s\), 0 voiced {2}NO VOICED SET\n/);
      expect(text).toMatch(/A1 S3\s+DIALOG\s+0 set\(s\), 0 voiced {2}NO SET\n/);
      expect(text).toMatch(/B1 L3\s+TF\s+1 set\(s\)\n/);
      expect(text).toContain("1 of 9 dialogue parts have a voiced set.");
      expect(text).toMatch(/Unvoiced dialogue sets \(2\)\. Served only once pnpm bank:tts has voiced every line:\n {2}A2 S3\s+DIALOG\s+ai\/a2-s3-dialog\/kino v2\n {2}B1 S4\s+DIALOG\s+ai\/b1-s4-dialog\/rueckfragen-1 v1/);
      const md = coverageMarkdown(rows, [], [], unvoicedSets(live));
      expect(md).toContain("| A2 | S3 | DIALOG | 1 | 2 (1 voiced) | 0 |");
      expect(md).toContain("| A1 | S3 | DIALOG | 1 | none | 0 |");
      expect(md).toContain("| A2 | S3 | DIALOG | ai/a2-s3-dialog/kino v2 |");
    });

    it("loads whether each live dialogue set is voiced from its items' scripts", async () => {
      const fake: FakeDbState = { results: [], calls: [] };
      const voiced = structuredClone(DIALOG_SET_EXAMPLE.items[0].key) as unknown as DialogKey;
      for (const t of voiced.turns) {
        t.line.audioKey = "bank/audio/x.mp3";
        if (t.alt) t.alt.line.audioKey = "bank/audio/y.mp3";
      }
      fake.results = [
        [
          { id: "d1", key: "ai/d1", version: 1, level: "A2", part: "S3", format: "DIALOG", source: "AI" },
          { id: "d2", key: "ai/d2", version: 1, level: "A2", part: "S3", format: "DIALOG", source: "AI" },
          { id: "t1", key: "official/t", version: 1, level: "B1", part: "L3", format: "TF", source: "OFFICIAL" },
        ],
        [
          { setId: "d1", key: voiced },
          { setId: "d2", key: DIALOG_SET_EXAMPLE.items[0].key },
        ],
      ];
      const sets = await loadLiveSets("org-1", proxyDb(fake) as Executor);
      expect(sets).toEqual([
        { key: "ai/d1", version: 1, level: "A2", part: "S3", format: "DIALOG", source: "AI", voiced: true },
        { key: "ai/d2", version: 1, level: "A2", part: "S3", format: "DIALOG", source: "AI", voiced: false },
        { key: "official/t", version: 1, level: "B1", part: "L3", format: "TF", source: "OFFICIAL" },
      ]);
    });
  });
});

describe("decideTeilFile on a key the owner edited in the panel (set editor)", () => {
  const file = invented();
  const panelVersion = { key: file.key, version: 2, contentHash: "panel-hash", status: "APPROVED", reviewVerdict: null, editedAt: new Date("2026-12-10T09:00:00Z") };
  const importVersion = (hash: string) => ({ key: file.key, version: 1, contentHash: hash, status: "RETIRED", reviewVerdict: null, editedAt: null });
  const opts = { audioSeconds: { "media/c1.mp3": 31.5 }, mediaProblems: [], allowUnverified: false };

  it("refuses a changed file EDITED_IN_PANEL, keeps the panel's version for an unchanged one, and overwrites only when told", () => {
    const changed = decideTeilFile(file, [importVersion("older"), panelVersion], opts);
    expect(changed.kind === "REFUSE" && changed.reasons).toEqual([expect.stringMatching(/^EDITED_IN_PANEL: edited in the panel on 2026-12-10/)]);
    expect(decideTeilFile(file, [importVersion(setContentHash(file)), panelVersion], opts)).toEqual({ kind: "SKIP", reason: "PANEL_EDIT_KEPT" });
    expect(decideTeilFile(file, [importVersion("older"), panelVersion], { ...opts, overwritePanelEdits: true })).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
  });
});
