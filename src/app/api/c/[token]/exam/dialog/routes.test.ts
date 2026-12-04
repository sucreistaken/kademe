import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DialogKey, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";

/**
 * The two dialogue routes (plan 2026-12-04 step 6, P1.2), called in process: the token and the section check are
 * stubbed, the turn server is real over an in-memory item response (transactions one at a time, as the row lock
 * makes them). Every body is walked for internal field names and for every line of the invented script.
 */
const h = vi.hoisted(() => ({
  answer: {} as Record<string, unknown>,
  check: null as unknown,
  checks: [] as unknown[][],
}));

vi.mock("@/db", async () => {
  const { getTableName, is, Table } = await import("drizzle-orm");
  const nameOf = (t: unknown) => (t && is(t, Table) ? getTableName(t as never) : "");
  let queue: Promise<unknown> = Promise.resolve();
  const statement = (kind: "select" | "update", table = "") => {
    const op = { kind, table, values: undefined as Record<string, unknown> | undefined };
    const chain: Record<string, unknown> = {};
    for (const name of ["where", "limit", "for", "leftJoin"]) chain[name] = () => chain;
    chain.from = (t: unknown) => ((op.table = nameOf(t)), chain);
    chain.set = (v: Record<string, unknown>) => ((op.values = v), chain);
    chain.then = (resolve: (rows: unknown[]) => unknown) => {
      if (op.table !== "item_responses") throw new Error(`unexpected ${op.kind} on ${op.table}`);
      if (op.kind === "update") h.answer = structuredClone(op.values!.answer as Record<string, unknown>);
      return Promise.resolve(op.kind === "select" ? [{ answer: structuredClone(h.answer) }] : []).then(resolve);
    };
    return chain;
  };
  const tx = { select: () => statement("select"), update: (t: unknown) => statement("update", nameOf(t)) };
  return {
    db: {
      ...tx,
      transaction: (fn: (t: typeof tx) => Promise<unknown>) => {
        const next = queue.then(() => fn(tx));
        queue = next.catch(() => undefined);
        return next;
      },
    },
  };
});
vi.mock("@/lib/candidate-context", () => ({
  resolveToken: async () => ({
    ok: true,
    ctx: {
      link: { id: "l1", status: "IN_PROGRESS", expiresAt: new Date("2027-01-01T00:00:00Z"), notBefore: null, firstSeenIp: null },
      assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM" },
      candidate: { id: "c1", fullName: "Test", email: null, phone: null, location: null },
      orgName: "Org",
      locale: "de",
    },
  }),
  recordFirstSeen: async () => undefined,
}));
vi.mock("@/lib/exam-flow", () => ({
  loadExamContext: async (ctx: unknown) => ctx,
  checkWrite: async (...args: unknown[]) => {
    h.checks.push(args.slice(1));
    return h.check;
  },
}));
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl: async () => "https://store.example/signed?expires=1&sig=abc" }) }));
vi.mock("@/lib/transcription", () => ({
  getTranscriber: () => ({ name: "fake", available: true, transcribe: async () => ({ text: "nein, keine Zeit", words: [], language: "deu", model: "scribe_v2", costUsd: null, durationMs: null }) }),
}));

import { NextRequest } from "next/server";
import { INTERNAL_FIELDS } from "@/lib/candidate-safe";
import { POST as turnPOST } from "./turn/route";
import { POST as closePOST } from "./close/route";

const KEY: DialogKey = {
  kind: "DIALOG",
  voice: "B",
  turns: [
    { line: { say: "Guten Tag, Sie wollten ein Zimmer reservieren?", audioKey: "bank/audio/r0.mp3", audioMs: 2500 } },
    {
      line: { say: "Für wie viele Nächte möchten Sie bleiben?", audioKey: "bank/audio/r1.mp3", audioMs: 2100 },
      alt: { line: { say: "Kein Problem, wir haben auch ein Zimmer ohne Frühstück.", audioKey: "bank/audio/r1a.mp3", audioMs: 2600 }, when: { any: ["kein fruehstueck", "ohne fruehstueck"] } },
    },
  ],
};
const LINES = KEY.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say] : [])]);
const SNAPSHOT = {
  id: "i1",
  section: "SPEAKING",
  level: "A2",
  difficulty: 0,
  type: "SPEAKING_PROMPT",
  skillTag: "speaking.dialogue",
  stimulusId: null,
  orderInStimulus: 0,
  prompt: "Reservieren Sie ein Zimmer.",
  content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 50, maxTakes: 1, dialog: { partner: "Frau Weber", turns: [{ answerSeconds: 25 }, { answerSeconds: 25 }] } },
  key: KEY,
  rubric: { contentPoints: ["Zimmer reservieren"] },
  points: 1,
  stimulus: null,
} satisfies ItemSnapshot;
const writable = () => ({ ok: true, run: { id: "sr1" }, response: { id: "ir1", itemSnapshot: SNAPSHOT, answer: structuredClone(h.answer) as ItemAnswer } });

