import { describe, expect, it } from "vitest";
import { mapContentImages, mediaFilesOf, mediaProblems, parseTeilSetFile, setContentHash, toCheckable, type TeilSetFile } from "./set-file";
import { DIALOG_SET_EXAMPLE } from "./set-file.examples";

/** An invented valid set: one reading text with a picture, a choice item with picture options. */
function validJson(): Record<string, unknown> {
  return {
    schema: 1,
    key: "publisher/invented-b1/lesen-3",
    level: "B1",
    part: "L3",
    format: "TF",
    source: "OFFICIAL",
    provider: "invented",
    sourceRef: { file: "invented.pdf", exam: "Test 1", part: "Lesen 3" },
    licenseNote: "invented",
    title: "Lesen 3",
    instruction: "Lesen Sie.",
    stimuli: [
      { ref: "t1", title: "Text", body: "Ein kurzer Text.", images: [{ file: "media/sign.png", alt: "Ein Schild" }] },
      { ref: "c1", title: "Clip", body: "A: Hallo.\nB: Guten Tag.", speakers: [{ label: "A", voice: "A" }, { label: "B", voice: "B" }], audio: { file: "media/clip.mp3" } },
    ],
    items: [
      {
        stimulus: "t1",
        type: "TRUE_FALSE_NG",
        skillTag: "reading.detail",
        prompt: "Richtig oder falsch?",
        content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Aussage eins" }] },
        key: { kind: "TFNG", answers: { s1: "R" } },
      },
      {
        stimulus: null,
        type: "SINGLE_CHOICE",
        skillTag: "reading.detail",
        prompt: "Welches Bild?",
        content: {
          kind: "CHOICE",
          options: [
            { id: "a", text: "", image: { file: "media/a.png", alt: "Bild A" } },
            { id: "b", text: "", image: { file: "media/b.png", alt: "Bild B" } },
            { id: "c", text: "Text C" },
          ],
        },
        key: { kind: "CHOICE", correct: ["a"] },
      },
      {
        stimulus: null,
        type: "MATCHING",
        skillTag: "reading.detail",
        prompt: "Zuordnen",
        content: {
          kind: "MATCHING",
          left: [{ id: "l1", text: "Eins" }, { id: "l2", text: "Zwei" }],
          right: [{ id: "r1", text: "A", image: { file: "media/m1.png", alt: "m1" } }, { id: "r2", text: "B" }, { id: "r3", text: "C" }],
        },
        key: { kind: "MATCHING", pairs: { l1: "r1", l2: "r2" } },
      },
      {
        stimulus: null,
        type: "WRITING_PROMPT",
        skillTag: "writing.formal",
        prompt: "Schreiben Sie.",
        content: { kind: "WRITING", minWords: 40, maxWords: 60, images: [{ file: "media/w.png", alt: "w" }] },
        key: { kind: "NONE" },
        rubric: { contentPoints: ["x"] },
      },
    ],
    answerSource: "Lösungen p. 1",
    blind: { agreed: true, solver: "x" },
  };
}

const parsed = (json: unknown): TeilSetFile => {
  const r = parseTeilSetFile(json);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.file;
};

