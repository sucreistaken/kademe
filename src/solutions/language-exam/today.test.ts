import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reports: [] as { id: string; assessmentId: string; createdAt: Date; name: string | null }[],
  since: null as Date | null,
  rows: [] as unknown[],
}));

vi.mock("@/server/panel", () => ({ listStudents: async () => h.rows }));
vi.mock("@/server/problem-reports", () => ({
  recentProblemReports: async (_orgId: string, since: Date) => {
    h.since = since;
    return h.reports;
  },
}));

import { examToday } from "./today";

beforeEach(() => {
  h.reports = [];
  h.since = null;
  h.rows = [];
});

describe("examToday review rows", () => {
  const row = (over: Record<string, unknown>) => ({
    assessmentId: "a1",
    name: "Elif Kaya",
    status: "AWAITING_REVIEW",
    completedAt: new Date("2026-12-04T10:00:00Z"),
    mode: "COURSE_TEST",
    claimed: null,
    level: null,
    levelFinal: false,
    outcome: null,
    integrity: "CLEAR",
    aiProposals: 0,
    uncertain: false,
    course: null,
    teil: null,
    ...over,
  });
  const teil = { purpose: "FINAL", level: "B2", modules: ["L", "SB", "H", "W", "S"], total: 58.9, max: 200, outcome: "FAIL", band: null, open: false, final: false, skills: {}, recommendation: null };

  it("names a Teil Abschlusstest as the Teil exam with its level, not as the course test", async () => {
    h.rows = [row({ teil })];
    const [item] = await examToday("o1", "u1", "tr");
    expect(item.cells[0]).toEqual({ kind: "text", text: "Teil sınavı · B2" });
    expect(item.cells[1]).toEqual({ kind: "text", text: "Geçmedi 58,9/200" });
  });

  it("keeps the course test's own label for a course test", async () => {
    h.rows = [row({})];
    const [item] = await examToday("o1", "u1", "tr");
    expect(item.cells[0]).toEqual({ kind: "text", text: "Kurs sınavı" });
  });
});

describe("examToday problem reports", () => {
  it("adds no row when no one reported a problem in the last week", async () => {
    expect(await examToday("o1", "u1", "tr")).toEqual([]);
    expect(Date.now() - h.since!.getTime()).toBeGreaterThanOrEqual(7 * 86_400_000 - 5_000);
    expect(Date.now() - h.since!.getTime()).toBeLessThan(7 * 86_400_000 + 5_000);
  });

  it("adds one attention row with the count, linking to the newest report's student page", async () => {
    h.reports = [
      { id: "r2", assessmentId: "a2", createdAt: new Date("2026-10-17T10:00:00Z"), name: "Elif Kaya" },
      { id: "r1", assessmentId: "a1", createdAt: new Date("2026-10-15T10:00:00Z"), name: "Can Demir" },
    ];
    const [row, ...rest] = await examToday("o1", "u1", "tr");
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      solution: "language-exam",
      lane: "attention",
      attention: "problems",
      title: "Son 7 günde 2 sorun bildirimi",
      subtitle: "Elif Kaya",
      href: "/exam/students/a2#problems",
    });
    expect(row.sortAt).toEqual(new Date("2026-10-15T10:00:00Z"));
  });

  it("speaks English when asked to", async () => {
    h.reports = [{ id: "r1", assessmentId: "a1", createdAt: new Date("2026-10-15T10:00:00Z"), name: "Can Demir" }];
    const [row] = await examToday("o1", "u1", "en");
    expect(row.title).toBe("1 problem report in the last 7 days");
  });
});
