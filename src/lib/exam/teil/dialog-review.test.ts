import { describe, expect, it } from "vitest";
import type { DialogKey } from "../types";
import {
  blindDialogFile,
  dialogReviewPath,
  dialogReviewProblems,
  dialogSampleGaps,
  missingDialogLines,
  parseDialogReviewInput,
  recordDialogReview,
  routeSamples,
  withDialogLineAudio,
  type DialogReviewInput,
  type DialogSample,
} from "./dialog-review";
import { parseTeilSetFile, setContentHash, type TeilSetFile } from "./set-file";
import { DIALOG_SET_EXAMPLE } from "./set-file.examples";

/* The F5 example (A2 S3, five turns, alternatives on turns 2 and 4) and an invented follow-up dialogue (B1 S4). */

function example(): TeilSetFile {
  const r = parseTeilSetFile(structuredClone(DIALOG_SET_EXAMPLE));
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.file;
}

const scriptOf = (file: TeilSetFile) => file.items[0].key as DialogKey;

function followUp(): TeilSetFile {
  const r = parseTeilSetFile({
    schema: 1,
    key: "ai/b1-s4-dialog/invented",
    level: "B1",
    part: "S4",
    format: "DIALOG",
    source: "AI",
    provider: "campus-german",
    sourceRef: { file: "invented", exam: "invented", part: "Sprechen 4" },
    licenseNote: "invented",
    title: "Sprechen 4",
    instruction: "Beantworten Sie die Fragen.",
    stimuli: [],
    items: [
      {
        stimulus: null,
        type: "SPEAKING_PROMPT",
        skillTag: "speaking.dialogue",
        prompt: "Ihre Gesprächspartnerin stellt Ihnen drei Fragen zu Ihrer Präsentation.",
        content: { kind: "SPEAKING", thinkSeconds: 15, answerSeconds: 120, maxTakes: 1, dialog: { partner: "Frau Test", turns: [{ answerSeconds: 40 }, { answerSeconds: 40 }, { answerSeconds: 40 }] } },
        key: {
          kind: "DIALOG",
          voice: "D",
          turns: [
            { line: { say: "Vielen Dank. Was war für Sie bei diesem Thema am wichtigsten?" } },
            { line: { say: "Danke. Was würden Sie einem Freund zu diesem Thema raten?" } },
            { line: { say: "Danke schön. Warum ist Ihre Meinung trotzdem richtig?" } },
          ],
        },
        rubric: { contentPoints: ["antworten", "raten", "begründen"], studentPoints: ["auf jede Frage antworten"] },
      },
    ],
    answerSource: "No key: rated by the rubric.",
  });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.file;
}

const s = (turn: number, kind: DialogSample["kind"], answer: string, extra: Partial<DialogSample> = {}): DialogSample => ({ turn, kind, answer, ...extra });

/** A complete sample list for the example: every turn but the last answered cooperatively and contrarily, both alternatives reached. */
const EXAMPLE_SAMPLES: DialogSample[] = [
  s(1, "COOPERATIVE", "Ich möchte gern an den See fahren, da kann man baden."),
  s(1, "CONTRARY", "Ich weiß nicht. Entscheide du, bitte."),
  s(2, "COOPERATIVE", "Dann treffen wir uns am Samstag um drei Uhr am Bahnhof."),
  s(2, "CONTRARY", "Samstag geht bei mir gar nicht, lieber am Sonntag."),
  s(3, "COOPERATIVE", "Wir fahren mit dem Bus, das ist billig."),
  s(3, "CONTRARY", "Ich kann mit meinem Auto fahren, das ist einfacher."),
  s(4, "COOPERATIVE", "Ich bringe Brötchen und Wasser mit."),
  s(4, "CONTRARY", "Ich möchte nichts mitnehmen, wir können dort im Café essen."),
];

const judged = (samples: DialogSample[], fits = true): DialogReviewInput => ({
  solver: "reviewer-x",
  overall: { fits: true, note: "doable at A2" },
  samples: samples.map((x) => ({ ...x, fits })),
});

