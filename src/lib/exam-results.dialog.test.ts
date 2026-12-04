import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

/**
 * A dialogue (plan 2026-12-04 step 6, P2) through `teilAnswerText`, `openGradings`, `runGrading`,
 * `gradeAfterTranscript` and `failGradingsWithoutTranscript`: the database and the model are mocked, so this checks
 * what the functions read and write, not SQL (the one join condition that changed is rendered and read below). The
 * prompt itself is tested in exam/teil/rubric-grading.test.ts. Invented content only.
 */

const h = vi.hoisted(() => ({
  /** Rows each awaited statement answers, in order. */
  results: [] as unknown[][],
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  joins: [] as unknown[],
  enqueued: [] as string[],
  callJson: vi.fn(),
}));

vi.mock("@/db", () => {
  const statement = () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "leftJoin", "where", "limit", "onConflictDoNothing", "onConflictDoUpdate", "returning", "orderBy"]) chain[name] = () => chain;
    chain.innerJoin = (_table: unknown, on: unknown) => {
      h.joins.push(on);
      return chain;
    };
    chain.values = (values: Record<string, unknown>) => {
      h.inserts.push(values);
      return chain;
    };
    chain.set = (values: Record<string, unknown>) => {
      h.updates.push(values);
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(h.results.shift() ?? []).then(resolve, reject);
    return chain;
  };
  return { db: { select: statement, insert: statement, update: statement } };
});
vi.mock("@/lib/ai-runs", () => ({ callJson: h.callJson }));
vi.mock("@/lib/queue", () => ({
  enqueueGrading: async (id: string) => {
    h.enqueued.push(id);
  },
}));

import {
  dialogSpeakingMetrics,
  failGradingsWithoutTranscript,
  gradeAfterTranscript,
  NO_TRANSCRIPT_ERROR,
  openGradings,
  RECORDING_NOT_ATTACHED_ERROR,
  runGrading,
  teilAnswerText,
} from "./exam-results";
import { speakingMetrics } from "./exam/grading";
import { freezeTeil } from "./exam/teil/config";
import { TEIL_RUBRIC_CRITERIA } from "./exam/teil/rubric";
import type { DialogPartnerTurn, DialogTurnAnswer, ItemAnswer, ItemSnapshot } from "./exam/types";

const TEIL = freezeTeil("VERIFICATION", "A2", ["S"]);
const config = { sections: [], autoRelease: true, teil: TEIL };

const LINE_0 = "Hallo! Ich habe am Wochenende Zeit. Wohin möchtest du fahren?";
const LINE_1 = "Gut, am Samstagvormittag arbeite ich aber. Wann treffen wir uns?";
const LINE_1_ALT = "Okay, dann schlage ich den See vor. Am Samstagvormittag arbeite ich aber. Wann treffen wir uns?";
const LINE_2 = "Das passt mir. Wie fahren wir dorthin? Ich habe kein Auto.";

const dialogueSnap = {
  id: "item-d",
  level: "A2",
  difficulty: 0,
  stimulusId: null,
  orderInStimulus: 0,
  points: 1,
  stimulus: null,
  skillTag: "speaking.dialogue",
  section: "SPEAKING",
  type: "SPEAKING_PROMPT",
  prompt: "Planen Sie mit Ihrem Freund Jonas einen Ausflug am Wochenende.",
  rubric: { contentPoints: ["ein Ziel vorschlagen", "einen Termin finden", "über die Fahrt sprechen"] },
  content: { kind: "SPEAKING", thinkSeconds: 60, answerSeconds: 90, maxTakes: 1, dialog: { partner: "Jonas", turns: [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }] } },
  key: {
    kind: "DIALOG",
    voice: "C",
    turns: [
      { line: { say: LINE_0, audioKey: "bank/audio/l0.mp3", audioMs: 4000 } },
      {
        line: { say: LINE_1, audioKey: "bank/audio/l1.mp3", audioMs: 4000 },
        alt: { line: { say: LINE_1_ALT, audioKey: "bank/audio/l1a.mp3", audioMs: 6000 }, when: { any: ["weiß nicht", "egal"] } },
      },
      { line: { say: LINE_2, audioKey: "bank/audio/l2.mp3", audioMs: 4000 } },
    ],
  },
  teil: { setId: "set-S3", setKey: "ai/a2/s3-dialog-ausflug", source: "AI", part: "S3", format: "DIALOG", title: "Ausflug", instruction: "Planen Sie zusammen.", order: 1 },
} as unknown as ItemSnapshot;

