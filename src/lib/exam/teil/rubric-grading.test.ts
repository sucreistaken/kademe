import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { gradeTeilAnswer, RULE_MODEL } from "../grade-answer";
import type { SpeakingMetrics } from "../grading";
import { TEIL_RUBRIC_CRITERIA, type TeilProductiveScoring } from "./rubric";
import {
  buildTeilRubricMessages,
  finishTeilProposal,
  parseTeilRubricAnswer,
  teilEmptyProposal,
  teilLengthLineDe,
  teilRubricSchema,
  TEIL_BAND_DESCRIPTORS_DE,
  TEIL_NOT_ASSESSABLE_DE,
  TEIL_NOT_ASSESSABLE_TYPED_DE,
  type TeilRubricJob,
  type TeilSpeakingJob,
  type TeilWritingJob,
} from "./rubric-grading";
import { teilPart } from "./template";

/* Invented tasks and answers only. */

const METRICS: SpeakingMetrics = { wordCount: 42, wordsPerMinute: 84, longPauses: 2, meanPauseMs: 410, speakingRatio: 0.71 };
const LEITPUNKTE = ["Dank für die Einladung", "Zusage UND Uhrzeit", "Frage nach dem Geschenk"];

const TEXT =
  "Liebe Sara, vielen Dank für deine Einladung zum Grillfest! Ich komme sehr gern, aber erst um sieben Uhr, weil ich bis sechs arbeiten muss. " +
  "Soll ich etwas mitbringen, vielleicht einen Salat oder Getränke? Viele Grüße, Jonas";

const writing = (over: Partial<TeilWritingJob> = {}): TeilWritingJob => ({
  section: "WRITING",
  scoring: "W_TEXT",
  level: "A2",
  part: "W2",
  criteria: teilPart("A2", "W2")!.criteria!,
  task: "Ihre Freundin Sara lädt Sie zu einem Grillfest ein. Antworten Sie ihr.",
  contentPoints: LEITPUNKTE,
  register: "informell (du)",
  minWords: 50,
  maxWords: 80,
  text: TEXT,
  ...over,
});

const speaking = (scoring: TeilProductiveScoring = "S_MONOLOGUE", over: Partial<TeilSpeakingJob> = {}): TeilSpeakingJob => ({
  section: "SPEAKING",
  scoring,
  level: "B1",
  part: "S2",
  criteria: teilPart("B1", "S2")!.criteria!,
  task: "Erzählen Sie von Ihrem letzten Urlaub.",
  contentPoints: [],
  answerSeconds: 90,
  transcript: "Letzten Sommer bin ich mit meiner Schwester an die Ostsee gefahren und wir haben jeden Tag gebadet.",
  metrics: METRICS,
  typed: false,
  ...over,
});

const answer = (scoring: TeilProductiveScoring, bands: Record<string, number>, over: Record<string, unknown> = {}) =>
  JSON.stringify({
    contentPoints: [],
    criteria: TEIL_RUBRIC_CRITERIA[scoring].map((id) => ({ id, band: bands[id] ?? 3, rationale: `Begründung ${id}.` })),
    advice: "Perfekt mit sein üben.",
    ...over,
  });

const WRITING_ANSWER = answer("W_TEXT", {}, {
  contentPoints: [
    { point: "Dank", done: "YES", evidence: "vielen Dank für deine Einladung" },
    { point: "Zusage", done: "PARTLY", evidence: "Ich komme sehr gern" },
    { point: "Geschenk", done: "NO", evidence: "Ich bringe einen Kuchen mit" },
  ],
});

const system = (job: TeilRubricJob) => buildTeilRubricMessages(job)[0].content;
const user = (job: TeilRubricJob) => buildTeilRubricMessages(job)[1].content;

