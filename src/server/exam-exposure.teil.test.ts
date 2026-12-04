import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName, type SQL } from "drizzle-orm";
import { teilSets } from "@/db/schema";

/**
 * teilSetsSeenBy over a stand-in database (every awaited chain resolves the next queued result, every call is
 * recorded): which rows the query asks for, and how the answer is folded into set key -> latest serve time.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));

import { teilSetsSeenBy } from "./exam-exposure";

const whereOf = () => {
  const w = fake.calls.filter(([m]) => m === "where").map(([, a]) => new PgDialect().sqlToQuery(a[0] as SQL));
  expect(w).toHaveLength(1);
  return w[0];
};

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
});

describe("teilSetsSeenBy", () => {
  it("matches the email in any case, leaves this assessment out and joins the items to their Teil sets", async () => {
    fake.results = [[]];
    await teilSetsSeenBy("o1", "Ayse@Ornek.com", "a1");
    const w = whereOf();
    expect(w.sql).toContain('lower("candidates"."email") = lower($');
    expect(w.sql).toContain('"assessments"."id" <> $');
    expect(w.params).toEqual(expect.arrayContaining(["o1", "Ayse@Ornek.com", "a1"]));
    // Every source counts: no filter on the set's source or on the bank pool.
    expect(w.sql).not.toContain("source");
    expect(w.sql).not.toContain("course_form");
    const joins = fake.calls.filter(([m]) => m === "innerJoin");
    const setJoin = joins.find(([, a]) => getTableName(a[0] as never) === getTableName(teilSets));
    expect(setJoin).toBeDefined();
    expect(new PgDialect().sqlToQuery(setJoin![1][1] as SQL).sql).toBe('"teil_sets"."id" = "items"."teil_set_id"');
    expect(fake.calls.some(([m, a]) => m === "groupBy" && a[0] === teilSets.key)).toBe(true);
  });

  it("keeps the latest serve time per set key", async () => {
    fake.results = [
      [
        { key: "official/x/lesen-1", servedAt: new Date("2026-11-01T10:00:00Z") },
        { key: "official/x/lesen-1", servedAt: new Date("2026-11-20T10:00:00Z") },
        { key: "publisher/y/hoeren-2", servedAt: new Date("2026-10-02T08:30:00Z") },
        { key: "school/z/sb-1", servedAt: null },
      ],
    ];
    const seen = await teilSetsSeenBy("o1", "ayse@ornek.com", "a1");
    expect([...seen.entries()].map(([k, d]) => [k, d.toISOString()])).toEqual([
      ["official/x/lesen-1", "2026-11-20T10:00:00.000Z"],
      ["publisher/y/hoeren-2", "2026-10-02T08:30:00.000Z"],
    ]);
  });

  it("asks nothing without an e-mail", async () => {
    for (const email of [null, undefined, "", "  "]) expect((await teilSetsSeenBy("o1", email, "a1")).size).toBe(0);
    expect(fake.calls).toEqual([]);
  });
});