const partner = (line: "DEFAULT" | "ALT", reason: DialogPartnerTurn["reason"] = "NO_ALT"): DialogPartnerTurn => ({ line, reason, from: line === "ALT" ? "TRANSCRIPT" : null, ms: 1200, at: "2026-12-04T10:00:00Z", serves: 1 });
const turns = (...t: DialogTurnAnswer[]): ItemAnswer => ({ turns: t });

/** Turn 0 recorded, turn 1 typed after the ALT line played, turn 2 recorded. */
const ANSWER = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("ALT", "MATCH"), text: "Am Sonntag um zehn Uhr." }, { partner: partner("DEFAULT"), mediaAssetId: "m2" });
const T0 = { mediaAssetId: "m0", text: "Ich weiß nicht. Vielleicht an den See.", words: [{ text: "Ich", startMs: 0, endMs: 500 }, { text: "weiß", startMs: 3000, endMs: 3500 }], durationMs: 5000 };
const T2 = { mediaAssetId: "m2", text: "Mit dem Zug, der ist billig.", words: [{ text: "Mit", startMs: 2500, endMs: 3000 }, { text: "dem", startMs: 3200, endMs: 3600 }], durationMs: 4000 };

const reply = (evidence: string[]) => ({
  response: {
    text: JSON.stringify({
      contentPoints: evidence.map((e, i) => ({ point: `p${i}`, done: "YES", evidence: e })),
      criteria: TEIL_RUBRIC_CRITERIA.S_DIALOGUE.map((id) => ({ id, band: 3, rationale: `Begründung ${id}.` })),
      advice: "Auf Fragen mit einem eigenen Vorschlag antworten.",
    }),
    model: "gemini-test",
  },
  runId: "run-ai-1",
});

beforeEach(() => {
  h.results = [];
  h.inserts = [];
  h.updates = [];
  h.joins = [];
  h.enqueued = [];
  h.callJson.mockReset();
});

// ---------------------------------------------------------------------------

