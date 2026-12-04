import { describe, expect, it } from "vitest";
import { candidateSafe, INTERNAL_FIELDS } from "@/lib/candidate-safe";
import { mulberry32 } from "./adaptive";
import { makePresentation, toCandidateItem } from "./safe";
import { DIALOG_SET_EXAMPLE, SPEAKING_STEPS_SET_EXAMPLE } from "./teil/set-file.examples";
import type { DialogKey, ItemAnswer, ItemContent, ItemKey, ItemSnapshot } from "./types";

/* The candidate's view of a dialogue (plan 2026-12-04 step 6, P3.1). Invented content only (the docs' example set). */

const example = DIALOG_SET_EXAMPLE.items[0];

/** The example's script as `pnpm bank:tts` leaves it: every line voiced. */
const voicedKey = (): DialogKey => {
  const key = structuredClone(example.key) as DialogKey;
  key.turns.forEach((t, k) => {
    t.line.audioKey = `bank/audio/dialog-line-${k}.mp3`;
    t.line.audioMs = 4200;
    if (t.alt) {
      t.alt.line.audioKey = `bank/audio/dialog-alt-${k}.mp3`;
      t.alt.line.audioMs = 5100;
    }
  });
  return key;
};

function snapshot(key: ItemKey = voicedKey(), content: ItemContent = example.content as ItemContent): ItemSnapshot {
  return {
    id: "item-secret-id",
    section: "SPEAKING",
    level: "A2",
    difficulty: 0,
    type: "SPEAKING_PROMPT",
    skillTag: example.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: example.prompt,
    content,
    key,
    rubric: example.rubric,
    points: 1,
    stimulus: null,
    teil: { setId: "set-secret-id", setKey: DIALOG_SET_EXAMPLE.key, source: "AI", title: DIALOG_SET_EXAMPLE.title, instruction: DIALOG_SET_EXAMPLE.instruction, order: 3, part: "S3", format: "DIALOG" },
  };
}

const served = (answer: ItemAnswer | null) => {
  const snap = snapshot();
  return toCandidateItem(snap, makePresentation(snap, mulberry32(4)), answer, 4, { maxPlays: 2, takesUsed: 0 });
};

/** Every string of the script the candidate must never get: the lines and the rule phrases. */
const scriptStrings = (key: DialogKey) =>
  key.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say, ...t.alt.when.any, ...(t.alt.when.none ?? [])] : [])]);

/** Every key and string value in a body. */
function walk(value: unknown, keys: string[] = [], strings: string[] = []): { keys: string[]; strings: string[] } {
  if (typeof value === "string") strings.push(value);
  else if (Array.isArray(value)) value.forEach((v) => walk(v, keys, strings));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      keys.push(k);
      walk(v, keys, strings);
    }
  return { keys, strings };
}

/** A server-written dialogue answer: decisions, recordings, a typed turn and an empty one. */
const storedAnswer = (): ItemAnswer => ({
  turns: [
    { partner: { line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "2026-12-04T10:00:00.000Z", serves: 1 }, mediaAssetId: "asset-secret-0" },
    { partner: { line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1830, at: "2026-12-04T10:00:40.000Z", serves: 2, shownAsText: true }, text: "Ich weiß nicht, entscheide du." },
    { partner: { line: "DEFAULT", reason: "TIMEOUT", from: null, ms: 4000, at: "2026-12-04T10:01:20.000Z", serves: 1 } },
  ],
});

describe("a dialogue as the candidate's browser gets it", () => {
  it("carries the partner's name, the turns' answer times and the open turn", () => {
    const item = served(null);
    expect(item.content).toEqual({
      kind: "SPEAKING",
      thinkSeconds: 60,
      answerSeconds: 150,
      maxTakes: 1,
      studentPoints: example.rubric.studentPoints,
      dialog: { partner: "Jonas", turns: Array.from({ length: 5 }, () => ({ answerSeconds: 30 })), next: 0 },
    });
  });

  it("names the first turn that is not closed as `next`, and null once every turn is", () => {
    const next = (answer: ItemAnswer | null) => (served(answer).content as { dialog?: { next: number | null } }).dialog?.next;
    expect(next(null)).toBe(0);
    expect(next({})).toBe(0);
    // Turn 0 recorded, turn 1 typed, turn 2 served but open.
    expect(next(storedAnswer())).toBe(2);
    expect(next({ turns: [{ closedEmpty: true }, { mediaAssetId: "a" }, { text: "Ja" }, { mediaAssetId: "b" }, { closedEmpty: true }] })).toBeNull();
  });

  it("holds no line, no rule phrase, no audio key, no decision and no recording id, before and after the safety walk", () => {
    const key = voicedKey();
    const item = served(storedAnswer());
    for (const body of [item, candidateSafe(item)]) {
      const { keys, strings } = walk(body);
      const text = JSON.stringify(body);
      for (const s of scriptStrings(key)) expect(text, s).not.toContain(s);
      for (const t of key.turns) {
        expect(text).not.toContain(t.line.audioKey!);
        if (t.alt) expect(text).not.toContain(t.alt.line.audioKey!);
      }
      for (const field of ["audioKey", "audioMs", "say", "when", "alt", "voice", "partner.line", "reason", "serves", "shownAsText", "mediaAssetId", "closedEmpty"])
        expect(keys, field).not.toContain(field);
      expect(keys.filter((k) => (INTERNAL_FIELDS as readonly string[]).includes(k))).toEqual([]);
      // The turns of the stored answer never come back to the browser, the typed turn included.
      expect(strings).not.toContain("Ich weiß nicht, entscheide du.");
      expect(text).not.toContain("asset-secret-0");
      expect(text).not.toContain("TRANSCRIPT");
      expect(text).not.toContain("TIMEOUT");
    }
    // The partner's name is what the candidate may know; it is the only partner field.
    expect(item.content.kind === "SPEAKING" && item.content.dialog && Object.keys(item.content.dialog).sort()).toEqual(["next", "partner", "turns"]);
    expect(item.answer).toEqual({});
  });

  it("copies the turns field by field, so a stray field on the stored content never rides along", () => {
    const content = structuredClone(example.content) as ItemContent & { dialog: { partner: string; turns: Array<Record<string, unknown>> } };
    content.dialog.turns[1].say = "Ein Satz, der nie im Browser landen darf.";
    (content.dialog as Record<string, unknown>).voice = "C";
    const snap = snapshot(voicedKey(), content);
    const item = toCandidateItem(snap, makePresentation(snap, mulberry32(4)), null, 4, { maxPlays: 2 });
    expect(JSON.stringify(item)).not.toContain("Ein Satz, der nie");
    expect(JSON.stringify(item)).not.toContain('"voice"');
  });
});

describe("a monologue is unchanged", () => {
  it("has no dialog field and keeps its sub-questions", () => {
    const steps = SPEAKING_STEPS_SET_EXAMPLE.items[0];
    const snap: ItemSnapshot = { ...snapshot(steps.key as ItemKey, steps.content as ItemContent), prompt: steps.prompt, teil: undefined };
    const item = toCandidateItem(snap, makePresentation(snap, mulberry32(4)), { mediaAssetId: "m" }, 2, { maxPlays: 2 });
    expect(item.content.kind).toBe("SPEAKING");
    expect("dialog" in item.content).toBe(false);
    expect(item.content.kind === "SPEAKING" && item.content.steps?.length).toBe(steps.content.steps.length);
  });
});