describe("parseTeilSetFile", () => {
  it("accepts a valid invented file", () => {
    expect(parseTeilSetFile(validJson()).ok).toBe(true);
  });

  describe("DIALOG files (step 6)", () => {
    const dialogJson = () => structuredClone(DIALOG_SET_EXAMPLE) as unknown as Record<string, unknown> & { items: Array<{ key: { turns: Array<{ line: Record<string, unknown>; alt?: { line: Record<string, unknown> } }> } }> };

    it("takes a DIALOG key and passes it through unchanged", () => {
      const file = parsed(dialogJson());
      expect(file.items[0].key).toEqual(DIALOG_SET_EXAMPLE.items[0].key);
      expect(toCheckable(file, {}).card).toBe(false);
    });

    it("takes card on a DIALOG file only, and hands it to the checker", () => {
      const official = { ...dialogJson(), source: "OFFICIAL", provider: "invented", card: { set: "official/invented-a2/sprechen-3", partnerSet: "official/invented-a2/sprechen-3-b" } };
      expect(toCheckable(parsed(official), {}).card).toBe(true);
      const r = parseTeilSetFile({ ...validJson(), card: { set: "official/invented-b1/lesen-3" } });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join("\n")).toContain("card: card belongs to a DIALOG set only");
      expect(parseTeilSetFile({ ...dialogJson(), card: { set: "Bad Key" } }).ok).toBe(false);
      expect(parseTeilSetFile({ ...dialogJson(), card: { set: "official/x", extra: 1 } }).ok).toBe(false);
    });

    it("refuses partner audio written in the file: bank:tts makes it", () => {
      const json = dialogJson();
      json.items[0].key.turns[0].line.audioKey = "bank/audio/x.mp3";
      json.items[0].key.turns[1].alt!.line.audioMs = 2400;
      const r = parseTeilSetFile(json);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.errors).toEqual([
          "items.0.key.turns.0.line: a partner line has audioKey or audioMs: audio is made by bank:tts, never written in a set file",
          "items.0.key.turns.1.alt.line: a partner line has audioKey or audioMs: audio is made by bank:tts, never written in a set file",
        ]);
      }
    });
  });

  it.each([
    ["answerSource", (j: Record<string, unknown>) => delete j.answerSource],
    ["key", (j: Record<string, unknown>) => (j.key = "Bad Key")],
    ["level", (j: Record<string, unknown>) => (j.level = "C2")],
    ["schema", (j: Record<string, unknown>) => (j.schema = 2)],
    ["format", (j: Record<string, unknown>) => (j.format = "NOPE")],
    ["extra", (j: Record<string, unknown>) => (j.extra = 1)],
  ])("refuses a bad %s with a message naming the field", (field, mutate) => {
    const json = validJson();
    mutate(json);
    const r = parseTeilSetFile(json);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain(field);
  });

  it("refuses a script line without a declared speaker and an unknown waive code", () => {
    const json = validJson() as { stimuli: Array<Record<string, unknown>>; waive?: string[] };
    json.stimuli[1].body = "Z: Hallo.";
    json.waive = ["NOT_A_CODE"];
    const r = parseTeilSetFile(json);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const text = r.errors.join("\n");
      expect(text).toContain("declared speaker");
      expect(text).toContain("waive");
    }
  });

  it("lets an official or publisher file waive FORMAT_NOT_IN_PART, never an AI or school file", () => {
    for (const source of ["OFFICIAL", "PUBLISHER"]) {
      expect(parseTeilSetFile({ ...validJson(), source, waive: ["FORMAT_NOT_IN_PART", "SPEAKING_THINK_TIME", "MATCH_IMAGE_NOT_LETTERED"] }).ok, source).toBe(true);
    }
    for (const source of ["AI", "SCHOOL"]) {
      const r = parseTeilSetFile({ ...validJson(), source, waive: ["FORMAT_NOT_IN_PART"] });
      expect(r.ok, source).toBe(false);
      if (!r.ok) expect(r.errors.join("\n")).toMatch(/^waive: .*only an OFFICIAL or PUBLISHER set/m);
      // Their item problem waivers are not touched by this.
      expect(parseTeilSetFile({ ...validJson(), source, waive: ["WORDBANK_FEW_DISTRACTORS"] }).ok, source).toBe(true);
    }
  });

  it("accepts a stimulus picture's card (the heading line it goes into) and nowhere else", () => {
    const json = validJson() as { stimuli: Array<{ images?: Array<Record<string, unknown>> }>; items: Array<{ content: { images?: Array<Record<string, unknown>> } }> };
    json.stimuli[0].images = [{ file: "media/sign.png", alt: "Ein Schild", card: "### Umfrage 2024" }];
    const ok = parseTeilSetFile(json);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.file.stimuli[0].images).toEqual([{ file: "media/sign.png", alt: "Ein Schild", card: "### Umfrage 2024" }]);

    const empty = structuredClone(json);
    empty.stimuli[0].images = [{ file: "media/sign.png", alt: "Ein Schild", card: "" }];
    expect(parseTeilSetFile(empty).ok).toBe(false);

    // A task picture has no card to go into.
    const task = validJson() as { items: Array<{ content: { kind: string; images?: Array<Record<string, unknown>> } }> };
    const writing = task.items.find((i) => i.content.kind === "WRITING")!;
    writing.content.images = [{ file: "media/w.png", alt: "w", card: "Text 1" }];
    const r = parseTeilSetFile(task);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("card");
  });

  it("refuses a repeated stimulus ref", () => {
    const json = validJson() as { stimuli: Array<Record<string, unknown>> };
    json.stimuli[0].ref = "c1";
    const r = parseTeilSetFile(json);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("used twice");
  });
});

