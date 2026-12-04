import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil } from "@/lib/exam/teil/config";
import { freezeTeilPlacement } from "@/lib/exam/teil/placement";
import { computeTeilResult } from "@/lib/exam/teil/scoring";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { teilParts } from "@/lib/exam/teil/template";
import type { TeilLevel, TeilStockCount } from "@/lib/exam/teil/types";
import {
  apiKeyMatches,
  candidateLocaleOf,
  integrationPlacement,
  integrationTeil,
  integrationResultOf,
  integrationStatusOf,
  offeredApiKey,
  parseCandidateRequest,
  verifyWebhookSignature,
  webhookBackoffMs,
  webhookSignature,
} from "./integration";

const base = { externalId: "lead-1", firstName: " Ayşe ", lastName: "Yılmaz", email: "AYSE@Example.com" };

describe("parseCandidateRequest", () => {
  it("reads a claimed level as a verification of it", () => {
    const r = parseCandidateRequest({ ...base, claimedLevel: "B1", language: "de-DE" });
    expect(r).toEqual({
      ok: true,
      value: { externalId: "lead-1", fullName: "Ayşe Yılmaz", email: "ayse@example.com", locale: "de", mode: "verification", claimedLevel: "B1", expiresInDays: 14, examKey: "level-check:B1" },
    });
  });

  it("reads no claim as a placement test, and drops a claim sent with mode placement", () => {
    const a = parseCandidateRequest(base);
    const b = parseCandidateRequest({ ...base, mode: "placement", claimedLevel: "A2" });
    expect(a.ok && a.value.examKey).toBe("placement");
    expect(b.ok && b.value).toMatchObject({ mode: "placement", claimedLevel: null, examKey: "placement" });
  });

  it("refuses a verification without a claim, C2, a bad e-mail and a missing id", () => {
    expect(parseCandidateRequest({ ...base, mode: "verification" })).toMatchObject({ ok: false, errors: [{ field: "claimedLevel" }] });
    expect(parseCandidateRequest({ ...base, claimedLevel: "C2" }).ok).toBe(false);
    expect(parseCandidateRequest({ ...base, email: "nope" }).ok).toBe(false);
    expect(parseCandidateRequest({ ...base, externalId: "" }).ok).toBe(false);
    expect(parseCandidateRequest(null).ok).toBe(false);
  });

  it("takes a link lifetime of 1 to 60 days", () => {
    expect(parseCandidateRequest({ ...base, expiresInDays: 30 })).toMatchObject({ ok: true, value: { expiresInDays: 30 } });
    expect(parseCandidateRequest({ ...base, expiresInDays: 61 }).ok).toBe(false);
  });
});

describe("candidateLocaleOf", () => {
  it("maps known languages and falls back to English", () => {
    expect(candidateLocaleOf("TR")).toBe("tr");
    expect(candidateLocaleOf("ar_SA")).toBe("ar");
    expect(candidateLocaleOf("fr")).toBe("en");
    expect(candidateLocaleOf(undefined)).toBe("en");
  });
});

describe("API key", () => {
  it("matches only the configured key, whatever the lengths", () => {
    expect(apiKeyMatches("k-123", "k-123")).toBe(true);
    expect(apiKeyMatches("k-12", "k-123")).toBe(false);
    expect(apiKeyMatches("k-123", undefined)).toBe(false);
    expect(apiKeyMatches(null, "k-123")).toBe(false);
    expect(apiKeyMatches("", "")).toBe(false);
  });

  it("reads Bearer and X-Api-Key", () => {
    expect(offeredApiKey(new Headers({ authorization: "Bearer abc" }))).toBe("abc");
    expect(offeredApiKey(new Headers({ "x-api-key": "xyz" }))).toBe("xyz");
    expect(offeredApiKey(new Headers())).toBeNull();
  });
});