describe("the prompt", () => {
  const KINDS: Array<[TeilProductiveScoring, TeilRubricJob]> = [
    ["W_TEXT", writing()],
    ["W_SOURCE_SUMMARY", writing({ scoring: "W_SOURCE_SUMMARY", level: "C1", part: "W3", criteria: teilPart("C1", "W3")!.criteria!, source: "Ein erfundener Quelltext über Stadtgärten." })],
    ["S_MONOLOGUE", speaking()],
    ["S_DIALOGUE", speaking("S_DIALOGUE", { part: "S3", criteria: teilPart("B1", "S3")!.criteria! })],
    ["S_SOURCE_SUMMARY", speaking("S_SOURCE_SUMMARY", { level: "C1", part: "S2", criteria: teilPart("C1", "S2")!.criteria!, source: "Ein erfundener Vortrag über Lärm." })],
  ];

  it.each(KINDS)("names every %s criterion with its maximum and the five band descriptors, in German, without a long dash", (scoring, job) => {
    const text = system(job);
    for (const id of TEIL_RUBRIC_CRITERIA[scoring]) expect(text).toContain(`- ${id}:`);
    for (const descriptor of TEIL_BAND_DESCRIPTORS_DE) expect(text).toContain(descriptor);
    expect(text).toContain("Prüfer für Deutsch als Fremdsprache");
    const both = buildTeilRubricMessages(job).map((m) => m.content).join("\n");
    expect(both).not.toContain("\u2014");
  });

  it("names the part, the level, the maxima in German notation, the Leitpunkte and the answer", () => {
    const text = system(writing());
    expect(text).toContain("Schreiben 2");
    expect(text).toContain("Niveau A2");
    // A2 W2: task_content 9 of 30.
    expect(text).toContain("task_content: Aufgabenerfüllung und Inhalt, 9 Punkte.");
    expect(text).toContain("zusammen höchstens 30 Punkte");
    const u = user(writing());
    expect(u).toContain('genau 3 Einträge in "contentPoints"');
    expect(u).toContain("2. Zusage UND Uhrzeit");
    expect(u).toContain("Erwartetes Register: informell (du)");
    expect(u).toContain(TEXT);
    expect(system(speaking())).toContain("coherence_fluency: Kohärenz und Flüssigkeit, 5 Punkte.");
    expect(system(speaking("S_MONOLOGUE", { level: "A1", part: "S1", criteria: teilPart("A1", "S1")!.criteria! }))).toContain("coherence_fluency: Kohärenz und Flüssigkeit, 2,5 Punkte.");
  });

  it("states the length as the task does: a range, a minimum, circa N, or no length line", () => {
    expect(user(writing())).toContain("Verlangter Umfang: 50 bis 80 Wörter.");
    const min = user(writing({ minWords: 150, maxWords: undefined }));
    expect(min).toContain("Verlangter Umfang: mindestens 150 Wörter");
    expect(min).not.toMatch(/\d+ bis \d+ Wörter/);
    expect(user(writing({ minWords: undefined, maxWords: undefined, aboutWords: 80 }))).toContain("Verlangter Umfang: circa 80 Wörter");
    const none = user(writing({ minWords: undefined, maxWords: undefined }));
    expect(none).not.toContain("Verlangter Umfang");
    // The system counts the words either way.
    expect(none).toMatch(/Wortzahl \(vom System gezählt[^)]*\): \d+ Wörter/);
    expect(teilLengthLineDe({ kind: "NONE" })).toBeNull();
  });

  it("gives a summary its source, a speaking task its sub-questions and timing, and a typed answer no timing", () => {
    const summary = writing({ scoring: "W_SOURCE_SUMMARY", level: "C1", part: "W3", criteria: teilPart("C1", "W3")!.criteria!, source: "Ein erfundener Quelltext über Stadtgärten." });
    expect(user(summary)).toContain("Quelle (Grundlage der Wiedergabe");
    expect(user(summary)).toContain("Ein erfundener Quelltext über Stadtgärten.");
    expect(system(summary)).toContain("Was nicht in der Quelle steht, ist erfunden");

    const steps = speaking("S_MONOLOGUE", { steps: ["Wohin sind Sie gefahren?", "Was hat Ihnen gefallen?"] });
    expect(user(steps)).toContain("Teilfragen, nacheinander zu beantworten:\n1. Wohin sind Sie gefahren?\n2. Was hat Ihnen gefallen?");
    expect(user(steps)).toContain("Antwortzeit: bis zu 90 Sekunden.");
    expect(user(steps)).toContain("Wörter pro Minute: 84");
    expect(system(steps)).toContain("intelligibility lässt sich aus einem Text nicht beurteilen");

    const typed = speaking("S_MONOLOGUE", { typed: true });
    expect(user(typed)).not.toContain("Wörter pro Minute");
    expect(user(typed)).toContain("Getippte Antwort:");
    expect(system(typed)).toContain("die Aufnahme ist aber fehlgeschlagen");
  });

  it("shows the set's instruction only when it says more than the task", () => {
    expect(user(writing({ instruction: "Lesen Sie die Einladung und antworten Sie." }))).toContain("Anweisung zu diesem Teil:");
    expect(user(writing({ instruction: "Ihre Freundin Sara lädt Sie zu einem Grillfest ein. Antworten Sie ihr." }))).not.toContain("Anweisung zu diesem Teil:");
  });
});