describe("blindDialogFile", () => {
  it("shows the card and the default lines only: no alternative line, no rule phrase, no grader points", () => {
    const file = example();
    const blind = blindDialogFile(file);
    expect(blind).toMatchObject({ key: file.key, level: "A2", part: "S3", partner: "Jonas", preparationSeconds: 60, followUpOf: null });
    expect(blind.card).toBe(file.items[0].prompt);
    expect(blind.turns.map((t) => t.turn)).toEqual([1, 2, 3, 4, 5]);
    expect(blind.turns.map((t) => t.branches)).toEqual([false, true, false, true, false]);
    expect(blind.turns.map((t) => t.say)).toEqual(scriptOf(file).turns.map((t) => t.line.say));
    expect(blind.studentPoints).toEqual(["ein Ziel vorschlagen", "einen Termin finden", "über die Fahrt sprechen", "auf Jonas reagieren"]);
    const text = JSON.stringify(blind);
    for (const t of scriptOf(file).turns) {
      if (!t.alt) continue;
      expect(text).not.toContain(t.alt.line.say);
      for (const p of [...t.alt.when.any, ...(t.alt.when.none ?? [])]) expect(text).not.toContain(`"${p}"`);
    }
    expect(text).not.toContain("Schritt 1");
    expect(text).not.toContain("informell");
  });

  it("refuses a set that is no dialogue", () => {
    const file = example();
    expect(() => blindDialogFile({ ...file, format: "AUDIO", items: [] })).toThrow(/dialogue/);
  });
});

describe("routeSamples", () => {
  it("routes each answer through the next turn's rule (turns counted from 1) and the last turn to the end", () => {
    const file = example();
    const key = scriptOf(file);
    const routed = routeSamples(file, [
      s(1, "COOPERATIVE", "An den See!"),
      s(1, "CONTRARY", "Keine Ahnung, entscheide du."),
      s(3, "CONTRARY", "Ich fahre mit meinem Auto."),
      s(3, "CONTRARY", "Ich habe kein Auto, wir fahren mit dem Zug."),
      s(5, "COOPERATIVE", "Dann gehen wir ins Museum."),
    ]);
    expect(routed.map((r) => [r.next, r.line])).toEqual([
      [2, "DEFAULT"],
      [2, "ALT"],
      [4, "ALT"],
      [4, "DEFAULT"],
      [null, "DEFAULT"],
    ]);
    expect(routed[0].say).toBe(key.turns[1].line.say);
    expect(routed[1].say).toBe(key.turns[1].alt!.line.say);
    expect(routed[2].say).toBe(key.turns[3].alt!.line.say);
    expect(routed[4].say).toBeNull();
    expect(routed[1]).toMatchObject({ turn: 1, kind: "CONTRARY", answer: "Keine Ahnung, entscheide du." });
  });

  it("throws on a turn the dialogue does not have", () => {
    expect(() => routeSamples(example(), [s(0, "COOPERATIVE", "x")])).toThrow(RangeError);
    expect(() => routeSamples(example(), [s(6, "COOPERATIVE", "x")])).toThrow(RangeError);
  });
});

describe("dialogSampleGaps", () => {
  it("has none for a complete sample list", () => {
    expect(dialogSampleGaps(example(), EXAMPLE_SAMPLES)).toEqual([]);
  });

  it("needs a cooperative and a contrary answer to every turn but the last", () => {
    const gaps = dialogSampleGaps(
      example(),
      EXAMPLE_SAMPLES.filter((x) => !(x.turn === 2 && x.kind === "CONTRARY")),
    );
    expect(gaps).toEqual(["turn 2: no contrary answer"]);
    expect(dialogSampleGaps(example(), [])).toContain("turn 1: no cooperative answer");
  });

  it("needs every alternative and every default line reached by some answer", () => {
    const noAlt = EXAMPLE_SAMPLES.map((x) => (x.turn === 3 && x.kind === "CONTRARY" ? { ...x, answer: "Mit dem Fahrrad, das kostet nichts." } : x));
    expect(dialogSampleGaps(example(), noAlt)).toEqual(["turn 4: no answer to turn 3 leads to the alternative line (add one that should, or widen the rule)"]);
    const allAlt = EXAMPLE_SAMPLES.map((x) => (x.turn === 1 ? { ...x, answer: "Egal, entscheide du." } : x));
    expect(dialogSampleGaps(example(), allAlt)).toEqual(["turn 2: no answer to turn 1 leads to the default line"]);
  });

  it("refuses an empty answer and a turn out of range", () => {
    expect(dialogSampleGaps(example(), [...EXAMPLE_SAMPLES, s(1, "CONTRARY", "  ")])).toEqual(["sample 9: the answer is empty"]);
    expect(dialogSampleGaps(example(), [...EXAMPLE_SAMPLES, s(7, "CONTRARY", "x")])).toEqual(["sample 9: turn 7 is not a turn of this dialogue (1 to 5)"]);
  });

  it("asks a follow-up dialogue for three presentation topics per turn", () => {
    const file = followUp();
    const topics = ["Handy für Kinder", "Leben auf dem Land", "Online einkaufen"];
    const full = [1, 2].flatMap((turn) => topics.map((topic, i) => s(turn, i === 2 ? "CONTRARY" : "COOPERATIVE", `Antwort zu ${topic}`, { topic })));
    expect(dialogSampleGaps(file, full)).toEqual([]);
    const two = full.filter((x) => !(x.turn === 2 && x.topic === "Online einkaufen"));
    expect(dialogSampleGaps(file, two)).toEqual(["turn 2: no contrary answer", "turn 2: answers about 2 presentation topics, a follow-up needs 3"]);
  });
});