describe("integrationStatusOf", () => {
  const now = new Date("2026-12-03T10:00:00Z");
  const later = new Date("2026-12-10T10:00:00Z");
  const t = new Date("2026-12-02T10:00:00Z");
  it("walks invited, started, submitted, graded, reviewed", () => {
    expect(integrationStatusOf({ linkStatus: "NOT_STARTED", linkExpiresAt: later, attempt: null, resultStatus: null, now })).toBe("invited");
    expect(integrationStatusOf({ linkStatus: "IN_PROGRESS", linkExpiresAt: later, attempt: { startedAt: t, completedAt: null, terminatedAt: null }, resultStatus: "IN_PROGRESS", now })).toBe("started");
    const done = { startedAt: t, completedAt: t, terminatedAt: null };
    expect(integrationStatusOf({ linkStatus: "COMPLETED", linkExpiresAt: later, attempt: done, resultStatus: "AWAITING_GRADING", now })).toBe("submitted");
    expect(integrationStatusOf({ linkStatus: "COMPLETED", linkExpiresAt: later, attempt: done, resultStatus: "AWAITING_REVIEW", now })).toBe("graded");
    expect(integrationStatusOf({ linkStatus: "COMPLETED", linkExpiresAt: later, attempt: done, resultStatus: "FINAL", now })).toBe("reviewed");
  });

  it("calls an unstarted link past its date expired, a started one not", () => {
    expect(integrationStatusOf({ linkStatus: "NOT_STARTED", linkExpiresAt: t, attempt: null, resultStatus: null, now })).toBe("expired");
    expect(integrationStatusOf({ linkStatus: "EXPIRED", linkExpiresAt: t, attempt: null, resultStatus: null, now })).toBe("expired");
    expect(integrationStatusOf({ linkStatus: "EXPIRED", linkExpiresAt: t, attempt: { startedAt: t, completedAt: null, terminatedAt: null }, resultStatus: null, now })).toBe("started");
  });
});