describe("the schema", () => {
  it("builds for every scoring kind, the dialogue too, with the criteria as an enum", () => {
    for (const scoring of Object.keys(TEIL_RUBRIC_CRITERIA) as TeilProductiveScoring[]) {
      const schema = teilRubricSchema(scoring) as { required: string[]; properties: { criteria: { items: { properties: { id: { enum: string[] } } } } } };
      expect(schema.required).toEqual(["contentPoints", "criteria", "advice"]);
      expect(schema.properties.criteria.items.properties.id.enum).toEqual([...TEIL_RUBRIC_CRITERIA[scoring]]);
    }
    expect(JSON.stringify(teilRubricSchema("S_DIALOGUE"))).toContain("interaction");
  });
});

describe("parsing", () => {
  it("takes one whole band per criterion, the task's own Leitpunkt wording and the advice", () => {
    const parsed = parseTeilRubricAnswer(WRITING_ANSWER, writing());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.proposal).toMatchObject({ kind: "TEIL_RUBRIC", scoring: "W_TEXT", advice: "Perfekt mit sein üben." });
    expect(parsed.proposal.criteria.map((c) => [c.id, c.band])).toEqual(TEIL_RUBRIC_CRITERIA.W_TEXT.map((id) => [id, 3]));
    expect(parsed.proposal.contentPoints?.map((r) => [r.point, r.done])).toEqual([
      [LEITPUNKTE[0], "YES"],
      [LEITPUNKTE[1], "PARTLY"],
      [LEITPUNKTE[2], "NO"],
    ]);
  });

  it("refuses a band outside 0 to 4, an unknown, a missing and a repeated criterion", () => {
    const bad = (json: string) => {
      const parsed = parseTeilRubricAnswer(json, speaking());
      expect(parsed.ok).toBe(false);
      return parsed.ok ? "" : parsed.error;
    };
    expect(bad(answer("S_MONOLOGUE", { lexis: 5 }))).toContain("lexis: band 5");
    expect(bad(answer("S_MONOLOGUE", { grammar: -1 }))).toContain("grammar: band -1");
    const withUnknown = JSON.parse(answer("S_MONOLOGUE", {}));
    withUnknown.criteria.push({ id: "pronunciation", band: 2, rationale: "x" });
    expect(bad(JSON.stringify(withUnknown))).toContain("unbekannte Kriterien: pronunciation");
    const withoutLexis = JSON.parse(answer("S_MONOLOGUE", {}));
    withoutLexis.criteria = withoutLexis.criteria.filter((c: { id: string }) => c.id !== "lexis");
    expect(bad(JSON.stringify(withoutLexis))).toContain("fehlende Kriterien: lexis");
    const twice = JSON.parse(answer("S_MONOLOGUE", {}));
    twice.criteria.push({ id: "grammar", band: 1, rationale: "x" });
    expect(bad(JSON.stringify(twice))).toContain("mehrfach genannte Kriterien: grammar");
    expect(bad("kein JSON")).toContain("JSON");
  });

  it("refuses content point rows that do not match the task's Leitpunkte", () => {
    const parsed = parseTeilRubricAnswer(answer("W_TEXT", {}, { contentPoints: [{ point: "x", done: "YES", evidence: "" }] }), writing());
    expect(parsed).toEqual({ ok: false, error: expect.stringContaining("contentPoints: 3 Einträge verlangt") });
  });

  it("nulls a teacher-only criterion whatever the model said, and takes the lower band of a fraction", () => {
    const parsed = parseTeilRubricAnswer(answer("S_MONOLOGUE", { intelligibility: 4, lexis: 2.7 }), speaking());
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.proposal.criteria.find((c) => c.id === "intelligibility")).toEqual({ id: "intelligibility", band: null, rationale: TEIL_NOT_ASSESSABLE_DE });
    expect(parsed.proposal.criteria.find((c) => c.id === "lexis")?.band).toBe(2);

    const dialogue = parseTeilRubricAnswer(answer("S_DIALOGUE", { intelligibility_fluency: 3 }), speaking("S_DIALOGUE", { typed: true }));
    if (!dialogue.ok) throw new Error(dialogue.error);
    expect(dialogue.proposal.criteria.find((c) => c.id === "intelligibility_fluency")).toEqual({ id: "intelligibility_fluency", band: null, rationale: TEIL_NOT_ASSESSABLE_TYPED_DE });
  });

  it("drops a quote that is not in the answer and counts the words without what was copied from the task", () => {
    const parsed = parseTeilRubricAnswer(WRITING_ANSWER, writing());
    if (!parsed.ok) throw new Error(parsed.error);
    const copied = `${writing().task} ${TEXT}`;
    const finished = finishTeilProposal(parsed.proposal, writing({ text: copied }));
    expect(finished.contentPoints?.map((r) => r.evidence)).toEqual(["vielen Dank für deine Einladung", "Ich komme sehr gern", ""]);
    // The task's 12 words copied in front do not count.
    expect(finished.wordCount).toBe(finishTeilProposal(parsed.proposal, writing()).wordCount);
    expect(finished.wordCount).toBeGreaterThan(30);
    expect(finishTeilProposal(parsed.proposal, speaking()).wordCount).toBeUndefined();
  });
});