describe("mediaFilesOf and mediaProblems", () => {
  it("finds stimulus pictures, audio, option pictures, matching target pictures and task pictures", () => {
    expect(mediaFilesOf(parsed(validJson())).sort()).toEqual(
      ["media/a.png", "media/b.png", "media/clip.mp3", "media/m1.png", "media/sign.png", "media/w.png"].sort(),
    );
  });

  it("flags ../x.png, /abs.png and a missing file", () => {
    const json = validJson() as { stimuli: Array<{ images?: Array<{ file: string; alt: string }> }> };
    json.stimuli[0].images = [
      { file: "../x.png", alt: "x" },
      { file: "/abs.png", alt: "y" },
    ];
    const problems = mediaProblems(parsed(json), (rel) => rel !== "media/clip.mp3");
    expect(problems.some((p) => p.includes("../x.png") && p.includes("leaves"))).toBe(true);
    expect(problems.some((p) => p.includes("/abs.png") && p.includes("absolute"))).toBe(true);
    expect(problems.some((p) => p.includes("media/clip.mp3") && p.includes("does not exist"))).toBe(true);
  });

  it("has no problem when every file exists inside the folder", () => {
    expect(mediaProblems(parsed(validJson()), () => true)).toEqual([]);
  });
});

describe("setContentHash", () => {
  it("ignores blind and key order, and changes when one option text changes", () => {
    const a = parsed(validJson());
    const b = parsed({ ...validJson(), blind: { agreed: false, solver: "someone else", notes: "n" } });
    expect(setContentHash(a)).toBe(setContentHash(b));
    const reordered = parsed(Object.fromEntries(Object.entries(validJson()).reverse()));
    expect(setContentHash(reordered)).toBe(setContentHash(a));
    const changed = validJson() as { items: Array<{ content: { options?: Array<{ text: string }> } }> };
    changed.items[1].content.options![2].text = "Text D";
    expect(setContentHash(parsed(changed))).not.toBe(setContentHash(a));
  });
});

describe("toCheckable", () => {
  it("maps recording, script and seconds", () => {
    const c = toCheckable(parsed(validJson()), { "media/clip.mp3": 31 });
    expect(c.stimuli[0]).toMatchObject({ ref: "t1", hasRecording: false, hasScript: false, seconds: null, maxPlays: null });
    expect(c.stimuli[1]).toMatchObject({ ref: "c1", hasRecording: true, hasScript: true, seconds: 31 });
    expect(c.items).toHaveLength(4);
  });
});

describe("mapContentImages", () => {
  it("replaces { file, alt } at every picture position and nowhere else", () => {
    const f = parsed(validJson());
    const toImage = (m: { file: string; alt?: string }) => ({ storageKey: `bank/images/${"0".repeat(16)}.webp`, w: 1, h: 2, alt: m.alt ?? m.file });
    const choice = mapContentImages(f.items[1].content, toImage);
    expect(choice.kind === "CHOICE" && choice.options[0].image?.alt).toBe("Bild A");
    expect(choice.kind === "CHOICE" && choice.options[2].image).toBeUndefined();
    const match = mapContentImages(f.items[2].content, toImage);
    expect(match.kind === "MATCHING" && match.right[0].image?.w).toBe(1);
    const writing = mapContentImages(f.items[3].content, toImage);
    expect(writing.kind === "WRITING" && writing.images?.[0].h).toBe(2);
    expect(mapContentImages(f.items[0].content, toImage)).toEqual(f.items[0].content);
  });
});
