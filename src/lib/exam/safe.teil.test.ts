import { describe, expect, it } from "vitest";
import { candidateSafe } from "@/lib/candidate-safe";
import { mulberry32 } from "./adaptive";
import { imageForSlot, makePresentation, stimulusImageSlot, teilPartLabelOf, toCandidateItem } from "./safe";
import { teilPartLabel } from "./teil/labels";
import { FORM_SET_EXAMPLE, SPEAKING_STEPS_SET_EXAMPLE } from "./teil/set-file.examples";
import { TEIL_LEVELS } from "./teil/types";
import { teilParts } from "./teil/template";
import { FORM_SKILL_TAG, type ImageRef, type ItemContent, type ItemKey, type ItemSnapshot } from "./types";

/* Invented content only: the examples are made up for the docs, the rest is written here. */

const pic = (n: number, alt: string): ImageRef => ({ storageKey: `bank/images/${String(n).repeat(16)}.webp`, w: 600, h: 400, alt });

const tag = { setId: "set-secret-id", setKey: "publisher/secret-set-key", source: "PUBLISHER" as const, title: "Lesen 1: Schilder", instruction: "Lesen Sie die Schilder. Richtig oder falsch?", order: 2 };

function reading(extra: Partial<ItemSnapshot> = {}): ItemSnapshot {
  return {
    id: "item-secret-id",
    section: "READING",
    level: "A1",
    difficulty: 0,
    type: "TRUE_FALSE_NG",
    skillTag: "reading.detail",
    stimulusId: "stim-secret-id",
    orderInStimulus: 0,
    prompt: "Richtig oder falsch?",
    content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Das Museum ist am Montag zu." }] },
    key: { kind: "TFNG", answers: { s1: "R" } },
    rubric: null,
    points: 1,
    stimulus: {
      id: "stim-secret-id",
      section: "READING",
      level: "A1",
      title: "Am Museum",
      body: "Montag geschlossen.",
      audioKey: null,
      audioDurationMs: null,
      images: [pic(1, "Ein Schild an der Tür"), pic(2, "Ein Plan des Hauses")],
    },
    teil: { ...tag, part: "L1", format: "TF" },
    ...extra,
  };
}

/** One item of an invented example set file, as a served snapshot. */
function fromExample(item: { type: string; skillTag: string; prompt: string; content: unknown; key: unknown }, section: ItemSnapshot["section"]): ItemSnapshot {
  return {
    id: "item-secret-id",
    section,
    level: "A1",
    difficulty: 0,
    type: item.type as ItemSnapshot["type"],
    skillTag: item.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: item.prompt,
    content: item.content as ItemContent,
    key: item.key as ItemKey,
    rubric: null,
    points: 1,
    stimulus: null,
  };
}

