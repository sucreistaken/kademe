import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

// The result page imports the result actions, which import the database and the exam flow: nothing below touches them.
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", orgId: "o1", role: "MANAGER" }) }));
vi.mock("@/lib/exam-results", () => ({ recomputeResult: async () => undefined, finalizeResult: async () => ({ ok: true }) }));
vi.mock("@/lib/exam-flow", () => ({ finishAttempt: async () => undefined }));
vi.mock("@/server/proctoring", () => ({ recomputeIntegrity: async () => undefined }));
vi.mock("@/server/result-review", async (original) => ({ ...(await original<Record<string, unknown>>()), loadAcceptances: async () => ({}) }));

import { managerMessagesFor, managerT } from "@/i18n/manager";
import { freezeTeil } from "@/lib/exam/teil/config";
import { normalizeDialogText } from "@/lib/exam/teil/dialog";
import type { TeilRubricProposal } from "@/lib/exam/teil/rubric";
import { FORMAT_EXAMPLES } from "@/lib/exam/teil/set-file.examples";
import type { DialogKey, DialogPartnerTurn, ItemAnswer, ItemContent, ItemSnapshot } from "@/lib/exam/types";
import { DialogExchange } from "./dialog-exchange";
import { dialogTurnMeta, dialogTurnsView, type DialogTurnView } from "./dialog-view";
import { TeilResultPage } from "./teil-result-page";

// The invented A2 Sprechen 3 dialogue of the set-file examples (partner Jonas, five turns, alternatives on turns 2 and 4).
const example = FORMAT_EXAMPLES.DIALOG;
const key = example.key as DialogKey;
const snapshot: ItemSnapshot = {
  id: "i1",
  section: "SPEAKING",
  level: "A2",
  difficulty: 0,
  type: "SPEAKING_PROMPT",
  skillTag: example.skillTag,
  stimulusId: null,
  orderInStimulus: 0,
  prompt: example.prompt,
  content: example.content as ItemContent,
  key,
  rubric: null,
  points: 1,
  stimulus: null,
  teil: { part: "S3", format: "DIALOG", title: "Sprechen 3" } as ItemSnapshot["teil"],
};
const partner = (over: Partial<DialogPartnerTurn>): DialogPartnerTurn => ({ line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "2026-12-04T10:00:00Z", serves: 1, ...over });

/** Turn 1 recorded, turn 2 the alternative after a match, turn 3 typed, turn 4 timed out with an empty recording shown as text, turn 5 never served. */
const answer: ItemAnswer = {
  turns: [
    { partner: partner({}), mediaAssetId: "m0" },
    { partner: partner({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1834 }), mediaAssetId: "m1" },
    { partner: partner({}), text: "Mit dem Bus, das ist billig." },
    { partner: partner({ reason: "TIMEOUT", ms: 4000, serves: 2, shownAsText: true }), mediaAssetId: "m3" },
  ],
};
const transcripts = [
  { mediaAssetId: "m0", text: "Wir fahren an den See.", words: [{ text: "Wir", startMs: 0, endMs: 300 }] },
  { mediaAssetId: "m1", text: "Ich weiss nicht, entscheide du.", words: null },
  { mediaAssetId: "m3", text: " ", words: [] },
];
const mediaUrls = { m0: "https://signed/m0", m1: "https://signed/m1", m3: "https://signed/m3" };
const view = (over: Partial<Parameters<typeof dialogTurnsView>[0]> = {}) => dialogTurnsView({ snapshot, answer, mediaUrls, transcripts, ...over })!;