describe("recordDialogReview", () => {
  it("records the routed samples with the set's content hash and returns the blind block", () => {
    const file = example();
    const r = recordDialogReview(file, judged(EXAMPLE_SAMPLES));
    if (!r.ok) throw new Error(r.problems.join("; "));
    expect(r.review).toMatchObject({ schema: 1, set: file.key, contentHash: setContentHash(file), solver: "reviewer-x", overall: { fits: true } });
    expect(r.review.samples).toHaveLength(8);
    expect(r.review.samples[1]).toMatchObject({ turn: 1, kind: "CONTRARY", next: 2, line: "ALT", fits: true });
    expect(r.blind).toEqual({ agreed: true, solver: "reviewer-x", notes: expect.stringMatching(/^Dialogue review: 8 answers routed \(4 cooperative, 4 contrary\), every next line fits\. doable at A2$/) });
  });

  it("refuses a sample judged unfit or not judged, an unfit card and gaps", () => {
    const file = example();
    const input = judged(EXAMPLE_SAMPLES);
    input.samples[3] = { ...input.samples[3], fits: false, note: "Jonas ignores Sunday" };
    delete input.samples[5].fits;
    input.overall = { fits: false, note: "too hard" };
    input.samples.pop();
    const r = recordDialogReview(file, input);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems).toEqual([
      "turn 4: no contrary answer",
      "the reviewer found the card or the lines unfit: too hard",
      "sample 4 (turn 2, contrary): the next line does not fit: Jonas ignores Sunday",
      "sample 6 (turn 3, contrary): not judged (fits true or false)",
    ]);
  });

  it("needs a solver", () => {
    const r = recordDialogReview(example(), { ...judged(EXAMPLE_SAMPLES), solver: " " });
    expect(!r.ok && r.problems).toEqual(["no solver: name the reviewer"]);
  });
});

describe("dialogReviewProblems (the import's gate)", () => {
  const recorded = () => {
    const file = example();
    const r = recordDialogReview(file, judged(EXAMPLE_SAMPLES));
    if (!r.ok) throw new Error(r.problems.join("; "));
    return { file: { ...file, blind: r.blind }, review: JSON.parse(JSON.stringify(r.review)) as unknown };
  };

  it("accepts a recorded review of exactly this content with the same solver as blind", () => {
    const { file, review } = recorded();
    expect(dialogReviewProblems(file, review)).toEqual([]);
  });

  it("refuses a missing, unreadable or malformed review", () => {
    const { file } = recorded();
    expect(dialogReviewProblems(file, null)).toEqual([
      "DIALOG_REVIEW: no review file next to the set: run the blind review and pnpm teil:dialog-check <set> --samples <file> --record",
    ]);
    expect(dialogReviewProblems(file, new Error("Unexpected token"))).toEqual(["DIALOG_REVIEW: the review file cannot be read: Unexpected token"]);
    expect(dialogReviewProblems(file, { schema: 1 })[0]).toMatch(/^DIALOG_REVIEW: the review file is malformed: /);
  });

  it("refuses a review of another set, of an older version, with another solver, or one whose routing moved", () => {
    const { file, review } = recorded();
    const r = review as { set: string; solver: string; samples: Array<{ say: string | null }> };
    expect(dialogReviewProblems(file, { ...r, set: "ai/other" })).toEqual([`DIALOG_REVIEW: the review is of ai/other, not of ${file.key}`]);
    const changed = structuredClone(file);
    (changed.items[0].key as DialogKey).turns[2].line.say = "Gut. Wie fahren wir hin? Ich habe kein Auto.";
    expect(dialogReviewProblems(changed, review)).toEqual(["DIALOG_REVIEW: the set changed after its review: review it again"]);
    expect(dialogReviewProblems({ ...file, blind: { agreed: true, solver: "someone else" } }, review)).toEqual([
      'DIALOG_REVIEW: blind.solver "someone else" is not the review\'s solver "reviewer-x"',
    ]);
    const moved = structuredClone(r);
    moved.samples[1].say = "another line";
    expect(dialogReviewProblems(file, moved)).toEqual(["DIALOG_REVIEW: sample 2 now leads to another line than the one judged: review it again"]);
  });

  it("refuses a review that is not agreed, and an official dialogue without blind.agreed even when the import allows unverified sets", () => {
    const { file, review } = recorded();
    const unfit = structuredClone(review) as { samples: Array<{ fits: boolean }> };
    unfit.samples[0].fits = false;
    expect(dialogReviewProblems(file, unfit)).toEqual(["DIALOG_REVIEW: sample 1 (turn 1, cooperative): the next line does not fit"]);
    // An AI set without blind is refused by the import plan's own AI gate; an official dialogue by this one.
    expect(dialogReviewProblems({ ...file, blind: undefined }, review)).toEqual([]);
    const official: TeilSetFile = { ...example(), source: "OFFICIAL", provider: "invented", card: { set: "official/invented/sprechen-3" }, blind: undefined };
    const r = recordDialogReview(official, judged(EXAMPLE_SAMPLES));
    if (!r.ok) throw new Error(r.problems.join("; "));
    expect(dialogReviewProblems({ ...official, blind: r.blind }, r.review)).toEqual([]);
    expect(dialogReviewProblems(official, r.review)).toEqual(["DIALOG_REVIEW: no agreed blind review: a DIALOG set always needs blind.agreed true (written by teil:dialog-check --record)"]);
    expect(dialogReviewProblems({ ...official, blind: { ...r.blind, agreed: false } }, r.review)).toHaveLength(1);
  });
});