describe("gradeTeilAnswer", () => {
  const reply = (text: string) => ({ text, model: "gemini-test", runId: "run-1" });

  it("proposes band 0 everywhere by rule for an empty answer, with no model call", async () => {
    const call = vi.fn();
    const graded = await gradeTeilAnswer(speaking("S_MONOLOGUE", { transcript: "  ", contentPoints: ["Ort", "Wetter"] }), call);
    expect(call).not.toHaveBeenCalled();
    expect(graded).toMatchObject({ status: "PROPOSED", source: "RULE", model: RULE_MODEL, runId: null, calls: 0 });
    if (graded.status !== "PROPOSED") return;
    expect(graded.proposal.byRule).toBe("EMPTY");
    expect(graded.proposal.criteria.map((c) => c.band)).toEqual([0, 0, 0, 0, 0]);
    expect(graded.proposal.contentPoints).toEqual([
      { point: "Ort", done: "NO", evidence: "" },
      { point: "Wetter", done: "NO", evidence: "" },
    ]);
    expect(teilEmptyProposal("W_TEXT").contentPoints).toBeUndefined();
  });

  it("takes the model's bands through the checks", async () => {
    const call = vi.fn().mockResolvedValue(reply(WRITING_ANSWER));
    const graded = await gradeTeilAnswer(writing(), call);
    expect(graded).toMatchObject({ status: "PROPOSED", source: "MODEL", model: "gemini-test", runId: "run-1", calls: 1 });
    if (graded.status !== "PROPOSED") return;
    expect(graded.proposal.wordCount).toBeGreaterThan(30);
    expect(graded.proposal.contentPoints?.[2].evidence).toBe("");
  });

  it("asks once more after an unusable answer, then gives up as UNPARSEABLE", async () => {
    const fixed = vi.fn().mockResolvedValueOnce(reply(answer("S_MONOLOGUE", { lexis: 5 }))).mockResolvedValueOnce(reply(answer("S_MONOLOGUE", {})));
    const repaired = await gradeTeilAnswer(speaking(), fixed);
    expect(repaired).toMatchObject({ status: "PROPOSED", calls: 2 });
    const repairMessages = fixed.mock.calls[1][0] as Array<{ role: string; content: string }>;
    expect(repairMessages.at(-1)?.content).toContain("lexis: band 5");

    const broken = vi.fn().mockResolvedValue(reply("kein JSON"));
    const failed = await gradeTeilAnswer(speaking(), broken);
    expect(failed).toMatchObject({ status: "UNPARSEABLE", model: "gemini-test", runId: "run-1", calls: 2 });
  });

  it("lets a provider failure through", async () => {
    await expect(gradeTeilAnswer(speaking(), vi.fn().mockRejectedValue(new Error("AI_UNAVAILABLE")))).rejects.toThrow("AI_UNAVAILABLE");
  });
});