describe("dialogTurnsView", () => {
  it("is null for a monologue", () => {
    const monologue: ItemSnapshot = { ...snapshot, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 }, key: { kind: "NONE" } };
    expect(dialogTurnsView({ snapshot: monologue, answer: { mediaAssetId: "m9" }, mediaUrls, transcripts })).toBeNull();
    // A snapshot without content or key (old fixtures, a damaged row) is no dialogue either.
    expect(dialogTurnsView({ snapshot: { prompt: "x", section: "SPEAKING" } as unknown as ItemSnapshot, answer: null, mediaUrls, transcripts })).toBeNull();
  });

  it("lists every turn of the script in order, with the partner's name", () => {
    const turns = view();
    expect(turns.map((t) => t.index)).toEqual([0, 1, 2, 3, 4]);
    expect(turns.every((t) => t.partner === "Jonas")).toBe(true);
  });

  it("shows the line that actually played: the alternative after a match, with its time", () => {
    const t = view()[1];
    expect(t).toMatchObject({ lineKind: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1834, shownAsText: false });
    expect(t.say).toBe(key.turns[1].alt!.line.say);
    expect(view()[0].say).toBe(key.turns[0].line.say);
  });

  it("keeps the time of a decision that waited for a transcription, and none for one that did not", () => {
    const turns = view();
    expect(turns[3]).toMatchObject({ lineKind: "DEFAULT", reason: "TIMEOUT", ms: 4000, shownAsText: true });
    expect(turns[3].say).toBe(key.turns[3].line.say);
    expect(turns[0]).toMatchObject({ reason: "NO_ALT", ms: null });
    const typed = view({ answer: { turns: [answer.turns![0], { partner: partner({ line: "ALT", reason: "MATCH", from: "TYPED", ms: 2 }) }] } });
    expect(typed[1]).toMatchObject({ from: "TYPED", ms: null });
  });

  it("gives a recording its player URL and transcript, an empty transcript as no speech, a missing one as not ready", () => {
    const turns = view();
    expect(turns[0].answer).toEqual({ kind: "RECORDING", src: "https://signed/m0", text: "Wir fahren an den See.", words: [{ text: "Wir", startMs: 0, endMs: 300 }], noSpeech: false });
    expect(turns[1].answer).toMatchObject({ kind: "RECORDING", words: [] });
    expect(turns[3].answer).toMatchObject({ kind: "RECORDING", text: "", noSpeech: true });
    const waiting = view({ transcripts: [], mediaUrls: {} })[0];
    expect(waiting.answer).toEqual({ kind: "RECORDING", src: null, text: "", words: [], noSpeech: false });
  });

  it("shows a typed turn as typed and an unserved or empty turn as no answer", () => {
    const turns = view();
    expect(turns[2].answer).toEqual({ kind: "TYPED", text: "Mit dem Bus, das ist billig." });
    expect(turns[4]).toMatchObject({ say: null, lineKind: null, reason: null, ms: null, shownAsText: false, answer: { kind: "NONE" } });
    const closed = view({ answer: { turns: [{ partner: partner({}), closedEmpty: true }] } });
    expect(closed[0]).toMatchObject({ say: key.turns[0].line.say, answer: { kind: "NONE" } });
    expect(view({ answer: null }).every((t) => t.say === null && t.answer.kind === "NONE")).toBe(true);
  });
});

describe("dialogTurnMeta", () => {
  const turns = view();
  const meta = (turn: DialogTurnView, locale: "de" | "en" | "tr") => dialogTurnMeta(turn, managerT(locale), locale);

  it("names the line, the reason and the seconds in the panel's language", () => {
    expect(meta(turns[1], "de")).toBe("Alternative · Treffer, 1,8 s");
    expect(meta(turns[1], "en")).toBe("Alternative · matched, 1.8 s");
    expect(meta(turns[1], "tr")).toBe("Alternatif · eşleşti, 1,8 sn");
    expect(meta(turns[3], "de")).toBe("Standard · Zeit überschritten, 4,0 s · kein Ton, als Text gezeigt");
  });

  it("says nothing for a turn without an alternative or one never served", () => {
    expect(meta(turns[0], "de")).toBeNull();
    expect(meta(turns[4], "de")).toBeNull();
    expect(meta({ ...turns[0], shownAsText: true }, "de")).toBe("kein Ton, als Text gezeigt");
  });

  it("marks a decision taken on a typed answer", () => {
    const typed: DialogTurnView = { ...turns[1], from: "TYPED", ms: null, reason: "NO_MATCH", lineKind: "DEFAULT" };
    expect(meta(typed, "de")).toBe("Standard · kein Treffer, getippte Antwort");
  });
});