describe("teilAnswerText for a dialogue", () => {
  it("is not ready while a recorded turn has no transcript", async () => {
    h.results = [[T0]];
    expect(await teilAnswerText({ itemSnapshot: dialogueSnap, answer: ANSWER })).toBeNull();
  });

  it("joins the candidate's turns, typed text included, and shifts each turn's words by the earlier turns' durations", async () => {
    h.results = [[T2, T0]];
    const out = await teilAnswerText({ itemSnapshot: dialogueSnap, answer: ANSWER });
    expect(out).not.toBeNull();
    expect(out!.text).toBe("Ich weiß nicht. Vielleicht an den See.\nAm Sonntag um zehn Uhr.\nMit dem Zug, der ist billig.");
    expect(out!.durationMs).toBe(9000);
    expect(out!.words.map((w) => [w.text, w.startMs, w.endMs])).toEqual([
      ["Ich", 0, 500],
      ["weiß", 3000, 3500],
      // the typed turn has no recording and no length
      ["Mit", 7500, 8000],
      ["dem", 8200, 8600],
    ]);
  });

  it("gives the exchange with the line that played: the stored ALT line, not the default", async () => {
    h.results = [[T0, T2]];
    const out = await teilAnswerText({ itemSnapshot: dialogueSnap, answer: ANSWER });
    expect(out!.exchange?.map((t) => [t.partner, t.line, t.typed, t.empty])).toEqual([
      [LINE_0, "DEFAULT", false, false],
      [LINE_1_ALT, "ALT", true, false],
      [LINE_2, "DEFAULT", false, false],
    ]);
  });

  it("is ready at once for typed and empty turns, and leaves empty turns out of the text", async () => {
    const typed = turns({ partner: partner("DEFAULT"), text: "Ich möchte an den See." }, { partner: partner("DEFAULT"), closedEmpty: true }, {});
    const out = await teilAnswerText({ itemSnapshot: dialogueSnap, answer: typed });
    expect(out).toMatchObject({ text: "Ich möchte an den See.", words: [], durationMs: 0 });
    expect(out!.exchange?.map((t) => [t.partner, t.empty])).toEqual([
      [LINE_0, false],
      [LINE_1, true],
      // never served
      ["", true],
    ]);
  });

  it("measures the fluency per turn: the silence between two turns is no pause of the candidate", async () => {
    h.results = [[T0, T2]];
    const out = await teilAnswerText({ itemSnapshot: dialogueSnap, answer: ANSWER });
    // Laid end to end the gap from 3500 to 7500 would count as a long pause.
    expect(speakingMetrics(out!.words, out!.durationMs).longPauses).toBe(2);
    expect(out!.metrics).toEqual(dialogSpeakingMetrics([T0, T2]));
    expect(out!.metrics).toMatchObject({ wordCount: 4, longPauses: 1, meanPauseMs: 1350, wordsPerMinute: 26.7, speakingRatio: 0.211 });
  });

  it("leaves a monologue as it was: no exchange, no metrics", async () => {
    const monologue = { ...dialogueSnap, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 }, key: { kind: "NONE" } } as unknown as ItemSnapshot;
    h.results = [[{ text: "Ich heiße Ali.", words: [], durationMs: 3000 }]];
    expect(await teilAnswerText({ itemSnapshot: monologue, answer: { mediaAssetId: "m9" } })).toEqual({ text: "Ich heiße Ali.", words: [], durationMs: 3000 });
  });
});

// ---------------------------------------------------------------------------