let n = 0;
async function post(route: typeof turnPOST, path: "turn" | "close", body: unknown) {
  const token = `dialog-route-token-${++n}-${"x".repeat(20)}`;
  const res = await route(
    new NextRequest(`http://localhost/api/c/${token}/exam/dialog/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.8" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ token }) },
  );
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) as Record<string, unknown> };
}
const turn = (body: unknown) => post(turnPOST, "turn", body);
const close = (body: unknown) => post(closePOST, "close", body);

function noLeak(text: string, allowedLine?: string) {
  for (const line of LINES) if (line !== allowedLine) expect(text).not.toContain(line);
  for (const f of INTERNAL_FIELDS) expect(text).not.toContain(`"${f}"`);
  for (const w of ["bank/audio", "MATCH", "NO_ALT", "reason", "keine Zeit", "partner"]) expect(text).not.toContain(w);
}

beforeEach(() => {
  h.answer = {};
  h.checks = [];
  h.check = { ok: true };
});

describe("POST /exam/dialog/turn and /exam/dialog/close", () => {
  it("refuses a write on another item (ITEM_MISMATCH) and on a finished section, before touching the answer", async () => {
    h.check = { ok: false, code: "ITEM_MISMATCH" };
    const wrong = await turn({ sectionPosition: 5, sequence: 9, turn: 0 });
    expect([wrong.status, wrong.body.error]).toEqual([409, "ITEM_MISMATCH"]);
    expect(h.checks[0]).toEqual([5, 9]);
    h.check = { ok: false, code: "SECTION_EXPIRED" };
    const expired = await close({ sectionPosition: 5, sequence: 1, turn: 0 });
    expect([expired.status, expired.body.error]).toEqual([409, "SECTION_EXPIRED"]);
    h.check = { ok: false, code: "SECTION_MISMATCH" };
    expect((await turn({ sectionPosition: 4, sequence: 1, turn: 0 })).body.error).toBe("SECTION_MISMATCH");
    expect(h.answer).toEqual({});
  });

  it("walks a whole dialogue: turn 0, a typed close, turn 1 by the typed rule, three serves, the text fallback", async () => {
    h.check = writable();
    const t0 = await turn({ sectionPosition: 5, sequence: 1, turn: 0 });
    expect(t0.status).toBe(200);
    expect(t0.body).toEqual({ turn: 0, turns: 2, answerSeconds: 25, src: "https://store.example/signed?expires=1&sig=abc", text: null, servesLeft: 1 });
    noLeak(t0.text);

    h.check = writable();
    const early = await turn({ sectionPosition: 5, sequence: 1, turn: 1 });
    expect([early.status, early.body.error]).toEqual([409, "TURN_NOT_READY"]);
    expect(typeof early.body.message).toBe("string");
    expect(early.body.message).not.toContain("errors.");

    h.check = writable();
    const closed = await close({ sectionPosition: 5, sequence: 1, turn: 0, text: "Ja, aber ohne Frühstück, bitte." });
    expect([closed.status, closed.body]).toEqual([200, { closed: true, turn: 0 }]);
    noLeak(closed.text);

    const bodies: string[] = [];
    for (const failedLoad of [false, true, false, true]) {
      h.check = writable();
      const r = await turn({ sectionPosition: 5, sequence: 1, turn: 1, failedLoad });
      expect(r.status).toBe(200);
      bodies.push(r.text);
    }
    // The typed answer matched the alternative's rule; served twice, then nothing, then the alternative as text.
    expect(JSON.parse(bodies[2])).toMatchObject({ src: null, text: null, servesLeft: 0 });
    expect(JSON.parse(bodies[3])).toMatchObject({ src: null, text: KEY.turns[1].alt!.line.say, servesLeft: 0 });
    bodies.slice(0, 3).forEach((b) => noLeak(b));
    noLeak(bodies[3], KEY.turns[1].alt!.line.say);
    const stored = (h.answer as ItemAnswer).turns?.[1]?.partner;
    expect(stored).toMatchObject({ line: "ALT", reason: "MATCH", from: "TYPED", serves: 2, shownAsText: true });
  });

  it("refuses a turn outside the script and a close before the turn is served", async () => {
    h.check = writable();
    const out = await turn({ sectionPosition: 5, sequence: 1, turn: 7 });
    expect([out.status, out.body.error]).toEqual([409, "TURN_OUT_OF_RANGE"]);
    h.check = writable();
    const missing = await turn({ sectionPosition: 5, sequence: 1 });
    expect(missing.body.error).toBe("TURN_OUT_OF_RANGE");
    h.check = writable();
    const notServed = await close({ sectionPosition: 5, sequence: 1, turn: 0 });
    expect([notServed.status, notServed.body.error]).toEqual([409, "TURN_NOT_SERVED"]);
    noLeak(out.text);
    noLeak(notServed.text);
  });

  it("refuses an item that is no dialogue", async () => {
    h.check = { ...writable(), response: { id: "ir1", itemSnapshot: { ...SNAPSHOT, key: { kind: "NONE" }, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 } }, answer: {} } };
    const r = await turn({ sectionPosition: 5, sequence: 1, turn: 0 });
    expect([r.status, r.body.error]).toEqual([409, "NOT_A_DIALOG"]);
  });

  it("names every dialogue refusal in its own words in every candidate language, never the reload fallback", async () => {
    const { candidateMessages } = await import("@/i18n/candidate");
    const { DIALOG_ERROR_CODES } = await import("@/lib/exam/dialog-answer");
    for (const [locale, messages] of Object.entries(candidateMessages)) {
      const errors = messages.errors as Record<string, string>;
      for (const code of DIALOG_ERROR_CODES) {
        expect(errors[code], `${locale} ${code}`).toMatch(/\S/);
        expect(errors[code], `${locale} ${code}`).not.toBe(errors.ITEM_MISMATCH);
        expect(errors[code]).not.toContain("—");
      }
    }
  });
});