describe("parseDialogReviewInput", () => {
  it("accepts answers before they are judged and refuses an unknown kind", () => {
    expect(parseDialogReviewInput({ samples: [{ turn: 1, kind: "COOPERATIVE", answer: "Ja." }] }).ok).toBe(true);
    const bad = parseDialogReviewInput({ samples: [{ turn: 1, kind: "MAYBE", answer: "Ja." }] });
    expect(!bad.ok && bad.errors[0]).toMatch(/^samples\.0\.kind: /);
  });
});

describe("dialogReviewPath", () => {
  it("puts the review next to the set file", () => {
    expect(dialogReviewPath("/a/b/s4-dialog-x.set.json")).toBe("/a/b/s4-dialog-x.dialog-review.json");
    expect(() => dialogReviewPath("/a/b/x.json")).toThrow(/set\.json/);
  });
});

describe("partner audio of a script", () => {
  it("lists every default and alternative line without audio, turns counted from 0", () => {
    const key = scriptOf(example());
    expect(missingDialogLines(key).map((m) => [m.turn, m.which])).toEqual([
      [0, "DEFAULT"],
      [1, "DEFAULT"],
      [1, "ALT"],
      [2, "DEFAULT"],
      [3, "DEFAULT"],
      [3, "ALT"],
      [4, "DEFAULT"],
    ]);
    expect(missingDialogLines(key)[2].say).toBe(key.turns[1].alt!.line.say);
    expect(missingDialogLines({ kind: "NONE" })).toEqual([]);
    expect(missingDialogLines(null)).toEqual([]);
  });

  it("writes one line's audio, leaves every other field alone and is a no-op once the line has audio", () => {
    const key = scriptOf(example());
    const before = structuredClone(key);
    const next = withDialogLineAudio(key, 1, "ALT", { key: "bank/audio/x.mp3", durationMs: 4200 });
    expect(next).not.toBeNull();
    expect(key).toEqual(before);
    const expected = structuredClone(before);
    expected.turns[1].alt!.line = { ...expected.turns[1].alt!.line, audioKey: "bank/audio/x.mp3", audioMs: 4200 };
    expect(next).toEqual(expected);
    expect(withDialogLineAudio(next, 1, "ALT", { key: "bank/audio/y.mp3", durationMs: 1 })).toBeNull();
    expect(missingDialogLines(next!)).toHaveLength(6);
    const noLength = withDialogLineAudio(key, 0, "DEFAULT", { key: "bank/audio/z.mp3", durationMs: null });
    expect((noLength as DialogKey).turns[0].line).toEqual({ say: key.turns[0].line.say, audioKey: "bank/audio/z.mp3" });
  });

  it("is a no-op for a turn or an alternative the script lacks and for a key that is no script", () => {
    const key = scriptOf(example());
    expect(withDialogLineAudio(key, 9, "DEFAULT", { key: "k", durationMs: 1 })).toBeNull();
    expect(withDialogLineAudio(key, 0, "ALT", { key: "k", durationMs: 1 })).toBeNull();
    expect(withDialogLineAudio({ kind: "NONE" }, 0, "DEFAULT", { key: "k", durationMs: 1 })).toBeNull();
  });
});