describe("openGradings for a dialogue", () => {
  const row = (answer: ItemAnswer | null) => ({ id: "resp-d", sectionRunId: "run-S", itemSnapshot: dialogueSnap, answer, examMode: "LEVEL_VERIFICATION", examSnapshot: config });

  it("proposes band 0 in every S_DIALOGUE criterion by rule when no turn was answered and nothing was recorded", async () => {
    // the responses; the check for a started recording (none); the insert.
    h.results = [[row(turns({ partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), closedEmpty: true }))], []];
    await openGradings("run-S");
    expect(h.inserts).toHaveLength(1);
    const inserted = h.inserts[0] as { teilProposal: { scoring: string; byRule: string; criteria: Array<{ id: string; band: number }>; contentPoints: Array<{ done: string }> } } & Record<string, unknown>;
    expect(inserted).toMatchObject({ itemResponseId: "resp-d", status: "AI_PROPOSED", aiModel: "rule" });
    expect(inserted.teilProposal).toMatchObject({ scoring: "S_DIALOGUE", byRule: "EMPTY" });
    expect(inserted.teilProposal.criteria.map((c) => [c.id, c.band])).toEqual(TEIL_RUBRIC_CRITERIA.S_DIALOGUE.map((id) => [id, 0]));
    expect(inserted.teilProposal.contentPoints.map((r) => r.done)).toEqual(["NO", "NO", "NO"]);
    expect(h.enqueued).toEqual([]);
  });

  it("hands a dialogue with no answered turn but a started recording to the teacher, not a zero", async () => {
    h.results = [[row(turns({ partner: partner("DEFAULT"), closedEmpty: true }))], [{ id: "m0" }]];
    await openGradings("run-S");
    expect(h.inserts).toEqual([{ itemResponseId: "resp-d", taskLevel: "A2", status: "AI_FAILED", aiError: RECORDING_NOT_ATTACHED_ERROR }]);
  });

  it("hands an answered dialogue with a turn whose recording never attached to the teacher, never graded without that turn", async () => {
    const answer = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), mediaAssetId: "m2" });
    // the responses; the dialogue's recordings: m1 was started for turn 1 and is not attached.
    h.results = [[row(answer)], [{ id: "m0", dialogTurn: 0 }, { id: "m1", dialogTurn: 1 }, { id: "m2", dialogTurn: 2 }]];
    await openGradings("run-S");
    expect(h.inserts).toEqual([{ itemResponseId: "resp-d", taskLevel: "A2", status: "AI_FAILED", aiError: RECORDING_NOT_ATTACHED_ERROR }]);
    expect(h.enqueued).toEqual([]);
  });

  it("queues an answered dialogue once every recorded turn has its transcript; a failed take on a typed turn is no lost recording", async () => {
    const assets = [{ id: "m0", dialogTurn: 0 }, { id: "m1-failed", dialogTurn: 1 }, { id: "m2", dialogTurn: 2 }];
    // the responses; the recordings; the PENDING insert; the input check (response, transcripts).
    h.results = [[row(ANSWER)], assets, [{ id: "grading-d" }], [{ itemSnapshot: dialogueSnap, answer: ANSWER }], [T0, T2]];
    await openGradings("run-S");
    expect(h.inserts).toEqual([{ itemResponseId: "resp-d", taskLevel: "A2", status: "PENDING" }]);
    expect(h.enqueued).toEqual(["grading-d"]);
  });

  it("queues a dialogue whose last turn was closed empty at the section's close, when the earlier recordings have their transcripts", async () => {
    // Turn 0's transcript was written by turn 1's branch decision (no transcription job calls back for it); turn 2 was
    // closed without an answer, so nothing more will arrive: the close itself must queue the grading.
    const answer = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("ALT", "MATCH"), text: "Am Sonntag um zehn Uhr." }, { partner: partner("DEFAULT"), closedEmpty: true });
    h.results = [[row(answer)], [{ id: "m0", dialogTurn: 0 }], [{ id: "grading-d" }], [{ itemSnapshot: dialogueSnap, answer }], [T0]];
    await openGradings("run-S");
    expect(h.inserts).toEqual([{ itemResponseId: "resp-d", taskLevel: "A2", status: "PENDING" }]);
    expect(h.enqueued).toEqual(["grading-d"]);
  });

  it("opens the grading but does not queue it while a turn's transcript is missing", async () => {
    h.results = [[row(ANSWER)], [{ id: "m0", dialogTurn: 0 }, { id: "m2", dialogTurn: 2 }], [{ id: "grading-d" }], [{ itemSnapshot: dialogueSnap, answer: ANSWER }], [T0]];
    await openGradings("run-S");
    expect(h.inserts).toEqual([{ itemResponseId: "resp-d", taskLevel: "A2", status: "PENDING" }]);
    expect(h.enqueued).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe("runGrading for a dialogue", () => {
  const gradingRow = (answer: ItemAnswer) => ({
    grading: { id: "grading-d", status: "PENDING", taskLevel: "A2" },
    response: { id: "resp-d", sectionRunId: "run-S", itemSnapshot: dialogueSnap, answer },
    run: { id: "run-S" },
    attempt: { id: "attempt-1" },
    assessment: { locale: "tr" },
    exam: { mode: "LEVEL_VERIFICATION", blueprintSnapshot: config },
    org: { id: "org-1" },
  });
  const prompt = () => (h.callJson.mock.calls[0][2] as Array<{ content: string }>).map((m) => m.content);

  /** The dialogue's recordings, as the lost-recording check reads them: all attached (m1-failed is on a typed turn). */
  const ASSETS = [{ id: "m0", dialogTurn: 0 }, { id: "m1-failed", dialogTurn: 1 }, { id: "m2", dialogTurn: 2 }];

  it("sends the exchange with the lines that played and keeps quotes and word count to the candidate's turns", async () => {
    h.results = [[gradingRow(ANSWER)], ASSETS, [T0, T2]];
    // one quote from the ALT line the partner said, one from the candidate's typed turn, one from a recorded turn
    h.callJson.mockResolvedValue(reply(["dann schlage ich den See vor", "Am Sonntag um zehn Uhr", "Mit dem Zug"]));
    expect(await runGrading("grading-d")).toEqual({ status: "PROPOSED", level: null });

    const [system, user] = prompt();
    expect(system).toContain("GESPRÄCH");
    expect(user).toContain(`1. Partner/in (Jonas): ${LINE_0}`);
    expect(user).toContain(`2. Partner/in (Jonas): ${LINE_1_ALT}`);
    expect(user).not.toContain(LINE_1);
    expect(user).toContain(`3. Partner/in (Jonas): ${LINE_2}`);
    expect(user).toContain("Kandidat/in (getippt): Am Sonntag um zehn Uhr.");
    expect(user).toContain("Kandidat/in: Mit dem Zug, der ist billig.");
    // 7 + 5 + 6 words of the candidate; the partner's are not counted
    expect(user).toContain("Wortzahl (vom System gezählt): 18");
    // a recording exists, so timing is shown, measured per turn
    expect(user).toContain("Pausen von mehr als 2 Sekunden: 1");
    expect(h.callJson.mock.calls[0][3]).toEqual({ orgId: "org-1", purpose: "TEIL_RUBRIC", inputRef: "item_response:resp-d" });

    const proposal = (h.updates.find((u) => u.status === "AI_PROPOSED") as { teilProposal: { scoring: string; criteria: Array<{ id: string; band: number | null }>; contentPoints: Array<{ evidence: string }> } }).teilProposal;
    expect(proposal.scoring).toBe("S_DIALOGUE");
    expect(proposal.contentPoints.map((r) => r.evidence)).toEqual(["", "Am Sonntag um zehn Uhr", "Mit dem Zug"]);
    expect(proposal.criteria.find((c) => c.id === "intelligibility_fluency")?.band).toBeNull();
    expect(proposal.criteria.find((c) => c.id === "interaction")?.band).toBe(3);
  });

  it("shows (keine Antwort) for a turn closed without anything", async () => {
    const answer = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), mediaAssetId: "m2" });
    h.results = [[gradingRow(answer)], [{ id: "m0", dialogTurn: 0 }, { id: "m2", dialogTurn: 2 }], [T0, T2]];
    h.callJson.mockResolvedValue(reply(["", "", ""]));
    await runGrading("grading-d");
    const user = prompt()[1];
    expect(user).toContain(`2. Partner/in (Jonas): ${LINE_1}\n   Kandidat/in: (keine Antwort)`);
  });

  it("waits while a turn's transcript is missing", async () => {
    h.results = [[gradingRow(ANSWER)], ASSETS, [T2]];
    expect(await runGrading("grading-d")).toEqual({ status: "SKIPPED", reason: "transcript not ready" });
    expect(h.callJson).not.toHaveBeenCalled();
    expect(h.updates).toEqual([]);
  });

  it("goes back to the teacher, with no model call, while another turn's recording is still not attached", async () => {
    // Two turns' recordings were lost; one arrived late and reopened the grading, turn 1's has not.
    const answer = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), mediaAssetId: "m2" });
    h.results = [[gradingRow(answer)], [{ id: "m0", dialogTurn: 0 }, { id: "m1", dialogTurn: 1 }, { id: "m2", dialogTurn: 2 }]];
    expect(await runGrading("grading-d")).toEqual({ status: "FAILED", reason: RECORDING_NOT_ATTACHED_ERROR });
    expect(h.callJson).not.toHaveBeenCalled();
    expect(h.updates[0]).toMatchObject({ status: "AI_FAILED", aiError: RECORDING_NOT_ATTACHED_ERROR });
  });

  it("treats a dialogue answered only by typing as typed: no timing", async () => {
    const typed = turns({ partner: partner("DEFAULT"), text: "Ich möchte an den See." }, { partner: partner("DEFAULT"), text: "Am Sonntag." }, { partner: partner("DEFAULT"), text: "Mit dem Bus." });
    h.results = [[gradingRow(typed)], []];
    h.callJson.mockResolvedValue(reply(["", "", ""]));
    await runGrading("grading-d");
    const [system, user] = prompt();
    expect(user).not.toContain("Wörter pro Minute");
    expect(system).toContain("die getippten Gesprächsbeiträge");
  });

  it("proposes band 0 by rule, with no model call, when every recorded turn had no speech", async () => {
    const silent = turns({ partner: partner("DEFAULT"), mediaAssetId: "m0" }, { partner: partner("DEFAULT"), closedEmpty: true }, { partner: partner("DEFAULT"), mediaAssetId: "m2" });
    h.results = [[gradingRow(silent)], [{ id: "m0", dialogTurn: 0 }, { id: "m2", dialogTurn: 2 }], [{ ...T0, text: "", words: [] }, { ...T2, text: " ", words: [] }]];
    expect(await runGrading("grading-d")).toEqual({ status: "PROPOSED", level: null });
    expect(h.callJson).not.toHaveBeenCalled();
    const proposed = h.updates.find((u) => u.status === "AI_PROPOSED") as { teilProposal: { byRule: string; criteria: Array<{ band: number }> }; aiModel: string };
    expect(proposed.aiModel).toBe("rule");
    expect(proposed.teilProposal.byRule).toBe("EMPTY");
    expect(proposed.teilProposal.criteria.map((c) => c.band)).toEqual([0, 0, 0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------

describe("gradeAfterTranscript for a dialogue turn", () => {
  it("does not queue the grading until the last recorded turn has its transcript", async () => {
    // the asset; the reopen; the PENDING grading; the input check (response, transcripts: only m2 so far).
    h.results = [[{ id: "m2", itemResponseId: "resp-d", dialogTurn: 2 }], [], [{ id: "grading-d", status: "PENDING" }], [{ itemSnapshot: dialogueSnap, answer: ANSWER }], [T2]];
    await gradeAfterTranscript("m2");
    expect(h.enqueued).toEqual([]);
  });

  it("queues it once every recorded turn has one", async () => {
    h.results = [[{ id: "m2", itemResponseId: "resp-d", dialogTurn: 2 }], [], [{ id: "grading-d", status: "PENDING" }], [{ itemSnapshot: dialogueSnap, answer: ANSWER }], [T0, T2]];
    await gradeAfterTranscript("m2");
    expect(h.updates[0]).toMatchObject({ status: "PENDING", aiError: null });
    expect(h.enqueued).toEqual(["grading-d"]);
  });
});

// ---------------------------------------------------------------------------

describe("failGradingsWithoutTranscript for a dialogue", () => {
  it("finds the recording of a turn as well as a monologue's, and closes the stuck grading with the no-transcript error", async () => {
    h.results = [[{ id: "grading-d", attemptId: "a1" }], [{ id: "grading-d" }]];
    expect(await failGradingsWithoutTranscript(new Date("2026-12-03T00:00:00Z"))).toBe(1);
    expect(h.updates[0]).toMatchObject({ status: "AI_FAILED", aiError: NO_TRANSCRIPT_ERROR });

    const join = h.joins.map((on) => new PgDialect().sqlToQuery(on as SQL).sql).find((s) => s.includes('"media_assets"."id"'));
    expect(join).toContain(`"media_assets"."id"::text = "item_responses"."answer"->>'mediaAssetId'`);
    expect(join).toContain(`"item_responses"."answer"->'turns' @> jsonb_build_array(jsonb_build_object('mediaAssetId', "media_assets"."id"::text))`);
  });
});

describe("dialogSpeakingMetrics", () => {
  it("is the monologue's metrics for one turn", () => {
    expect(dialogSpeakingMetrics([T0])).toEqual(speakingMetrics(T0.words, T0.durationMs));
  });

  it("skips turns without words and is all zero for none", () => {
    expect(dialogSpeakingMetrics([{ words: [], durationMs: 0 }])).toEqual(speakingMetrics([], 0));
    expect(dialogSpeakingMetrics([{ words: [], durationMs: 3000 }, T2]).longPauses).toBe(0);
  });
});