describe("a dialogue with its exchange (plan 2026-12-04 step 6, P2.3)", () => {
  const LINES = [
    "Hallo! Ich habe am Wochenende Zeit. Wohin möchtest du fahren?",
    "Okay, dann mache ich einen Vorschlag. Wir fahren an den See. Wann treffen wir uns?",
    "Gut, das passt mir. Wie fahren wir dorthin? Ich habe kein Auto.",
    "Prima, dann ist alles klar. Was machen wir, wenn es regnet?",
  ];
  const EXCHANGE: NonNullable<TeilSpeakingJob["exchange"]> = [
    { partner: LINES[0], answer: "Ich weiß nicht.\nVielleicht an den See?", typed: false, empty: false },
    { partner: LINES[1], answer: "", typed: false, empty: true },
    { partner: LINES[2], answer: "Wir nehmen den Zug, der ist billig.", typed: true, empty: false },
    { partner: LINES[3], answer: "Dann gehen wir ins Museum.", typed: false, empty: false },
    { partner: "", answer: "", typed: false, empty: true },
  ];
  const TRANSCRIPT = "Ich weiß nicht.\nVielleicht an den See?\nWir nehmen den Zug, der ist billig.\nDann gehen wir ins Museum.";
  const dialogue = (over: Partial<TeilSpeakingJob> = {}): TeilSpeakingJob =>
    speaking("S_DIALOGUE", {
      level: "A2",
      part: "S3",
      criteria: teilPart("A2", "S3")!.criteria!,
      task: "Planen Sie mit Jonas einen Ausflug am Wochenende.",
      contentPoints: ["ein Ziel vorschlagen", "über die Fahrt sprechen"],
      answerSeconds: 150,
      transcript: TRANSCRIPT,
      exchange: EXCHANGE,
      partnerName: "Jonas",
      ...over,
    });

  it("shows every played line with the partner's name and each answer, an empty turn as (keine Antwort) and a typed one marked", () => {
    const u = user(dialogue());
    expect(u).toContain("Gesprächsverlauf");
    for (const line of LINES) expect(u).toContain(`Partner/in (Jonas): ${line}`);
    // A candidate's answer stays on its own line, whatever line breaks the transcript had.
    expect(u).toContain("Kandidat/in: Ich weiß nicht. Vielleicht an den See?");
    expect(u).toContain("Kandidat/in (getippt): Wir nehmen den Zug, der ist billig.");
    expect(u.match(/Kandidat\/in: \(keine Antwort\)/g)).toHaveLength(2);
    // The turn never reached says so instead of an empty partner line.
    expect(u).toContain("5. Partner/in (Jonas): (nicht erreicht)");
    expect(u).toContain("Antwortzeit: bis zu 150 Sekunden, auf 5 Gesprächsschritte verteilt.");
    // The order is the conversation's: line, answer, next line.
    expect(u.indexOf(LINES[0])).toBeLessThan(u.indexOf("Vielleicht an den See?"));
    expect(u.indexOf("Vielleicht an den See?")).toBeLessThan(u.indexOf(LINES[1]));
    // The candidate's answers are not printed a second time as a transcript block.
    expect(u).not.toContain("Transkript:");
    expect(buildTeilRubricMessages(dialogue()).map((m) => m.content).join("\n")).not.toContain("\u2014");
  });

  it("tells the model the partner is a fixed recording, what interaction judges and where quotes may come from", () => {
    const s = system(dialogue());
    expect(s).toContain("GESPRÄCH");
    expect(s).toContain("Aufnahme mit festem Text");
    expect(s).toContain("ist das nicht der Fehler der lernenden Person");
    expect(s).toMatch(/interaction: .*fragt sie zurück.*Vorschläge.*stimmt sie zu/);
    expect(s).toContain('Zitate (evidence) nimmst du nur aus den Zeilen "Kandidat/in"');
    expect(s).toContain("intelligibility_fluency lässt sich aus einem Text nicht beurteilen");
    // Without a name the partner is still named as such.
    expect(user(dialogue({ partnerName: undefined }))).toContain(`1. Partner/in: ${LINES[0]}`);
  });

  it("counts only the candidate's words and treats a dialogue with nothing said as empty", () => {
    expect(user(dialogue())).toContain("Wortzahl (vom System gezählt): 19");
    const silent = dialogue({ transcript: "", exchange: EXCHANGE.map((t) => ({ ...t, answer: "", typed: false, empty: true })) });
    expect(user(silent)).toContain("Wortzahl (vom System gezählt): 0");
  });

  it("drops a quote taken from a partner line and keeps one from the candidate's turns", () => {
    const reply = answer("S_DIALOGUE", {}, {
      contentPoints: [
        { point: "Ziel", done: "YES", evidence: "Wir fahren an den See" },
        { point: "Fahrt", done: "YES", evidence: "Wir nehmen den Zug" },
      ],
    });
    const parsed = parseTeilRubricAnswer(reply, dialogue());
    if (!parsed.ok) throw new Error(parsed.error);
    expect(finishTeilProposal(parsed.proposal, dialogue()).contentPoints?.map((r) => r.evidence)).toEqual(["", "Wir nehmen den Zug"]);
  });

  it("nulls intelligibility_fluency whatever the model said", () => {
    const rows = { contentPoints: ["Ziel", "Fahrt"].map((point) => ({ point, done: "YES", evidence: "" })) };
    const parsed = parseTeilRubricAnswer(answer("S_DIALOGUE", { intelligibility_fluency: 4, interaction: 2 }, rows), dialogue());
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.proposal.criteria.find((c) => c.id === "intelligibility_fluency")).toEqual({ id: "intelligibility_fluency", band: null, rationale: TEIL_NOT_ASSESSABLE_DE });
    expect(parsed.proposal.criteria.find((c) => c.id === "interaction")?.band).toBe(2);
  });

  it("speaks of typed answers and gives no timing when no turn was recorded", () => {
    const typed = dialogue({ typed: true, exchange: EXCHANGE.map((t) => ({ ...t, typed: !t.empty })) });
    expect(user(typed)).not.toContain("Wörter pro Minute");
    expect(system(typed)).toContain("die getippten Gesprächsbeiträge");
    expect(user(dialogue())).toContain("Wörter pro Minute: 84");
  });

  it("leaves the prompts without an exchange byte-identical to before the dialogue (hashes taken before the change)", () => {
    const hash = (job: TeilSpeakingJob) => createHash("sha256").update(JSON.stringify(buildTeilRubricMessages(job))).digest("hex");
    expect(hash(speaking("S_MONOLOGUE", { steps: ["Wohin sind Sie gefahren?", "Was hat Ihnen gefallen?"], contentPoints: ["Ort", "Wetter"] }))).toBe(
      "8d3e509394b0f41c81ecff415a27655f44f06f1ee5964a3758efb29147e4e6bb",
    );
    expect(hash(speaking("S_MONOLOGUE", { typed: true }))).toBe("d370356be9abb4257a7c331342f3f9eab1bbf09fd4ad90162ad5aaa4b22edc1c");
    expect(hash(speaking("S_DIALOGUE", { part: "S3", criteria: teilPart("B1", "S3")!.criteria! }))).toBe("0e247618826aeb758cd18a2a08e5c0c6689e847151d694314190cd5c9b9ba9dd");
  });
});
