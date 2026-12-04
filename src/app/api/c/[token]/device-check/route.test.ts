import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

/**
 * POST /device-check, the first check and a Teil exam's second-sitting check (plan 2026-12-04, P1.6), over a
 * stand-in database (every awaited chain resolves the next queued result, every call is recorded). The database
 * filters by time; the tests pin that the filter is asked for and what each answer leads to.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));

const h = vi.hoisted(() => ({
  ctx: { assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM" }, locale: "de" },
  attempt: {} as Record<string, unknown>,
  states: [] as unknown[],
  policy: null as unknown,
  deviceChecks: [] as string[],
}));
vi.mock("@/lib/candidate-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/candidate-api")>()),
  withSolution: (req: unknown, _p: unknown, handler: (r: unknown, c: unknown, s: unknown) => unknown) =>
    handler(req, h.ctx, {
      proctorPolicy: async () => h.policy,
      candidate: { loadState: async () => h.states.shift() ?? { step: "SECTION_INTRO" } },
    }),
}));
vi.mock("@/lib/candidate-context", () => ({
  currentAttempt: async () => ({ attempt: h.attempt, finished: false }),
  recordDeviceCheck: async (id: string) => {
    h.deviceChecks.push(id);
  },
}));

import { NextRequest } from "next/server";
import { policyFromPreset } from "@/lib/proctor/policy";
import { POST } from "./route";

const check = () => POST(new NextRequest("http://localhost/api/c/t/device-check", { method: "POST" }), { params: Promise.resolve({ token: "t".repeat(43) }) });
const wheres = () => fake.calls.filter(([m]) => m === "where").map(([, a]) => new PgDialect().sqlToQuery(a[0] as SQL));
const sets = () => fake.calls.filter(([m]) => m === "set").map(([, a]) => a[0] as Record<string, unknown>);

const FIRST = new Date("2026-12-04T08:00:00Z");
const SITTING_ONE_ENDED = new Date("2026-12-04T11:30:00Z");

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  h.attempt = { id: "att1", deviceCheckedAt: FIRST, secondSittingCheckedAt: null };
  h.states = [];
  h.policy = policyFromPreset("STRICT");
  h.deviceChecks = [];
});

describe("POST /device-check", () => {
  it("passes a first check on a session and any reference frame, as before, without reading the state first", async () => {
    h.attempt.deviceCheckedAt = null;
    h.states = [{ step: "SECTION_INTRO" }];
    fake.results = [[{ id: "session" }], [{ id: "ref" }]];
    const res = await check();
    expect(res.status).toBe(200);
    expect((await res.json()).step).toBe("SECTION_INTRO");
    expect(h.deviceChecks).toEqual(["att1"]);
    expect(sets()).toEqual([]);
    for (const w of wheres()) {
      expect(w.sql).not.toContain("captured_at");
      expect(w.sql).not.toContain("last_seen_at");
    }
  });

  it("refuses a second-sitting check with only the reference frame of sitting 1 (EVIDENCE_INVALID)", async () => {
    h.states = [{ step: "CHECK", teil: { sitting: 2 } }];
    // The end of sitting 1, a session seen since, and no reference frame taken after it.
    fake.results = [[{ at: SITTING_ONE_ENDED }], [{ id: "session" }], []];
    const res = await check();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("EVIDENCE_INVALID");
    const [ended, session, evidence] = wheres();
    expect(ended.sql).toBe('"section_runs"."attempt_id" = $1');
    expect(session.sql).toContain('"proctor_sessions"."last_seen_at" > $');
    expect(session.params).toContain(SITTING_ONE_ENDED.toISOString());
    expect(evidence.sql).toContain('"proctor_evidence"."trigger" = $');
    expect(evidence.sql).toContain('"proctor_evidence"."captured_at" > $');
    expect(evidence.params).toEqual(expect.arrayContaining(["att1", "REFERENCE", SITTING_ONE_ENDED.toISOString()]));
    expect(sets()).toEqual([]);
    expect(h.deviceChecks).toEqual([]);
  });

  it("refuses a second-sitting check without a session seen after sitting 1 (SESSION_INVALID)", async () => {
    h.states = [{ step: "CHECK", teil: { sitting: 2 } }];
    fake.results = [[{ at: SITTING_ONE_ENDED }], []];
    const res = await check();
    expect((await res.json()).error).toBe("SESSION_INVALID");
    expect(sets()).toEqual([]);
  });

  it("records the second check once on a new reference frame, and leaves the first check alone", async () => {
    h.states = [{ step: "CHECK", teil: { sitting: 2 } }, { step: "SECTION_INTRO", teil: { sitting: 2 } }];
    fake.results = [[{ at: SITTING_ONE_ENDED }], [{ id: "session" }], [{ id: "new-ref" }]];
    const res = await check();
    expect(res.status).toBe(200);
    expect((await res.json()).step).toBe("SECTION_INTRO");
    expect(sets()).toHaveLength(1);
    expect(sets()[0].secondSittingCheckedAt).toBeInstanceOf(Date);
    const update = wheres().at(-1)!;
    expect(update.sql).toContain('"attempts"."second_sitting_checked_at" is null');
    expect(update.params).toContain("att1");
    expect(h.deviceChecks).toEqual([]);
  });

  it("needs no frame for the second sitting when the exam is not proctored, and still records it", async () => {
    h.policy = policyFromPreset("OFF");
    h.states = [{ step: "CHECK", teil: { sitting: 2 } }];
    fake.results = [[{ at: SITTING_ONE_ENDED }]];
    expect((await check()).status).toBe(200);
    expect(sets()[0].secondSittingCheckedAt).toBeInstanceOf(Date);
  });

  it("treats a repeated check outside a second sitting as before (no time filter, the first check recorded)", async () => {
    h.states = [{ step: "CHECK", teil: { sitting: 1 } }];
    fake.results = [[{ id: "session" }], [{ id: "ref" }]];
    expect((await check()).status).toBe(200);
    expect(h.deviceChecks).toEqual(["att1"]);
    expect(wheres().some((w) => w.sql.includes("captured_at") || w.sql.includes("last_seen_at"))).toBe(false);
  });
});