describe("integrationResultOf", () => {
  const verification = {
    skills: {
      READING: { level: "B1", decider: "ENGINE", pending: false, insufficient: false, verdict: "PASS" },
      SPEAKING: { level: "A2", decider: "AI", pending: false, insufficient: false, verdict: "FAIL" },
      WRITING: { level: "B1", decider: "AI", pending: false, insufficient: false, verdict: "SPLIT" },
    },
    overall: "B1",
    pooled: null,
    status: "READY",
    verification: { claimed: "B1", outcome: "FAIL", reasons: [] },
  } as unknown as ComputedResult;

  it("gives a verification reached flags and no letters", () => {
    const r = integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", result: { status: "AWAITING_REVIEW", computed: verification, finalOverall: null, finalOutcome: null, finalSkills: null } });
    expect(r).toEqual({
      mode: "verification",
      claimedLevel: "B1",
      final: false,
      level: null,
      sublevel: null,
      outcome: "FAIL",
      reached: false,
      skills: {
        READING: { level: null, reached: true, verdict: "PASS" },
        SPEAKING: { level: null, reached: false, verdict: "FAIL" },
        WRITING: { level: null, reached: null, verdict: "SPLIT" },
      },
    });
  });

  it("reads the teacher's outcome once final", () => {
    const r = integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", result: { status: "FINAL", computed: verification, finalOverall: "B1", finalOutcome: "PASS", finalSkills: null } });
    expect(r).toMatchObject({ final: true, outcome: "PASS", reached: true });
  });

  it("gives a placement its level, sublevel and the teacher's skill levels once final", () => {
    const placement = {
      skills: { GRAMMAR: { level: "B1", decider: "ENGINE", pending: false, insufficient: false }, WRITING: { level: "A2", decider: "AI", pending: false, insufficient: false } },
      overall: "B1",
      pooled: null,
      status: "READY",
      verification: null,
      placement: { sublevel: "B1.1", borderline: false, reasons: [], recommended: null },
    } as unknown as ComputedResult;
    const draft = integrationResultOf({ mode: "PLACEMENT", claimedLevel: null, result: { status: "AWAITING_REVIEW", computed: placement, finalOverall: null, finalOutcome: null, finalSkills: null } });
    expect(draft).toMatchObject({ mode: "placement", level: "B1", sublevel: "B1.1", final: false, skills: { WRITING: { level: "A2" } } });
    const final = integrationResultOf({ mode: "PLACEMENT", claimedLevel: null, result: { status: "FINAL", computed: placement, finalOverall: "B2", finalOutcome: null, finalSkills: { WRITING: { level: "B1" } } } });
    expect(final).toMatchObject({ final: true, level: "B2", skills: { WRITING: { level: "B1" }, GRAMMAR: { level: "B1" } } });
  });

  it("is null before the exam produced anything", () => {
    expect(integrationResultOf({ mode: "PLACEMENT", claimedLevel: null, result: null })).toBeNull();
  });

  /**
   * The CRM reads these bodies today (docs/INTEGRATION.md): an old-engine result must keep every byte, so no new key
   * (not even `"scores": null`) appears on it. Pinned from the code before the Teil fields existed.
   */
  it("keeps every byte of an old-engine result: verification, placement and course test", () => {
    const placement = {
      skills: { GRAMMAR: { level: "B1", decider: "ENGINE", pending: false, insufficient: false }, WRITING: { level: "A2", decider: "AI", pending: false, insufficient: false } },
      overall: "B1",
      pooled: null,
      status: "READY",
      verification: null,
      placement: { sublevel: "B1.1", borderline: false, reasons: [], recommended: null },
      teil: null,
    } as unknown as ComputedResult;
    const course = {
      skills: { READING: { level: null, decider: "ENGINE", pending: false, insufficient: false } },
      overall: null,
      pooled: null,
      status: "AWAITING_REVIEW",
      verification: null,
      course: { key: "B1", form: "A", total: 50, max: 74 },
    } as unknown as ComputedResult;
    const bodies = [
      integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", result: { status: "AWAITING_REVIEW", computed: verification, finalOverall: null, finalOutcome: null, finalSkills: null } }),
      integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", result: { status: "FINAL", computed: verification, finalOverall: "B1", finalOutcome: "PASS", finalSkills: null } }),
      integrationResultOf({ mode: "PLACEMENT", claimedLevel: null, result: { status: "FINAL", computed: placement, finalOverall: "B2", finalOutcome: null, finalSkills: { WRITING: { level: "B1" } } } }),
      integrationResultOf({ mode: "COURSE_TEST", claimedLevel: null, result: { status: "AWAITING_REVIEW", computed: course, finalOverall: null, finalOutcome: null, finalSkills: null } }),
    ].map((b) => JSON.stringify(b));
    expect(bodies).toEqual([
      '{"mode":"verification","claimedLevel":"B1","final":false,"level":null,"sublevel":null,"outcome":"FAIL","reached":false,"skills":{"READING":{"level":null,"reached":true,"verdict":"PASS"},"SPEAKING":{"level":null,"reached":false,"verdict":"FAIL"},"WRITING":{"level":null,"reached":null,"verdict":"SPLIT"}}}',
      '{"mode":"verification","claimedLevel":"B1","final":true,"level":null,"sublevel":null,"outcome":"PASS","reached":true,"skills":{"READING":{"level":null,"reached":true,"verdict":"PASS"},"SPEAKING":{"level":null,"reached":false,"verdict":"FAIL"},"WRITING":{"level":null,"reached":null,"verdict":"SPLIT"}}}',
      '{"mode":"placement","claimedLevel":null,"final":true,"level":"B2","sublevel":"B1.1","outcome":null,"reached":null,"skills":{"GRAMMAR":{"level":"B1","reached":null,"verdict":null},"WRITING":{"level":"B1","reached":null,"verdict":null}}}',
      '{"mode":"course","claimedLevel":null,"final":false,"level":null,"sublevel":null,"outcome":null,"reached":null,"skills":{"READING":{"level":null,"reached":null,"verdict":null}}}',
    ]);
  });
});

