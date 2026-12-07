import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * saveSelfName over a fake database: the update answers with `updated` (the rows its WHERE matched), every insert is
 * recorded. The guard itself (only a row without a name) is SQL and is checked against Postgres by hand, not here.
 */
const state = vi.hoisted(() => ({
  updated: [] as Array<{ id: string }>,
  sets: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/db", () => {
  const tx = {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        state.sets.push(values);
        return { where: () => ({ returning: async () => state.updated }) };
      },
    }),
    insert: () => ({
      values: async (values: Record<string, unknown>) => {
        state.inserts.push(values);
      },
    }),
  };
  return { db: { transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

import { saveSelfName } from "./self-name";

const ctx = { assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM" as const }, candidate: { id: "c1", fullName: null, email: null, phone: null, location: null } };

beforeEach(() => {
  state.updated = [{ id: "c1" }];
  state.sets = [];
  state.inserts = [];
});

describe("saveSelfName", () => {
  it("writes the name and the e-mail onto the candidate and audits it in nobody's name, without the values", async () => {
    expect(await saveSelfName(ctx, { fullName: "Ayşe Yılmaz", email: "ayse@ornek.com" })).toBe(true);
    expect(state.sets).toEqual([{ fullName: "Ayşe Yılmaz", email: "ayse@ornek.com" }]);
    expect(state.inserts).toEqual([{ orgId: "o1", actorId: null, action: "student.self_name", subjectType: "assessment", subjectId: "a1", meta: { email: true } }]);
    expect(JSON.stringify(state.inserts)).not.toContain("Ayşe");
  });

  it("leaves the e-mail alone when none was typed", async () => {
    await saveSelfName(ctx, { fullName: "Can Demir", email: null });
    expect(state.sets).toEqual([{ fullName: "Can Demir" }]);
    expect(state.inserts[0]).toMatchObject({ meta: { email: false } });
  });

  it("a row that already has a name is not renamed and nothing is audited", async () => {
    state.updated = [];
    expect(await saveSelfName(ctx, { fullName: "Deniz Kaya", email: null })).toBe(false);
    expect(state.inserts).toEqual([]);
  });
});
