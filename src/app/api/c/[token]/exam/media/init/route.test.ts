import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemAnswer, ItemSnapshot } from "@/lib/exam/types";

/**
 * Opening a recording (plan 2026-12-04 step 6, P1.3): a dialogue turn takes one audio-only take once its line is
 * served and while it is open; a monologue works as before. The token, the section check, the media rows and the
 * storage are stubbed; the route's own decisions are under test. Invented content.
 */
const h = vi.hoisted(() => ({
  check: null as unknown,
  takes: new Map<string, number>(),
  takeCalls: [] as unknown[][],
  created: [] as Array<{ mime: string; opts: unknown }>,
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/candidate-context", () => ({
  resolveToken: async () => ({
    ok: true,
    ctx: {
      link: { id: "l1", status: "IN_PROGRESS", expiresAt: new Date("2027-01-01T00:00:00Z"), notBefore: null, firstSeenIp: null },
      assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM" },
      candidate: { id: "c1", fullName: "Test", email: null, phone: null, location: null },
      orgName: "Org",
      locale: "en",
    },
  }),
  recordFirstSeen: async () => undefined,
}));
vi.mock("@/lib/exam-flow", () => ({ loadExamContext: async (ctx: unknown) => ctx, checkWrite: async () => h.check }));
vi.mock("@/lib/candidate-media", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/candidate-media")>()),
  takeCount: async (...args: [string, number?]) => {
    h.takeCalls.push(args);
    return h.takes.get(args[1] === undefined ? "all" : `turn${args[1]}`) ?? 0;
  },
  createMediaAsset: async (_ctx: unknown, _run: unknown, _response: unknown, mime: string, opts: unknown = {}) => {
    h.created.push({ mime, opts });
    return { id: "m-new", storageKey: "media/o1/a1/sr1/m-new.webm", uploadId: "u1" };
  },
}));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({ minPartBytes: 1, signPartUrls: async (_k: string, _u: string, parts: number[]) => parts.map((partNumber) => ({ partNumber, url: `/part/${partNumber}`, proxy: true })) }),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

const served = { line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "2026-12-04T10:00:00.000Z", serves: 1 } as const;
const dialogue = {
  id: "i1",
  section: "SPEAKING",
  level: "A2",
  difficulty: 0,
  type: "SPEAKING_PROMPT",
  skillTag: "speaking.dialogue",
  stimulusId: null,
  orderInStimulus: 0,
  prompt: "Sprechen Sie mit Tom.",
  content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 75, maxTakes: 1, dialog: { partner: "Tom", turns: [{ answerSeconds: 25 }, { answerSeconds: 25 }, { answerSeconds: 25 }] } },
  key: {
    kind: "DIALOG",
    voice: "A",
    turns: [{ line: { say: "Hallo Tom hier, wie geht es?" } }, { line: { say: "Und was machst du morgen?" } }, { line: { say: "Gut, bis morgen dann." } }],
  },
  rubric: null,
  points: 1,
  stimulus: null,
} satisfies ItemSnapshot;
const monologue = { ...dialogue, key: { kind: "NONE" }, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 2 } } satisfies ItemSnapshot;
const writable = (answer: ItemAnswer, itemSnapshot: ItemSnapshot = dialogue) => ({ ok: true, run: { id: "sr1", attemptId: "at1" }, response: { id: "ir1", itemSnapshot, answer } });

let n = 0;
async function init(body: unknown) {
  const token = `media-init-token-${++n}-${"x".repeat(20)}`;
  const res = await POST(
    new NextRequest(`http://localhost/api/c/${token}/exam/media/init`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.7" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ token }) },
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  h.takes = new Map();
  h.takeCalls = [];
  h.created = [];
});

describe("POST /exam/media/init for a dialogue turn", () => {
  it("opens an audio take for a served, open turn, tagged with its turn", async () => {
    h.check = writable({ turns: [{ partner: served }] });
    const res = await init({ sectionPosition: 5, sequence: 1, turn: 0 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ uploadRef: "m-new", mime: "audio/webm" });
    expect(h.created).toEqual([{ mime: "audio/webm", opts: { dialogTurn: 0 } }]);
    expect(h.takeCalls).toEqual([["ir1", 0]]);
  });

  it("refuses a second take on the same turn and accepts the next turn", async () => {
    h.takes.set("turn0", 1);
    h.check = writable({ turns: [{ partner: served }] });
    const second = await init({ sectionPosition: 5, sequence: 1, turn: 0, mime: "audio/webm;codecs=opus" });
    expect([second.status, second.body.error]).toEqual([409, "TAKES_EXHAUSTED"]);
    h.check = writable({ turns: [{ partner: served, mediaAssetId: "m0" }, { partner: served }] });
    const next = await init({ sectionPosition: 5, sequence: 1, turn: 1, mime: "audio/webm;codecs=opus" });
    expect(next.status).toBe(200);
    expect(h.created).toEqual([{ mime: "audio/webm;codecs=opus", opts: { dialogTurn: 1 } }]);
  });

  it("refuses a turn not served, a closed turn, a turn outside the script and a video", async () => {
    h.check = writable({ turns: [{ partner: served }] });
    expect((await init({ sectionPosition: 5, sequence: 1, turn: 1 })).body.error).toBe("TURN_NOT_SERVED");
    expect((await init({ sectionPosition: 5, sequence: 1, turn: 3 })).body.error).toBe("TURN_OUT_OF_RANGE");
    expect((await init({ sectionPosition: 5, sequence: 1 })).body.error).toBe("TURN_OUT_OF_RANGE");
    expect((await init({ sectionPosition: 5, sequence: 1, turn: 0, mime: "video/webm" })).body.error).toBe("NOT_AUDIO");
    for (const closed of [{ mediaAssetId: "m0" }, { text: "Hallo" }, { closedEmpty: true }]) {
      h.check = writable({ turns: [{ partner: served, ...closed }] });
      const res = await init({ sectionPosition: 5, sequence: 1, turn: 0 });
      expect([res.status, res.body.error]).toEqual([409, "TURN_HAS_RECORDING"]);
    }
    expect(h.created).toEqual([]);
  });
});

describe("POST /exam/media/init for any other speaking task", () => {
  it("is unchanged: video by default, the item's takes, no turn", async () => {
    h.check = writable({}, monologue);
    const res = await init({ sectionPosition: 5, sequence: 1, turn: 2 });
    expect(res.body).toMatchObject({ uploadRef: "m-new", mime: "video/webm" });
    expect(h.created).toEqual([{ mime: "video/webm", opts: {} }]);
    expect(h.takeCalls).toEqual([["ir1"]]);
    h.takes.set("all", 2);
    expect((await init({ sectionPosition: 5, sequence: 1 })).body.error).toBe("TAKES_EXHAUSTED");
  });
});