describe("integrationResultOf: a Teil exam (plan 2026-12-04, P6.5)", () => {
  /** A result computed by the 200-point rule: invented tallies, one part per module. */
  const teilComputed = (over: Partial<Parameters<typeof computeTeilResult>[0]> = {}, status = "AWAITING_REVIEW"): ComputedResult => {
    const part = (skill: "L" | "SB" | "H" | "W" | "S", points: number | null, max: number) => ({
      part: `${skill}1`,
      skill,
      kind: skill === "W" || skill === "S" ? ("PRODUCTIVE" as const) : ("OBJECTIVE" as const),
      deferred: false,
      served: true,
      right: points ?? 0,
      wrong: 0,
      blank: 0,
      units: max,
      points,
      max,
      unmatchedShort: 0,
    });
    const teil = computeTeilResult({
      purpose: "VERIFICATION",
      level: "B1",
      modules: ["L", "SB", "H", "W", "S"],
      states: { L: "SAT", SB: "SAT", H: "SAT", W: "SAT", S: "SAT" },
      // The JSON's B1 example: L 20/30, H 24/30, SB 18/24, W 38/50, S 34/50 -> 145.67 of 200, passed.
      parts: [part("L", 20, 30), part("SB", 18, 24), part("H", 24, 30), part("W", 38, 50), part("S", 34, 50)],
      close: null,
      ended: true,
      ...over,
    });
    return { skills: {}, overall: null, pooled: null, status, verification: null, teil } as unknown as ComputedResult;
  };
  const of = (computed: ComputedResult, final: { status?: string; finalOutcome?: string | null } = {}) =>
    integrationResultOf({
      mode: "LEVEL_VERIFICATION",
      claimedLevel: "B1",
      result: { status: final.status ?? "AWAITING_REVIEW", computed, finalOverall: null, finalOutcome: final.finalOutcome ?? null, finalSkills: null },
    });

  it("gives the 200-point scores, floored to one decimal, the outcome and each module's minimum", () => {
    const r = of(teilComputed());
    expect(r).toEqual({
      mode: "verification",
      claimedLevel: "B1",
      final: false,
      level: null,
      sublevel: null,
      outcome: "PASS",
      reached: true,
      skills: {
        READING: { level: null, reached: true, verdict: "PASS" },
        GRAMMAR: { level: null, reached: true, verdict: "PASS" },
        LISTENING: { level: null, reached: true, verdict: "PASS" },
        WRITING: { level: null, reached: true, verdict: "PASS" },
        SPEAKING: { level: null, reached: true, verdict: "PASS" },
      },
      scores: {
        total: 145.6,
        max: 200,
        band: "BESTANDEN",
        skills: {
          READING: { points: 26.6, max: 40, minimum: 24, reached: true },
          GRAMMAR: { points: 15, max: 20, minimum: 10, reached: true },
          LISTENING: { points: 32, max: 40, minimum: 24, reached: true },
          WRITING: { points: 38, max: 50, minimum: 30, reached: true },
          SPEAKING: { points: 34, max: 50, minimum: 30, reached: true },
        },
      },
    });
  });

  it("a module below its minimum fails the exam and its skill", () => {
    const failed = computeTeilResult({
      purpose: "VERIFICATION",
      level: "B1",
      modules: ["L", "S"],
      states: { L: "SAT", S: "SAT" },
      parts: [
        { part: "L1", skill: "L", kind: "OBJECTIVE", deferred: false, served: true, right: 30, wrong: 0, blank: 0, units: 30, points: 30, max: 30, unmatchedShort: 0 },
        { part: "S1", skill: "S", kind: "PRODUCTIVE", deferred: false, served: true, right: 0, wrong: 0, blank: 0, units: 1, points: 29, max: 50, unmatchedShort: 0 },
      ],
      close: null,
      ended: true,
    });
    const body = of({ ...teilComputed(), teil: failed } as ComputedResult);
    expect(body).toMatchObject({ outcome: "FAIL", reached: false, skills: { READING: { reached: true, verdict: "PASS" }, SPEAKING: { reached: false, verdict: "FAIL" } } });
    expect(body?.scores).toMatchObject({ total: 69, max: 90, band: null, skills: { SPEAKING: { points: 29, minimum: 30, reached: false } } });
    expect(Object.keys(body!.skills)).toEqual(["READING", "SPEAKING"]);
  });

  it("an open result (a module never sat) is INCONCLUSIVE: the teacher closes it", () => {
    const open = teilComputed({ states: { L: "SAT", SB: "SAT", H: "SAT", W: "NOT_SAT", S: "NOT_SAT" } });
    const body = of(open);
    expect(body).toMatchObject({ outcome: "INCONCLUSIVE", reached: null, skills: { WRITING: { reached: null, verdict: null }, SPEAKING: { reached: null, verdict: null } } });
    // The modules sat still carry their points; the maximum counts only those.
    expect(body?.scores).toMatchObject({ max: 100, band: null });
    expect(Object.keys(body!.scores!.skills)).toEqual(["READING", "GRAMMAR", "LISTENING"]);
  });

  it("while writing or speaking waits for its bands: no outcome and no scores yet", () => {
    const waiting = computeTeilResult(pendingInput());
    expect(waiting.pending).toBe(true);
    const body = of({ ...teilComputed(), teil: waiting } as ComputedResult);
    expect(body).toMatchObject({ outcome: null, reached: null, scores: null, skills: { READING: { reached: true, verdict: "PASS" }, WRITING: { reached: null, verdict: null } } });
  });

  it("reads the teacher's outcome once final", () => {
    expect(of(teilComputed(), { status: "FINAL", finalOutcome: "PASS" })).toMatchObject({ final: true, outcome: "PASS", reached: true });
    expect(of(teilComputed(), { status: "FINAL", finalOutcome: "FAIL" })).toMatchObject({ final: true, outcome: "FAIL", reached: false });
  });

  it("an Abschlusstest reads as a course result with the same Teil fields", () => {
    const r = integrationResultOf({ mode: "COURSE_TEST", claimedLevel: null, result: { status: "AWAITING_REVIEW", computed: teilComputed({ purpose: "FINAL" }), finalOverall: null, finalOutcome: null, finalSkills: null } });
    expect(r).toMatchObject({ mode: "course", level: null, outcome: "PASS", reached: true, scores: { total: 145.6, band: "BESTANDEN" } });
  });

  it("an old result next to a Teil one has no scores key at all", () => {
    const oldComputed = { skills: { READING: { level: "B1", verdict: "PASS" } }, overall: "B1", pooled: null, status: "READY", verification: { claimed: "B1", outcome: "PASS", reasons: [] } } as unknown as ComputedResult;
    const old = integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", result: { status: "AWAITING_REVIEW", computed: oldComputed, finalOverall: null, finalOutcome: null, finalSkills: null } });
    expect(old && "scores" in old).toBe(false);
    expect("scores" in of(teilComputed())!).toBe(true);
  });
});

