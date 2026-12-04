import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { auditLogs, itemResponses, items, stimuli, teilSets } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";

/**
 * The review actions against the recording fake database (src/server/create/test-fake-db.ts): every awaited query
 * takes the next queued result, every chained call is recorded, so a test pins which rows are read and written.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
const session = vi.hoisted(() => ({ user: null as unknown as SessionUser }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/server/session", async () => {
  const { authorize } = await import("@/lib/authorize");
  return {
    requireUser: async (capability?: Parameters<typeof authorize>[1]) => {
      if (capability) authorize(session.user, capability);
      return session.user;
    },
  };
});

import { markTeilSetFine, restoreTeilSet, retireTeilSet } from "./teil-actions";

const SET = "6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d";
const manager: SessionUser = { id: "u1", orgId: "o1", email: "m@x", name: "M", role: "MANAGER" };
const dialect = new PgDialect();

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
};

const run = async (action: (f: FormData) => Promise<void>, fields: Record<string, string>) => {
  try {
    await action(form(fields));
  } catch (e) {
    return (e as Error).message;
  }
  return "no redirect";
};

/** The update / insert chains in call order, each with its table and the values it wrote. */
function writes(): Array<{ kind: "update" | "insert"; table: unknown; values: Record<string, unknown> }> {
  const out: Array<{ kind: "update" | "insert"; table: unknown; values: Record<string, unknown> }> = [];
  for (const [op, args] of fake.calls) {
    if (op === "update" || op === "insert") out.push({ kind: op, table: args[0], values: {} });
    if ((op === "set" || op === "values") && out.length) out[out.length - 1].values = args[0] as Record<string, unknown>;
  }
  return out;
}
const updates = () => writes().filter((w) => w.kind === "update");
const whereSql = (n: number) => dialect.sqlToQuery(fake.calls.filter(([op]) => op === "where")[n][1][0] as never);

const row = (over: Record<string, unknown> = {}) => ({ id: SET, key: "ai/b1/sb2-x", version: 2, status: "APPROVED", verdict: null, ...over });

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  session.user = manager;
});

describe("retireTeilSet", () => {
  it("refuses without a reason: no write, back with ?error=reason", async () => {
    fake.results = [[row()], [row()]];
    expect(await run(retireTeilSet, { setId: SET, reason: " a " })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=reason`);
    expect(writes()).toEqual([]);
    expect(await run(retireTeilSet, { setId: SET, reason: "x".repeat(501) })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=reason`);
    expect(writes()).toEqual([]);
  });

  it("writes exactly one update, on teil_sets, never on items, stimuli or answers", async () => {
    fake.results = [[row()]];
    expect(await run(retireTeilSet, { setId: SET, reason: "Der Schlüssel zu Lücke 3 ist falsch." })).toBe(`REDIRECT /exam/bank/teil/${SET}?done=retired`);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].table).toBe(teilSets);
    expect(updates()[0].values).toMatchObject({ status: "RETIRED", reviewVerdict: "RETIRED", reviewedBy: "u1", reviewNote: "Der Schlüssel zu Lücke 3 ist falsch." });
    for (const table of [items, stimuli, itemResponses]) expect(writes().some((w) => w.table === table)).toBe(false);
    const audit = writes().find((w) => w.table === auditLogs);
    expect(audit?.values).toMatchObject({ action: "bank.teil.retire", subjectType: "teil_set", subjectId: SET });
    const update = whereSql(1);
    expect(update.sql).toContain('"teil_sets"."org_id" = $2');
    expect(update.params).toEqual([SET, "o1", "APPROVED"]);
  });

  it("refuses a set that is not APPROVED", async () => {
    fake.results = [[row({ status: "RETIRED", verdict: "RETIRED" })]];
    expect(await run(retireTeilSet, { setId: SET, reason: "nochmal" })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=state`);
    expect(writes()).toEqual([]);
  });
});

describe("markTeilSetFine", () => {
  it("marks an approved set fine with who, when and the note", async () => {
    fake.results = [[row()]];
    expect(await run(markTeilSetFine, { setId: SET, note: "passt" })).toBe(`REDIRECT /exam/bank/teil/${SET}?done=fine`);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].table).toBe(teilSets);
    expect(updates()[0].values).toMatchObject({ reviewVerdict: "FINE", reviewedBy: "u1", reviewNote: "passt" });
    expect(updates()[0].values).not.toHaveProperty("status");
    expect(writes().find((w) => w.table === auditLogs)?.values).toMatchObject({ action: "bank.teil.fine" });
  });

  it("stores no note as null", async () => {
    fake.results = [[row()]];
    await run(markTeilSetFine, { setId: SET });
    expect(updates()[0].values.reviewNote).toBeNull();
  });

  it("writes nothing on a retired set", async () => {
    fake.results = [[row({ status: "RETIRED", verdict: "RETIRED" })]];
    expect(await run(markTeilSetFine, { setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=state`);
    expect(writes()).toEqual([]);
  });
});

describe("restoreTeilSet", () => {
  it("brings back the newest version a teacher retired, unreviewed", async () => {
    fake.results = [[row({ status: "RETIRED", verdict: "RETIRED" })], []];
    expect(await run(restoreTeilSet, { setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?done=restored`);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].values).toMatchObject({ status: "APPROVED", reviewVerdict: null, reviewedBy: null, reviewNote: null });
    const newer = whereSql(1);
    expect(newer.sql).toContain('"teil_sets"."version" > $3');
    expect(newer.params).toEqual(["o1", "ai/b1/sb2-x", 2]);
  });

  it("writes nothing when a newer version of the key exists", async () => {
    fake.results = [[row({ status: "RETIRED", verdict: "RETIRED" })], [{ id: "newer" }]];
    expect(await run(restoreTeilSet, { setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=newer`);
    expect(writes()).toEqual([]);
  });

  it("writes nothing for a version an import replaced (retired, no teacher verdict)", async () => {
    fake.results = [[row({ status: "RETIRED", verdict: null })]];
    expect(await run(restoreTeilSet, { setId: SET })).toBe(`REDIRECT /exam/bank/teil/${SET}?error=state`);
    expect(writes()).toEqual([]);
  });
});

describe("every review action", () => {
  const actions: Array<[string, (f: FormData) => Promise<void>, Record<string, string>]> = [
    ["fine", markTeilSetFine, { setId: SET }],
    ["retire", retireTeilSet, { setId: SET, reason: "falsch" }],
    ["restore", restoreTeilSet, { setId: SET }],
  ];

  it.each(actions)("%s: a reviewer is forbidden and nothing is read", async (_name, action, fields) => {
    session.user = { ...manager, role: "REVIEWER" };
    expect(await run(action, fields)).toMatch(/missing capability: bank:approve/);
    expect(fake.calls).toEqual([]);
  });

  it.each(actions)("%s: another org's set is not found (back to the list, no write)", async (_name, action, fields) => {
    fake.results = [[]];
    expect(await run(action, fields)).toBe("REDIRECT /exam/bank/teil");
    expect(writes()).toEqual([]);
    const read = whereSql(0);
    expect(read.sql).toContain('"teil_sets"."org_id" = $2');
    expect(read.params).toEqual([SET, "o1"]);
  });

  it.each(actions)("%s: an id that is not a uuid goes back to the list", async (_name, action) => {
    expect(await run(action, { setId: "x", reason: "falsch" })).toBe("REDIRECT /exam/bank/teil");
    expect(fake.calls).toEqual([]);
  });
});