const EM_DASH = String.fromCharCode(0x2014);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const exchange = (locale: "de" | "en" | "tr") => renderToStaticMarkup(createElement(DialogExchange, { turns: view(), t: managerT(locale), locale }));
/** Every phrase of every branch rule in the script: the teacher sees which line played, never the routing words. */
const rulePhrases = key.turns.flatMap((t) => (t.alt ? [...t.alt.when.any, ...(t.alt.when.none ?? [])] : []));

describe("DialogExchange", () => {
  it("shows each turn's line that played, the reason and the answer, in German for the content", () => {
    const out = exchange("de");
    const words = text(out);
    expect(out).toContain('aria-label="Gesprächsverlauf"');
    expect(out.match(/<li/g)).toHaveLength(5);
    expect(words).toContain(key.turns[1].alt!.line.say);
    expect(words).not.toContain(key.turns[1].line.say);
    expect(words).toContain("Alternative · Treffer, 1,8 s");
    expect(words).toContain("Standard · Zeit überschritten, 4,0 s · kein Ton, als Text gezeigt");
    expect(out).toContain('<audio controls="" preload="none" src="https://signed/m0" aria-label="Antwort 1"');
    expect(words).toContain("Wir fahren an den See.");
    expect(words).toContain("Getippt statt gesprochen. Mit dem Bus, das ist billig.");
    expect(words).toContain("Keine Sprache erkannt.");
    expect(words).toContain("Nicht erreicht.");
    expect(out).toMatch(/<p lang="de"[^>]*>Hallo! Ich habe am Wochenende Zeit/);
  });

  it("never prints a branch rule: no rule phrase appears beyond the lines and answers themselves", () => {
    const lines = view().flatMap((t) => [t.say ?? "", t.answer.kind === "NONE" ? "" : t.answer.text]);
    const said = normalizeDialogText(lines.join(" "));
    const ruleOnly = rulePhrases.map((p) => normalizeDialogText(p)).filter((p) => !said.includes(p));
    // Most of the script's routing words are in no line and no answer; those must not reach the page.
    expect(ruleOnly.length).toBeGreaterThan(5);
    const shown = normalizeDialogText(text(exchange("de")));
    for (const phrase of ruleOnly) expect(shown, phrase).not.toContain(phrase);
  });

  it("has no action of its own", () => {
    expect(exchange("de")).not.toMatch(/<button|<form/);
  });

  it("speaks the panel's language around the German lines, without an em dash", () => {
    const en = text(exchange("en"));
    expect(en).toContain("Alternative · matched, 1.8 s");
    expect(en).toContain("Typed instead of spoken.");
    expect(en).toContain("Not reached.");
    const tr = text(exchange("tr"));
    expect(tr).toContain("Alternatif · eşleşti, 1,8 sn");
    expect(tr).toContain("Konuşmak yerine yazdı.");
    expect(tr).toContain("Bu adıma gelinmedi.");
    for (const locale of ["de", "en", "tr"] as const) expect(exchange(locale)).not.toContain(EM_DASH);
  });

  it("says a recording's transcript is not ready yet and leaves out a player it cannot sign", () => {
    const out = renderToStaticMarkup(createElement(DialogExchange, { turns: view({ transcripts: [], mediaUrls: {} }), t: managerT("de"), locale: "de" }));
    expect(out).not.toContain("<audio");
    expect(text(out)).toContain("Transkript noch nicht fertig.");
  });
});