describe("integrationTeil: which exam a CRM verification gets", () => {
  /** A set for every non-deferred component of every part of the level. */
  const full = (level: TeilLevel): TeilStockCount[] =>
    teilParts(level).flatMap((p) => p.components.filter((c) => c.format !== "DIALOG").map((c) => ({ level, part: p.id, format: c.format, sets: 1, bySource: { OFFICIAL: 1 } })));
  const req = (claimedLevel: "A1" | "B1" | "C1" | null, mode: "verification" | "placement" = "verification") => ({ mode, claimedLevel });

  it("a fully stocked level: the Teil exam with all five modules, its unstocked dialogue parts deferred (D10)", () => {
    const teil = integrationTeil(req("B1"), teilLevelsStock(full("B1")));
    expect(teil).toEqual(freezeTeil("VERIFICATION", "B1", ["L", "SB", "H", "W", "S"], { defer: ["S3", "S4"] }));
    const withDialogue = [...full("B1"), ...["S3", "S4"].map((part) => ({ level: "B1" as const, part, format: "DIALOG" as const, sets: 1, bySource: { AI: 1 } }))];
    expect(integrationTeil(req("B1"), teilLevelsStock(withDialogue))).toEqual(freezeTeil("VERIFICATION", "B1", ["L", "SB", "H", "W", "S"]));
  });

  it("a level with one module unstocked, an empty bank and a placement test: today's exam", () => {
    const partly = full("B1").filter((c) => c.part !== "H2");
    expect(integrationTeil(req("B1"), teilLevelsStock(partly))).toBeNull();
    expect(integrationTeil(req("C1"), teilLevelsStock([]))).toBeNull();
    expect(integrationTeil(req(null, "placement"), teilLevelsStock(full("B1")))).toBeNull();
    expect(integrationTeil(req("A1"), teilLevelsStock(full("B1")))).toBeNull();
  });
});