describe("a Teil item's part", () => {
  it("carries the part id, its German label and the set's instruction, and nothing of the set's identity (not its title)", () => {
    const item = toCandidateItem(reading(), {}, null, 1, { maxPlays: 2 });
    expect(item.part).toEqual({ id: "L1", label: "Lesen 1", title: "", instruction: "Lesen Sie die Schilder. Richtig oder falsch?" });
    const json = JSON.stringify(candidateSafe(item));
    for (const secret of ["set-secret-id", "secret-set-key", "PUBLISHER", "item-secret-id", "stim-secret-id", "reading.detail", "bank/images"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("is absent on every item that is not a Teil item", () => {
    const item = toCandidateItem(reading({ teil: undefined }), {}, null, 1, { maxPlays: 2 });
    expect("part" in item).toBe(false);
  });

  it("labels every template part the way teilPartLabel does (the local copy keeps the template out of the browser)", () => {
    for (const level of TEIL_LEVELS) for (const p of teilParts(level)) expect(teilPartLabelOf(p.id)).toBe(teilPartLabel(p.id));
    expect(teilPartLabelOf("X9")).toBe("X9");
  });
});

/** Every string of a value, keys included. */
function allStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      allStrings(x, out);
    }
  return out;
}

describe("a Teil placement item's part (candidateLabel)", () => {
  const placement = () => reading({ level: "B1", teil: { ...tag, part: "L1", format: "TF", candidateLabel: "Teil 2" } });

  it("shows the neutral label and the set's instruction, without part id or set title", () => {
    const item = toCandidateItem(placement(), {}, null, 1, { maxPlays: 2 });
    expect(item.part).toEqual({ id: "Teil 2", label: "Teil 2", title: "", instruction: "Lesen Sie die Schilder. Richtig oder falsch?" });
  });

  it("carries no level and no official part name anywhere in the candidate payload", () => {
    for (const snapshot of [placement(), { ...placement(), section: "LISTENING" as const, teil: { ...tag, part: "H2", format: "TF" as const, title: "Hören 2: B1 Ansagen", candidateLabel: "Teil 1" } }]) {
      const strings = allStrings(candidateSafe(toCandidateItem(snapshot, {}, null, 1, { maxPlays: 2 })));
      for (const s of strings) {
        expect(s).not.toMatch(/\b(A1|A2|B1|B2|C1|C2)\b/);
        expect(s).not.toMatch(/(Lesen|Hören|Sprachbausteine|Schreiben|Sprechen)\s*\d/);
      }
    }
  });

  it("without candidateLabel (a Teil verification exam) the part is unchanged", () => {
    const item = toCandidateItem(reading(), {}, null, 1, { maxPlays: 2 });
    expect(item.part).toEqual({ id: "L1", label: "Lesen 1", title: "", instruction: "Lesen Sie die Schilder. Richtig oder falsch?" });
  });
});

describe("a Teil item's stimulus title", () => {
  const withTitle = (title: string, listening = false): ItemSnapshot => {
    const snap = reading();
    snap.stimulus = { ...snap.stimulus!, title, ...(listening ? { section: "LISTENING" as const, audioKey: "bank/org/audio/x.mp3", audioDurationMs: 9000 } : {}) };
    return snap;
  };

  it("drops the source book's part label from a reading title", () => {
    const item = toCandidateItem(withTitle("Leseverstehen Teil 3: Anzeigen a–l"), {}, null, 1, { maxPlays: 2 });
    expect(item.stimulus?.title).toBe("Anzeigen a–l");
  });

  it("drops it from a listening title, and leaves an empty title when only the label was there", () => {
    expect(toCandidateItem(withTitle("Aufgabe 11: Wetterbericht", true), {}, null, 1, { maxPlays: 2 }).stimulus?.title).toBe("Wetterbericht");
    expect(toCandidateItem(withTitle("Aufgabe 12", true), {}, null, 1, { maxPlays: 2 }).stimulus?.title).toBe("");
  });

  it("leaves a real title alone", () => {
    expect(toCandidateItem(withTitle("Ein Tag auf dem Markt"), {}, null, 1, { maxPlays: 2 }).stimulus?.title).toBe("Ein Tag auf dem Markt");
  });

  it("does not touch the title of an item that is not a Teil item", () => {
    const snap = withTitle("Leseverstehen Teil 3: Anzeigen a–l");
    delete snap.teil;
    expect(toCandidateItem(snap, {}, null, 1, { maxPlays: 2 }).stimulus?.title).toBe("Leseverstehen Teil 3: Anzeigen a–l");
  });
});

describe("stimulus pictures", () => {
  it("reach the student as slots s0, s1 in reading order, with size and alt text and no storage key", () => {
    const item = toCandidateItem(reading(), {}, null, 1, { maxPlays: 2 });
    expect(item.stimulus).toEqual({
      kind: "READING",
      title: "Am Museum",
      text: "Montag geschlossen.",
      images: [
        { slot: "s0", w: 600, h: 400, alt: "Ein Schild an der Tür" },
        { slot: "s1", w: 600, h: 400, alt: "Ein Plan des Hauses" },
      ],
    });
    expect(stimulusImageSlot(1)).toBe("s1");
  });

  it("carry the card a picture goes into, and only to a picture that has one", () => {
    const snap = reading();
    snap.stimulus = { ...snap.stimulus!, images: [{ ...pic(1, "Ein Diagramm"), card: "Text B" }, pic(2, "Ein Plan")] };
    const item = toCandidateItem(snap, {}, null, 1, { maxPlays: 2 });
    expect(item.stimulus?.kind === "READING" && item.stimulus.images).toEqual([
      { slot: "s0", w: 600, h: 400, alt: "Ein Diagramm", card: "Text B" },
      { slot: "s1", w: 600, h: 400, alt: "Ein Plan" },
    ]);
    expect(JSON.stringify(candidateSafe(item))).not.toContain("bank/images");
  });

  it("are carried on a listening stimulus too", () => {
    const snap = reading();
    snap.stimulus = { ...snap.stimulus!, section: "LISTENING", audioKey: "bank/org/audio/secret.mp3", audioDurationMs: 9000 };
    const item = toCandidateItem(snap, {}, null, 1, { maxPlays: 2 });
    expect(item.stimulus?.kind === "LISTENING" && item.stimulus.images?.map((i) => i.slot)).toEqual(["s0", "s1"]);
  });

  it("leave a stimulus without pictures exactly as before", () => {
    const snap = reading();
    snap.stimulus = { ...snap.stimulus!, images: undefined };
    expect(toCandidateItem(snap, {}, null, 1, { maxPlays: 2 }).stimulus).toEqual({ kind: "READING", title: "Am Museum", text: "Montag geschlossen." });
    snap.stimulus = { ...snap.stimulus!, images: [] };
    expect(toCandidateItem(snap, {}, null, 1, { maxPlays: 2 }).stimulus).toEqual({ kind: "READING", title: "Am Museum", text: "Montag geschlossen." });
  });

  it("resolve back from their slot on the server, and nothing else does", () => {
    const snap = reading();
    expect(imageForSlot(snap, {}, "s0")?.alt).toBe("Ein Schild an der Tür");
    expect(imageForSlot(snap, {}, "s1")?.storageKey).toBe(`bank/images/${"2".repeat(16)}.webp`);
    expect(imageForSlot(snap, {}, "s2")).toBeNull();
    expect(imageForSlot(snap, {}, "p0")).toBeNull();
    expect(imageForSlot(snap, {}, "s")).toBeNull();
    expect(imageForSlot(snap, {}, "s01x")).toBeNull();
    expect(imageForSlot({ ...snap, stimulus: null }, {}, "s0")).toBeNull();
  });

  it("resolve on a choice item next to its option pictures (an alias is never an s-slot)", () => {
    const snap = reading();
    snap.type = "SINGLE_CHOICE";
    snap.content = { kind: "CHOICE", options: [{ id: "a", text: "Bild A", image: pic(3, "Option A") }, { id: "b", text: "Bild B" }] };
    snap.key = { kind: "CHOICE", correct: ["a"] };
    const pres = makePresentation(snap, mulberry32(4));
    expect(imageForSlot(snap, pres, pres.alias!.a)?.alt).toBe("Option A");
    expect(imageForSlot(snap, pres, "s1")?.alt).toBe("Ein Plan des Hauses");
  });
});

describe("speaking sub-questions", () => {
  it("are passed through in order with their own answer times", () => {
    const snap = fromExample(SPEAKING_STEPS_SET_EXAMPLE.items[0], "SPEAKING");
    const item = candidateSafe(toCandidateItem(snap, {}, null, 1, { maxPlays: 2 }));
    expect(item.content).toMatchObject({
      kind: "SPEAKING",
      thinkSeconds: 30,
      answerSeconds: 75,
      steps: [
        { text: "Wie heißen Sie und woher kommen Sie?", answerSeconds: 25 },
        { text: "Wo wohnen Sie und mit wem?", answerSeconds: 25 },
        { text: "Was machen Sie gern in Ihrer Freizeit?", answerSeconds: 25 },
      ],
    });
  });

  it("are absent from a speaking task without them", () => {
    const snap = fromExample({ ...SPEAKING_STEPS_SET_EXAMPLE.items[0], content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 } }, "SPEAKING");
    expect("steps" in toCandidateItem(snap, {}, null, 1, { maxPlays: 2 }).content).toBe(false);
  });
});

describe("a form (FORM)", () => {
  const form = fromExample(FORM_SET_EXAMPLE.items[0], "WRITING");

  it("is a GAP item laid out as a form, with typed fields and no skill tag or key", () => {
    expect(form.skillTag).toBe(FORM_SKILL_TAG);
    const item = candidateSafe(toCandidateItem(form, makePresentation(form, mulberry32(2)), null, 1, { maxPlays: 2 }));
    expect(item.content).toEqual({
      kind: "GAP",
      layout: "FORM",
      gaps: ["f1", "f2", "f3", "f4", "f5"].map((id) => ({ id, choices: null })),
    });
    const json = JSON.stringify(item);
    for (const secret of ["writing.form", "Hoffmann", "vierundzwanzig", "Schwimmkurs", "answers"]) expect(json).not.toContain(secret);
  });

  it("is never set on another gap item", () => {
    const item = toCandidateItem({ ...form, skillTag: "grammar.open" }, {}, null, 1, { maxPlays: 2 });
    expect(item.content.kind === "GAP" && "layout" in item.content).toBe(false);
  });
});
