import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { freezeTeil } from "@/lib/exam/teil/config";

/**
 * Closing Teil attempts abandoned between modules (plan 2026-12-04, P1.7), over a stand-in database: every awaited
 * chain resolves the next queued result, every call is recorded. finishAttempt is stubbed; the tests pin which
 * attempts it is called for and what the sweep asks the database.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));

const finished = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/exam-flow", () => ({
  closeSectionRun: async () => undefined,
  finishAttempt: async (id: string) => {
    finished.push(id);
  },
}));
vi.mock("@/lib/exam-results", () => ({ reopenGradingForMedia: async () => undefined }));
vi.mock("@/lib/queue", () => ({ enqueueTranscription: async () => true }));
vi.mock("@/lib/storage", () => ({ getStorage: () => ({}) }));

import { ABANDONED_TEIL_AFTER_MS, closeAbandonedTeilAttempts, isAbandonedTeilAttempt, type TeilAttemptCandidate } from "./close-expired";

const NOW = new Date("2026-12-20T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const HOUR = 60 * 60_000;
const teil = (() => {
  const t = freezeTeil("VERIFICATION", "B2", ["L", "SB", "H", "W", "S"]);
  return { purpose: t.purpose, level: t.level, modules: t.modules, parts: t.parts, sittings: t.sittings };
})();

/** A B2 attempt whose first sitting ended two hours ago, link expired an hour ago: abandoned. */
const candidate = (over: Partial<TeilAttemptCandidate> = {}): TeilAttemptCandidate => ({
  teil,
  startedAt: ago(5 * HOUR),
  completedAt: null,
  terminatedAt: null,
  expiresAt: ago(HOUR),
  runs: [
    { startedAt: ago(5 * HOUR), submittedAt: ago(4 * HOUR) },
    { startedAt: ago(4 * HOUR), submittedAt: ago(3 * HOUR) },
    { startedAt: ago(3 * HOUR), submittedAt: ago(2 * HOUR) },
  ],
  ...over,
});

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  finished.length = 0;
});

describe("isAbandonedTeilAttempt", () => {
  it("is true for a started Teil attempt past its link's last day, quiet for an hour, nothing running", () => {
    expect(isAbandonedTeilAttempt(candidate(), NOW)).toBe(true);
  });

  it("is false when any one condition fails", () => {
    const blocked: Array<[string, TeilAttemptCandidate]> = [
      ["an old-engine snapshot (no teil)", candidate({ teil: undefined })],
      ["a published template's teil (nulls)", candidate({ teil: { purpose: "VERIFICATION", level: null, modules: null, parts: null, sittings: null } })],
      ["never started", candidate({ startedAt: null, runs: [] })],
      ["already finished", candidate({ completedAt: ago(HOUR) })],
      ["ended by a rule", candidate({ terminatedAt: ago(HOUR) })],
      ["link still open", candidate({ expiresAt: new Date(NOW.getTime() + HOUR) })],
      ["link expiring this instant", candidate({ expiresAt: NOW })],
      ["a module running", candidate({ runs: [...candidate().runs, { startedAt: ago(HOUR), submittedAt: null }] })],
      ["a module handed in 59 minutes ago", candidate({ runs: [...candidate().runs, { startedAt: ago(2 * HOUR), submittedAt: ago(59 * 60_000) }] })],
      ["started 30 minutes ago with nothing handed in", candidate({ startedAt: ago(30 * 60_000), runs: [] })],
    ];
    for (const [label, c] of blocked) expect([label, isAbandonedTeilAttempt(c, NOW)]).toEqual([label, false]);
  });

  it("closes exactly an hour after the last hand-in", () => {
    const runs = [{ startedAt: ago(2 * HOUR), submittedAt: ago(ABANDONED_TEIL_AFTER_MS) }];
    expect(isAbandonedTeilAttempt(candidate({ runs }), NOW)).toBe(true);
  });
});

describe("closeAbandonedTeilAttempts", () => {
  const row = (id: string, over: Partial<TeilAttemptCandidate> = {}) => {
    const { runs: _runs, ...rest } = candidate(over);
    void _runs;
    return { id, ...rest };
  };

  it("finishes the abandoned Teil attempts only, and asks only for Teil attempts past their link with nothing running", async () => {
    fake.results = [
      [row("abandoned"), row("old-engine", { teil: null }), row("as-text", { teil: JSON.stringify(teil) }), row("recent")],
      [
        ...candidate().runs.map((r) => ({ attemptId: "abandoned", ...r })),
        ...candidate().runs.map((r) => ({ attemptId: "as-text", ...r })),
        { attemptId: "recent", startedAt: ago(HOUR), submittedAt: ago(10 * 60_000) },
      ],
    ];
    expect(await closeAbandonedTeilAttempts(NOW, 50)).toEqual({ scanned: 4, closed: 2 });
    expect(finished).toEqual(["abandoned", "as-text"]);

    const [main] = fake.calls.filter(([m]) => m === "where").map(([, a]) => new PgDialect().sqlToQuery(a[0] as SQL));
    expect(main.sql).toContain(`"exam_assessments"."blueprint_snapshot" #>> '{teil,level}' is not null`);
    expect(main.sql).toContain('"attempts"."started_at" is not null');
    expect(main.sql).toContain('"attempts"."completed_at" is null');
    expect(main.sql).toContain('"attempts"."terminated_at" is null');
    expect(main.sql).toContain('"assessment_links"."expires_at" < $');
    expect(main.sql).toContain('not exists (select 1 from "section_runs" where "section_runs"."attempt_id" = "attempts"."id" and "section_runs"."started_at" is not null and "section_runs"."submitted_at" is null)');
    expect(main.sql).toContain('coalesce((select max("section_runs"."submitted_at") from "section_runs" where "section_runs"."attempt_id" = "attempts"."id"), "attempts"."started_at") < $');
    expect(main.params).toContain(ago(HOUR).toISOString());
    expect(fake.calls.some(([m, a]) => m === "limit" && a[0] === 50)).toBe(true);
  });

  it("asks for no runs and closes nothing when no attempt qualifies", async () => {
    fake.results = [[]];
    expect(await closeAbandonedTeilAttempts(NOW)).toEqual({ scanned: 0, closed: 0 });
    expect(fake.calls.filter(([m]) => m === "where")).toHaveLength(1);
    expect(finished).toEqual([]);
  });
});
