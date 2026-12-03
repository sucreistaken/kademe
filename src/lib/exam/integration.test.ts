import { describe, expect, it } from "vitest";
import type { ComputedResult } from "@/lib/exam/result";
import {
  apiKeyMatches,
  candidateLocaleOf,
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
});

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