// The real provider types `children` as required, which createElement's third argument cannot satisfy.
const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
const html = (locale: "de" | "en" | "tr", node: ReactNode) =>
  renderToStaticMarkup(createElement(Provider, { locale, timeZone: "Europe/Berlin", messages: managerMessagesFor(locale) as unknown as Record<string, unknown> }, node));

describe("TeilResultPage, a dialogue on the Sprechen tab", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 4, h));
  const config = freezeTeil("FINAL", "A2", ["S"]);
  const proposal: TeilRubricProposal = {
    kind: "TEIL_RUBRIC",
    scoring: "S_DIALOGUE",
    criteria: [
      { id: "task_content", band: 3, rationale: "Ziel und Termin genannt." },
      { id: "interaction", band: 2, rationale: "Reagiert knapp." },
      { id: "lexis", band: 3, rationale: "Passend." },
      { id: "grammar", band: 2, rationale: "Fehler im Satzbau." },
      { id: "intelligibility_fluency", band: null, rationale: "" },
    ],
    advice: "Mehr Rückfragen stellen.",
  };
  const response = { id: "r1", sectionRunId: "run-SPEAKING", sequence: 1, score: null, answer, itemSnapshot: snapshot };
  const pageView = {
    assessment: { id: "a1", mode: "COURSE_TEST", blueprintName: "Abschlusstest A2", blueprintSnapshot: { teil: config, proctoring: { preset: "OFF" } } },
    candidate: { id: "c1", fullName: "Anna Muster" },
    attempt: { id: "t1", createdAt: at(7), startedAt: at(8), completedAt: at(9), terminatedAt: null, integrityOutcome: null, integritySummary: null },
    result: { id: "res1", status: "AWAITING_REVIEW", computed: null, skillOverrides: {}, finalOutcome: null, finalizedAt: null, releasedAt: null },
    sections: ["SPEAKING"],
    runs: [{ id: "run-SPEAKING", attemptId: "t1", section: "SPEAKING", orderIndex: 0, startedAt: at(8), submittedAt: at(9), completion: "COMPLETED", stopReason: null, thetaMean: null, thetaSd: null, navigable: true, stimulusPlays: {} }],
    responses: [response],
    gradings: [{ id: "g1", itemResponseId: "r1", status: "AI_PROPOSED", teilProposal: proposal, teilBands: null, aiError: null, reason: null, decidedBy: null, updatedAt: at(10) }],
    gradingRevs: [],
    resultRevs: [],
    media: [],
    mediaUrls,
    transcripts,
    nameOf: {},
  };
  const user = { id: "u1", orgId: "o1", email: "m@x", name: "M", role: "MANAGER" } as never;
  const page = async (locale: "de" | "en" | "tr") =>
    html(locale, await TeilResultPage({ user, locale, view: pageView as never, teil: config, row: undefined, problems: [], feedback: null, sp: { tab: "SPEAKING" }, id: "a1" }));

  it("shows the card, the exchange in the answer box the band form links to, and the dialogue criteria", async () => {
    const out = await page("de");
    const words = text(out);
    expect(words).toContain("Sprechen 3 · Aufgabe 1 von 1");
    expect(words).toContain("Sie möchten mit Ihrem Freund Jonas am Wochenende einen Ausflug machen.");
    expect(out).toMatch(/<div id="rec-r1"[^>]*><ol aria-label="Gesprächsverlauf"/);
    expect(out).toContain('href="#rec-r1"');
    expect(words).toContain("Verständlichkeit und Flüssigkeit");
    expect(words).toContain("Alternative · Treffer, 1,8 s");
    // One filled button on the screen: the band form's, nothing in the exchange.
    expect(out.match(/text-on-brand/g)?.length).toBe(1);
    expect(words).not.toContain("Keine Aufnahme.");
  });

  it("renders in every panel language without an em dash", async () => {
    for (const locale of ["de", "en", "tr"] as const) {
      const out = await page(locale);
      expect(out).toContain('id="rec-r1"');
      expect(out).not.toContain(EM_DASH);
    }
  });
});