describe("integrationPlacement: which placement a CRM placement gets (plan 2026-12-04-teil-placement, P3)", () => {
  /** One servable set for every component of the 25 placement parts. */
  const placementStock = (): TeilStockCount[] => freezeTeilPlacement().parts.flatMap((p) => p.components.map((c) => ({ level: p.level, part: p.id, format: c.format, sets: 1, bySource: { OFFICIAL: 1 } })));
  const req = (mode: "verification" | "placement") => ({ mode });
  afterEach(() => vi.unstubAllEnvs());

  it("with the switch on and every placement part stocked: the frozen placement parts, no teacher to choose the previous test", () => {
    vi.stubEnv("TEIL_PLACEMENT", "on");
    expect(integrationPlacement(req("placement"), placementStock())).toEqual(freezeTeilPlacement());
  });

  it("the switch off, a missing part or a verification: today's exam", () => {
    vi.stubEnv("TEIL_PLACEMENT", undefined);
    expect(integrationPlacement(req("placement"), placementStock())).toBeNull();
    vi.stubEnv("TEIL_PLACEMENT", "on");
    expect(integrationPlacement(req("placement"), placementStock().filter((c) => !(c.level === "A2" && c.part === "H2")))).toBeNull();
    expect(integrationPlacement(req("placement"), [])).toBeNull();
    expect(integrationPlacement(req("verification"), placementStock())).toBeNull();
  });
});

/** Every module sat, the writing task still without bands. */
function pendingInput(): Parameters<typeof computeTeilResult>[0] {
  return {
    purpose: "VERIFICATION",
    level: "B1",
    modules: ["L", "W"],
    states: { L: "SAT", W: "SAT" },
    parts: [
      { part: "L1", skill: "L", kind: "OBJECTIVE", deferred: false, served: true, right: 20, wrong: 0, blank: 0, units: 30, points: 20, max: 30, unmatchedShort: 0 },
      { part: "W1", skill: "W", kind: "PRODUCTIVE", deferred: false, served: true, right: 0, wrong: 0, blank: 0, units: 1, points: null, max: 50, unmatchedShort: 0 },
    ],
    close: null,
    ended: true,
  };
}

describe("webhook signature", () => {
  it("verifies its own signature within five minutes and nothing else", () => {
    const body = JSON.stringify({ a: 1 });
    const header = webhookSignature("s3cret", body, 1_700_000_000);
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(verifyWebhookSignature("s3cret", body, header, 1_700_000_100)).toBe(true);
    expect(verifyWebhookSignature("s3cret", body, header, 1_700_000_400)).toBe(false);
    expect(verifyWebhookSignature("other", body, header, 1_700_000_100)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body + " ", header, 1_700_000_100)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, null, 1_700_000_100)).toBe(false);
  });

  it("backs off 1, 2, 4 minutes up to six hours", () => {
    expect([1, 2, 3].map(webhookBackoffMs)).toEqual([60_000, 120_000, 240_000]);
    expect(webhookBackoffMs(20)).toBe(360 * 60_000);
  });
});
