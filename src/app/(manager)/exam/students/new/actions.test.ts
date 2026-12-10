import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlueprintConfig } from "@/lib/exam/blueprint";
import { courseExamTemplate } from "@/lib/exam/course/templates";
import { freezeTeil } from "@/lib/exam/teil/config";
import { freezeTeilPlacement, teilPlacementSnapshot, type ResolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { teilExamTemplate, teilPlacementTemplate } from "@/lib/exam/teil/templates";
import type { TeilFormat, TeilLevel, TeilStockCount } from "@/lib/exam/teil/types";
import { examTemplateByKey, type ExamTemplate } from "@/lib/exam/templates";
import { orgTime } from "@/lib/exam-window";
import type { InviteStudentsInput } from "./actions";

/**
 * inviteStudentsAction (the invite wizard's "N daveti oluştur") with the
 * database, the bank and the template publisher faked. The template
 * publisher's own rules are in src/server/template-blueprint.test.ts, the
 * list's parsing in ./rows.test.ts.
 */
type Row = { id: string; orgId: string; mode: "PLACEMENT" | "LEVEL_VERIFICATION" | "COURSE_TEST"; status: string; config: unknown; name: string };
const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  coverageOk: true,
  coverageClaims: [] as Array<string | null>,
  ensured: [] as Array<{ orgId: string; key: string; locale: string }>,
  ensureResult: null as unknown,
  invited: [] as Array<Record<string, unknown>>,
  invite: null as null | ((input: Record<string, unknown>) => unknown),
  revalidated: [] as string[],
  /** Which forms of the course test each e-mail sat before (server/exam-exposure.ts), and what was asked. */
  seen: new Map<string, Set<string>>(),
  seenAsked: [] as unknown[][],
  /** Servable Teil sets (server/teil-sets.ts), and a published exam per template key where one is set. */
  teilStock: [] as unknown[],
  /** How often the Teil stock was counted. */
  teilCounted: 0,
  ensureByKey: {} as Record<string, unknown>,
}));

vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: async () => state.rows }) }) },
}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => state.revalidated.push(p) }));
vi.mock("@/server/session", () => ({
  requireUser: async () => ({ id: "u1", orgId: "o1", email: "m@x", name: "M", role: "MANAGER" }),
}));
vi.mock("@/server/panel", () => ({ bankCounts: async () => [] }));
vi.mock("@/server/exam-exposure", () => ({
  courseFormsSeenBy: async (...args: unknown[]) => {
    state.seenAsked.push(args);
    return state.seen;
  },
}));
vi.mock("@/lib/exam/blueprint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exam/blueprint")>()),
  bankCoverage: (_c: unknown, _cfg: unknown, _mode: unknown, claim: string | null) => {
    state.coverageClaims.push(claim);
    return { ok: state.coverageOk, rows: [] };
  },
}));
vi.mock("@/i18n/manager-locale", () => ({ managerLocale: async () => "en" }));
vi.mock("@/server/invite", () => ({
  createInvitation: async (input: Record<string, unknown>) => {
    state.invited.push(input);
    if (state.invite) return state.invite(input);
    return { ok: true, url: `http://localhost:3100/a/tok-${state.invited.length}`, expiresAt: new Date("2026-10-28T10:00:00Z") };
  },
}));
vi.mock("@/server/template-blueprint", () => ({
  ensureTemplateBlueprint: async (orgId: string, _userId: string, template: ExamTemplate, locale: string) => {
    state.ensured.push({ orgId, key: template.key, locale });
    return state.ensureByKey[template.key] ?? state.ensureResult;
  },
}));
vi.mock("@/server/teil-sets", () => ({
  teilStockCounts: async () => {
    state.teilCounted += 1;
    return state.teilStock;
  },
}));

import { inviteStudentsAction } from "./actions";

const THREE = "Ayşe Yılmaz, ayse@ornek.com\nCan Demir; can@ornek.com\nDeniz Kaya <deniz@ornek.com>";
const input = (over: Partial<InviteStudentsInput> = {}): InviteStudentsInput => ({ text: THREE, exam: "template:placement", claimed: null, locale: "tr", ...over });
const published = (key: string, id = `bp-${key}`): Row => {
  const t = examTemplateByKey(key)!;
  return { id, orgId: "o1", mode: t.mode, status: "PUBLISHED", config: t.config, name: t.name.en };
};

beforeEach(() => {
  state.rows = [];
  state.coverageOk = true;
  state.coverageClaims = [];
  state.ensured = [];
  state.ensureResult = null;
  state.invited = [];
  state.invite = null;
  state.revalidated = [];
  state.seen = new Map();
  state.seenAsked = [];
  state.teilStock = [];
  state.teilCounted = 0;
  state.ensureByKey = {};
});

describe("inviteStudentsAction: the list", () => {
  it("invites every student of the list on a ready template and hands every link back", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: true };
    const r = await inviteStudentsAction(input());
    expect(r).toEqual({
      ok: true,
      examName: "Placement test",
      created: [
        { line: 1, fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", url: "http://localhost:3100/a/tok-1", expiresAt: "2026-10-28T10:00:00.000Z", notBefore: null },
        { line: 2, fullName: "Can Demir", email: "can@ornek.com", url: "http://localhost:3100/a/tok-2", expiresAt: "2026-10-28T10:00:00.000Z", notBefore: null },
        { line: 3, fullName: "Deniz Kaya", email: "deniz@ornek.com", url: "http://localhost:3100/a/tok-3", expiresAt: "2026-10-28T10:00:00.000Z", notBefore: null },
      ],
      failed: [],
      mailed: false,
    });
    expect(state.ensured).toEqual([{ orgId: "o1", key: "placement", locale: "en" }]);
    expect(state.invited).toHaveLength(3);
    expect(state.invited[0]).toMatchObject({ orgId: "o1", blueprintId: "bp-placement", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(state.revalidated).toEqual(["/exam/students"]);
  });

  it("parses the text again on the server and skips a spreadsheet's titles", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    const r = await inviteStudentsAction(input({ text: "Ad Soyad;E-posta\nAyşe Yılmaz;ayse@ornek.com" }));
    expect(r).toMatchObject({ ok: true, created: [{ line: 2, fullName: "Ayşe Yılmaz" }] });
  });

  it("a list with an invalid e-mail, a duplicate or nothing in it invites nobody and publishes nothing", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: true };
    expect(await inviteStudentsAction(input({ text: "Ayşe Yılmaz, ayse@ornek\nCan Demir, can@ornek.com" }))).toEqual({ ok: false, code: "LIST" });
    expect(await inviteStudentsAction(input({ text: "Ayşe Yılmaz, ayse@ornek.com\nAyşe Y., AYSE@ornek.com" }))).toEqual({ ok: false, code: "LIST" });
    expect(await inviteStudentsAction(input({ text: "  \n " }))).toEqual({ ok: false, code: "LIST" });
    expect(await inviteStudentsAction(input({ text: 42 as never }))).toEqual({ ok: false, code: "LIST" });
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
  });

  it("one student that fails is reported on its line; the others stand", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    state.invite = (i) => {
      if (i.email === "can@ornek.com") throw new Error("boom");
      if (i.email === "deniz@ornek.com") return { ok: false, code: "NOT_PUBLISHED" };
      return { ok: true, url: "http://localhost:3100/a/ok", expiresAt: new Date("2026-10-28T10:00:00Z") };
    };
    const r = await inviteStudentsAction(input());
    expect(r).toMatchObject({
      ok: true,
      created: [{ line: 1, email: "ayse@ornek.com" }],
      failed: [
        { line: 2, fullName: "Can Demir", email: "can@ornek.com", code: "GENERIC" },
        { line: 3, fullName: "Deniz Kaya", email: "deniz@ornek.com", code: "NOT_PUBLISHED" },
      ],
    });
  });
});

describe("inviteStudentsAction: the exam", () => {
  it("verification: the batch's claim for every row, a row's own level wins", async () => {
    state.ensureResult = { ok: true, blueprint: published("level-check"), created: false };
    const r = await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", text: "Ayşe Yılmaz, ayse@ornek.com\nCan Demir, can@ornek.com, A2" }));
    expect(r).toMatchObject({ ok: true });
    expect(state.invited.map((i) => i.claimedLevel)).toEqual(["B1", "A2"]);
    // The bank is checked once per claim on the list.
    expect(state.coverageClaims.sort()).toEqual(["A2", "B1"]);
  });

  it("verification: the chosen difficulty goes to every invitation and to the bank check; a stray value is ignored", async () => {
    state.ensureResult = { ok: true, blueprint: published("level-check"), created: false };
    const shifts: unknown[] = [];
    state.invite = (i) => {
      shifts.push(i.difficultyOffset);
      return { ok: true, url: "http://localhost:3100/a/x", expiresAt: new Date("2026-10-28T10:00:00Z") };
    };
    expect(await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", shift: -1 }))).toMatchObject({ ok: true });
    expect(shifts).toEqual([-1, -1, -1]);
    shifts.length = 0;
    expect(await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", shift: 7 as never }))).toMatchObject({ ok: true });
    expect(shifts).toEqual([undefined, undefined, undefined]);
  });

  it("placement: a difficulty is not applied", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    expect(await inviteStudentsAction(input({ shift: 1 }))).toMatchObject({ ok: true });
    expect(state.invited.map((i) => i.difficultyOffset)).toEqual([undefined, undefined, undefined]);
  });

  it("asks for the claim before publishing anything", async () => {
    expect(await inviteStudentsAction(input({ exam: "template:level-check" }))).toEqual({ ok: false, code: "CLAIM_REQUIRED" });
    expect(await inviteStudentsAction(input({ exam: "template:level-check", claimed: "Z9" }))).toEqual({ ok: false, code: "CLAIM_REQUIRED" });
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
  });

  it("returns the template coverage error and invites nobody when the bank cannot fill it", async () => {
    state.ensureResult = { ok: false, code: "TEMPLATE_COVERAGE" };
    expect(await inviteStudentsAction(input({ exam: "template:quick-screen" }))).toEqual({ ok: false, code: "TEMPLATE_COVERAGE" });
    expect(state.invited).toEqual([]);
  });

  it("checks the bank for an existing exam too, before anyone is invited", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    state.coverageOk = false;
    expect(await inviteStudentsAction(input())).toEqual({ ok: false, code: "COVERAGE" });
    expect(state.invited).toEqual([]);
  });

  it("invites on the organisation's own published exam", async () => {
    state.rows = [{ ...published("placement", "own-1"), name: "B1 Kurs Mai" }];
    const r = await inviteStudentsAction(input({ exam: "blueprint:own-1" }));
    expect(r).toMatchObject({ ok: true, examName: "B1 Kurs Mai" });
    expect(state.ensured).toEqual([]);
    expect(state.invited.every((i) => i.blueprintId === "own-1")).toBe(true);
  });

  it("refuses another organisation's exam, a draft, an unknown template and a malformed choice", async () => {
    state.rows = [{ ...published("placement", "own-1"), orgId: "o2" }];
    expect(await inviteStudentsAction(input({ exam: "blueprint:own-1" }))).toEqual({ ok: false, code: "EXAM" });
    state.rows = [{ ...published("placement", "own-1"), status: "DRAFT" }];
    expect(await inviteStudentsAction(input({ exam: "blueprint:own-1" }))).toEqual({ ok: false, code: "EXAM" });
    expect(await inviteStudentsAction(input({ exam: "template:toefl" }))).toEqual({ ok: false, code: "EXAM" });
    expect(await inviteStudentsAction(input({ exam: "own-1" }))).toEqual({ ok: false, code: "EXAM" });
    expect(await inviteStudentsAction(input({ exam: "" }))).toEqual({ ok: false, code: "EXAM" });
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
  });

  it("an unknown screen language falls back to English", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ locale: "fr" as never, text: "Ayşe Yılmaz, ayse@ornek.com" }));
    expect(state.invited[0]).toMatchObject({ locale: "en" });
  });

  it.each(["tr", "en", "de", "es", "ar"] as const)("passes the student's language %s on to the invitation", async (locale) => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ locale, text: "Ayşe Yılmaz, ayse@ornek.com" }));
    expect(state.invited[0]).toMatchObject({ locale });
  });
});

describe("inviteStudentsAction: the exam window", () => {
  const ONE = "Ayşe Yılmaz, ayse@ornek.com";
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  it("without a window: open now, last entry 14 days from now", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ text: ONE }));
    const sent = state.invited[0] as { notBefore: Date | null; expiresAt: Date };
    expect(sent.notBefore).toBeNull();
    expect(Math.abs(sent.expiresAt.getTime() - (Date.now() + 14 * 86_400_000))).toBeLessThan(5_000);
  });

  it("stores the chosen opening and last entry on every invitation", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    const r = await inviteStudentsAction(input({ window: { start: { date: day(3), time: "09:00" }, end: { date: day(6), time: "18:30" } } }));
    expect(r.ok).toBe(true);
    expect(state.invited).toHaveLength(3);
    for (const sent of state.invited as Array<{ notBefore: Date; expiresAt: Date }>) {
      expect(orgTime(sent.notBefore)).toBe("09:00");
      expect(orgTime(sent.expiresAt)).toBe("18:30");
    }
  });

  it.each([
    ["an opening in the past", { start: { date: "2020-01-01", time: "09:00" }, end: null }, "START_PAST"],
    ["a last entry before the opening", { start: { date: day(3), time: "09:00" }, end: { date: day(3), time: "09:30" } }, "END_TOO_EARLY"],
    ["a start that is not a date", { start: { date: "soon", time: "09:00" }, end: null }, "START_INVALID"],
    ["a malformed start", { start: { date: 5, time: null } as never, end: null }, "START_INVALID"],
  ])("refuses %s before anything is published or written", async (_name, window, fault) => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    expect(await inviteStudentsAction(input({ window }))).toEqual({ ok: false, code: "WINDOW", fault });
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
  });
});

describe("inviteStudentsAction: a course test", () => {
  const COURSE = "template:course-b1-1";
  const publishedCourse = (key: Parameters<typeof courseExamTemplate>[0] = "B1.1", id = "bp-course"): Row => {
    const t = courseExamTemplate(key);
    return { id, orgId: "o1", mode: t.mode, status: "PUBLISHED", config: t.config, name: t.name.en };
  };
  /** The invitation as createInvitation answers it: the form it was given goes back. */
  const echoForm = (i: Record<string, unknown>) => ({ ok: true, url: "http://localhost:3100/a/x", expiresAt: new Date("2026-10-28T10:00:00Z"), ...(i.courseForm ? { courseForm: i.courseForm } : {}) });
  const formsInvited = () => state.invited.map((i) => i.courseForm);

  it("publishes the course template on the first invite and needs no claimed level", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: true };
    const r = await inviteStudentsAction(input({ exam: COURSE }));
    expect(r).toMatchObject({ ok: true, examName: "Mid-course test B1.1" });
    expect(state.ensured).toEqual([{ orgId: "o1", key: "course-b1-1", locale: "en" }]);
    expect(state.invited.map((i) => i.claimedLevel)).toEqual([null, null, null]);
    expect(state.invited.every((i) => i.blueprintId === "bp-course" && i.difficultyOffset === undefined)).toBe(true);
    // The bank is asked once, for no claim: a course test is covered by its two forms.
    expect(state.coverageClaims).toEqual([null]);
  });

  it("gives the list A, B, A down its rows and hands each student's form back", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.invite = echoForm;
    const r = await inviteStudentsAction(input({ exam: COURSE }));
    expect(formsInvited()).toEqual(["A", "B", "A"]);
    expect(r).toMatchObject({ ok: true, created: [{ fullName: "Ayşe Yılmaz", form: "A" }, { fullName: "Can Demir", form: "B" }, { fullName: "Deniz Kaya", form: "A" }] });
  });

  it("forces form A or B for every row when the teacher chose one, without looking anyone up", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.seen = new Map([["ayse@ornek.com", new Set(["A"])]]);
    await inviteStudentsAction(input({ exam: COURSE, courseForm: "B" }));
    expect(formsInvited()).toEqual(["B", "B", "B"]);
    state.invited = [];
    await inviteStudentsAction(input({ exam: COURSE, courseForm: "A" }));
    expect(formsInvited()).toEqual(["A", "A", "A"]);
    expect(state.seenAsked).toEqual([]);
  });

  it("gives a returning student the form they have not seen, and leaves the others' forms where the list put them", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.seen = new Map([["ayse@ornek.com", new Set(["A"])], ["deniz@ornek.com", new Set(["B"])]]);
    await inviteStudentsAction(input({ exam: COURSE, courseForm: null }));
    // Row 1 would be A but sat A: B. Row 2 nobody has seen: B. Row 3 sat B: A.
    expect(formsInvited()).toEqual(["B", "B", "A"]);
    // One lookup for the whole list, by the pasted e-mails, for this course test.
    expect(state.seenAsked).toEqual([["o1", ["ayse@ornek.com", "can@ornek.com", "deniz@ornek.com"], "B1.1"]]);
  });

  it("alternates a student who sat both forms like a new one", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.seen = new Map([["can@ornek.com", new Set(["A", "B"])]]);
    await inviteStudentsAction(input({ exam: COURSE }));
    expect(formsInvited()).toEqual(["A", "B", "A"]);
  });

  it("ignores a batch claim, a difficulty shift and a form that is not A or B", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    await inviteStudentsAction(input({ exam: COURSE, claimed: "B1", shift: 1, courseForm: "C" as never }));
    expect(state.invited.map((i) => i.claimedLevel)).toEqual([null, null, null]);
    expect(state.invited.map((i) => i.difficultyOffset)).toEqual([undefined, undefined, undefined]);
    expect(formsInvited()).toEqual(["A", "B", "A"]);
  });

  it("a student whose invitation fails keeps the others' forms", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.invite = (i) => {
      if (i.email === "can@ornek.com") throw new Error("boom");
      return echoForm(i);
    };
    const r = await inviteStudentsAction(input({ exam: COURSE }));
    expect(r).toMatchObject({ ok: true, created: [{ email: "ayse@ornek.com", form: "A" }, { email: "deniz@ornek.com", form: "A" }], failed: [{ email: "can@ornek.com", code: "GENERIC" }] });
  });

  it("invites nobody when the bank does not hold both forms, and looks nobody up", async () => {
    state.ensureResult = { ok: true, blueprint: publishedCourse(), created: false };
    state.coverageOk = false;
    expect(await inviteStudentsAction(input({ exam: COURSE }))).toEqual({ ok: false, code: "COVERAGE" });
    expect(state.invited).toEqual([]);
    expect(state.seenAsked).toEqual([]);
    state.coverageOk = true;
    state.ensureResult = { ok: false, code: "TEMPLATE_COVERAGE" };
    expect(await inviteStudentsAction(input({ exam: COURSE }))).toEqual({ ok: false, code: "TEMPLATE_COVERAGE" });
    expect(state.invited).toEqual([]);
  });

  it("invites on a course exam the school already published, by its id, the same way", async () => {
    state.rows = [publishedCourse("A2", "own-course")];
    state.invite = echoForm;
    const r = await inviteStudentsAction(input({ exam: "blueprint:own-course" }));
    expect(r).toMatchObject({ ok: true });
    expect(state.ensured).toEqual([]);
    expect(formsInvited()).toEqual(["A", "B", "A"]);
    expect(state.seenAsked.map((a) => a[2])).toEqual(["A2"]);
  });

  it("refuses a course exam that does not say which course it is", async () => {
    const row = publishedCourse("A2", "own-course");
    const config = { ...(row.config as Record<string, unknown>) };
    delete config.course;
    state.rows = [{ ...row, config }];
    expect(await inviteStudentsAction(input({ exam: "blueprint:own-course" }))).toEqual({ ok: false, code: "EXAM" });
    expect(state.invited).toEqual([]);
  });

  it("the other exams get no form and no lookup", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    state.invite = echoForm;
    const r = await inviteStudentsAction(input({ courseForm: "B" }));
    expect(r).toMatchObject({ ok: true });
    expect(state.invited.every((i) => !("courseForm" in i))).toBe(true);
    expect((r as { created: Array<Record<string, unknown>> }).created.every((c) => !("form" in c))).toBe(true);
    expect(state.seenAsked).toEqual([]);
  });

  it("an unknown course template is no exam", async () => {
    expect(await inviteStudentsAction(input({ exam: "template:course-c1" }))).toEqual({ ok: false, code: "EXAM" });
    expect(state.ensured).toEqual([]);
  });
});

describe("inviteStudentsAction: the Teil exam (plan 2026-12-04, P6.4)", () => {
  const sets = (level: TeilLevel, pairs: Array<[string, TeilFormat]>): TeilStockCount[] => pairs.map(([part, format]) => ({ level, part, format, sets: 1, bySource: { OFFICIAL: 1 } }));
  /** B1 Lesen and Sprachbausteine stocked, nothing else. */
  const B1_L_SB = sets("B1", [["L1", "MATCH"], ["L2", "MATCH"], ["L3", "TF"], ["L3", "MC3"], ["SB1", "CLOZE_MC3"], ["SB2", "WORDBANK"]]);
  const C1_L = sets("C1", [["L1", "MATCH"], ["L2", "MATCH"], ["L3", "TFN"], ["L3", "SENTENCE_GAP"], ["L3", "MC3"]]);
  const teilRow = (purpose: "VERIFICATION" | "FINAL"): Row => {
    const t = teilExamTemplate(purpose);
    return { id: `bp-${t.key}`, orgId: "o1", mode: t.mode as Row["mode"], status: "PUBLISHED", config: t.config, name: t.name.en };
  };
  const publishTemplates = () => {
    state.ensureByKey = {
      "level-check": { ok: true, blueprint: published("level-check"), created: false },
      "teil-verification": { ok: true, blueprint: teilRow("VERIFICATION"), created: false },
      "teil-final": { ok: true, blueprint: teilRow("FINAL"), created: false },
      "course-b1": { ok: true, blueprint: { ...published("placement", "bp-course-b1"), mode: "COURSE_TEST", config: courseExamTemplate("B1").config, name: "End-of-course test B1" }, created: false },
    };
  };
  const echo = (i: Record<string, unknown>) => ({ ok: true, url: "http://localhost:3100/a/x", expiresAt: new Date("2026-10-28T10:00:00Z"), ...(i.courseForm ? { courseForm: i.courseForm } : {}) });
  const keys = () => state.ensured.map((e) => e.key);

  beforeEach(() => {
    publishTemplates();
    state.invite = echo;
  });

  it("a verification at a stocked level: the Teil exam with the chosen modules, claimed at that level, no level shift", async () => {
    state.teilStock = B1_L_SB;
    const r = await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", shift: 1, teil: { modules: ["SB", "L"], preferOld: false } }));
    expect(keys()).toEqual(["teil-verification"]);
    expect(state.invited).toHaveLength(3);
    for (const i of state.invited) {
      expect(i).toMatchObject({ blueprintId: "bp-teil-verification", claimedLevel: "B1", teil: freezeTeil("VERIFICATION", "B1", ["L", "SB"]) });
      expect(i.difficultyOffset).toBeUndefined();
    }
    // The old bank is not asked for a Teil row.
    expect(state.coverageClaims).toEqual([]);
    expect(r).toMatchObject({ ok: true, examName: "Four-skill level check", created: [{ minutes: 80 }, { minutes: 80 }, { minutes: 80 }], failed: [] });
  });

  it("a chosen module that is not stocked: the previous exam, whole, with its claim, shift and bank check", async () => {
    state.teilStock = B1_L_SB;
    await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", shift: -1, teil: { modules: ["L", "H"], preferOld: false } }));
    expect(keys()).toEqual(["level-check"]);
    expect(state.invited.every((i) => !("teil" in i) && i.blueprintId === "bp-level-check" && i.claimedLevel === "B1" && i.difficultyOffset === -1)).toBe(true);
    expect(state.coverageClaims).toEqual(["B1"]);
  });

  it("never trusts the wizard's stock: the server's own count decides", async () => {
    state.teilStock = [];
    await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", teil: { modules: ["L"], preferOld: false } }));
    expect(keys()).toEqual(["level-check"]);
    expect(state.invited.every((i) => !("teil" in i))).toBe(true);
  });

  it("splits a list by each row's claim: Teil where stocked, the previous exam elsewhere, in list order", async () => {
    state.teilStock = B1_L_SB;
    const text = "Ayşe Yılmaz, ayse@ornek.com, B1\nCan Demir, can@ornek.com, B2\nDeniz Kaya, deniz@ornek.com";
    const r = await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", text, teil: { modules: ["L", "SB"], preferOld: false } }));
    expect(state.invited.map((i) => [i.email, i.claimedLevel, i.blueprintId, "teil" in i])).toEqual([
      ["ayse@ornek.com", "B1", "bp-teil-verification", true],
      ["can@ornek.com", "B2", "bp-level-check", false],
      ["deniz@ornek.com", "B1", "bp-teil-verification", true],
    ]);
    expect(state.coverageClaims).toEqual(["B2"]);
    expect(new Set(keys())).toEqual(new Set(["level-check", "teil-verification"]));
    expect(r).toMatchObject({ ok: true, created: [{ minutes: 80 }, { email: "can@ornek.com" }, { minutes: 80 }] });
    expect((r as { created: Array<Record<string, unknown>> }).created[1]).not.toHaveProperty("minutes");
  });

  it("honours the previous exam the teacher chose", async () => {
    state.teilStock = B1_L_SB;
    await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", teil: { modules: ["L", "SB"], preferOld: true } }));
    expect(keys()).toEqual(["level-check"]);
    expect(state.invited.every((i) => !("teil" in i))).toBe(true);
  });

  it("an Abschlusstest course at a stocked level: the Teil final exam, no forms, nobody looked up", async () => {
    state.teilStock = B1_L_SB;
    const r = await inviteStudentsAction(input({ exam: "template:course-b1", courseForm: "B", teil: { level: "C1", modules: ["L", "SB"], preferOld: false } }));
    expect(keys()).toEqual(["teil-final"]);
    // The course's own level wins over a level the wizard sent.
    expect(state.invited.every((i) => i.blueprintId === "bp-teil-final" && i.claimedLevel === null && !("courseForm" in i))).toBe(true);
    expect(state.invited[0].teil).toEqual(freezeTeil("FINAL", "B1", ["L", "SB"]));
    expect(state.seenAsked).toEqual([]);
    expect(r).toMatchObject({ ok: true, examName: "End-of-course test B1" });
  });

  it("an Abschlusstest course with an unstocked module: the course test with its forms, as before", async () => {
    state.teilStock = B1_L_SB;
    await inviteStudentsAction(input({ exam: "template:course-b1", teil: { modules: ["L", "W"], preferOld: false } }));
    expect(keys()).toEqual(["course-b1"]);
    expect(state.invited.map((i) => i.courseForm)).toEqual(["A", "B", "A"]);
    expect(state.invited.every((i) => !("teil" in i))).toBe(true);
  });

  it("the C1 Abschlusstest: Teil when stocked, refused per row when not (there is no previous exam)", async () => {
    state.teilStock = C1_L;
    const ok = await inviteStudentsAction(input({ exam: "template:teil-final", teil: { level: "C1", modules: ["L"], preferOld: false } }));
    expect(ok).toMatchObject({ ok: true, examName: "End-of-course test C1", created: [{ minutes: 65 }, { minutes: 65 }, { minutes: 65 }], failed: [] });
    expect(state.invited[0].teil).toEqual(freezeTeil("FINAL", "C1", ["L"]));

    state.invited = [];
    state.ensured = [];
    state.teilStock = [];
    const refused = await inviteStudentsAction(input({ exam: "template:teil-final", teil: { level: "C1", modules: ["L"], preferOld: true } }));
    expect(refused).toMatchObject({
      ok: true,
      created: [],
      failed: [
        { line: 1, code: "TEIL_STOCK" },
        { line: 2, code: "TEIL_STOCK" },
        { line: 3, code: "TEIL_STOCK" },
      ],
    });
    expect(state.invited).toEqual([]);
    expect(state.ensured).toEqual([]);
  });

  it("the Teil final exam without a level, and the Teil exams without a Teil request, are no exam", async () => {
    expect(await inviteStudentsAction(input({ exam: "template:teil-final", teil: { modules: ["L"], preferOld: false } }))).toEqual({ ok: false, code: "EXAM" });
    expect(await inviteStudentsAction(input({ exam: "template:teil-final" }))).toEqual({ ok: false, code: "EXAM" });
    expect(await inviteStudentsAction(input({ exam: "template:teil-verification", claimed: "B1" }))).toEqual({ ok: false, code: "EXAM" });
    expect(state.invited).toEqual([]);
  });

  it("a verification still needs a claim on every row before anything is published", async () => {
    state.teilStock = B1_L_SB;
    expect(await inviteStudentsAction(input({ exam: "template:level-check", teil: { modules: ["L"], preferOld: false } }))).toEqual({ ok: false, code: "CLAIM_REQUIRED" });
    expect(state.ensured).toEqual([]);
  });

  it("without a Teil request the level check and the course test run exactly as before", async () => {
    state.teilStock = B1_L_SB;
    await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1" }));
    await inviteStudentsAction(input({ exam: "template:course-b1" }));
    expect(keys()).toEqual(["level-check", "course-b1"]);
    expect(state.invited.every((i) => !("teil" in i))).toBe(true);
  });

  it("a Teil request on an exam with no Teil path is ignored", async () => {
    state.teilStock = B1_L_SB;
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ teil: { level: "B1", modules: ["L"], preferOld: false } }));
    expect(state.invited.every((i) => !("teil" in i) && i.blueprintId === "bp-placement")).toBe(true);
  });
});

describe("inviteStudentsAction: the placement on Teil sets (plan 2026-12-04-teil-placement, P3)", () => {
  /** One servable set for every component of the 25 placement parts. */
  const PLACEMENT_STOCK: TeilStockCount[] = freezeTeilPlacement().parts.flatMap((p) => p.components.map((c) => ({ level: p.level, part: p.id, format: c.format, sets: 1, bySource: { OFFICIAL: 1 } })));
  const NOW = new Date("2026-12-04T09:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    vi.stubEnv("TEIL_PLACEMENT", undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  /** Today's placement invitations of the three-row list, as the code before the Teil placement wrote them. */
  const todayRow = (fullName: string, email: string) => ({
    orgId: "o1",
    blueprintId: "bp-placement",
    fullName,
    email,
    claimedLevel: null,
    locale: "tr",
    invitedBy: "u1",
    notBefore: null,
    expiresAt: new Date("2026-12-18T09:00:00.000Z"),
    difficultyOffset: undefined,
  });
  const TODAY_INVITED = [todayRow("Ayşe Yılmaz", "ayse@ornek.com"), todayRow("Can Demir", "can@ornek.com"), todayRow("Deniz Kaya", "deniz@ornek.com")];
  const todayCreated = (line: number, fullName: string, email: string) => ({ line, fullName, email, url: `http://localhost:3100/a/tok-${line}`, expiresAt: "2026-10-28T10:00:00.000Z", notBefore: null });
  const TODAY_RESULT = {
    ok: true,
    examName: "Placement test",
    created: [todayCreated(1, "Ayşe Yılmaz", "ayse@ornek.com"), todayCreated(2, "Can Demir", "can@ornek.com"), todayCreated(3, "Deniz Kaya", "deniz@ornek.com")],
    failed: [],
    mailed: false,
  };
  const invitePlacement = (preferOld?: boolean | null) => {
    state.ensured = [];
    state.invited = [];
    return inviteStudentsAction({ ...input(), placementPreferOld: preferOld } as InviteStudentsInput);
  };
  const teilPlacementRow = (): Row => {
    const t = teilPlacementTemplate();
    return { id: "bp-teil-placement", orgId: "o1", mode: "PLACEMENT", status: "PUBLISHED", config: t.config, name: t.name.en };
  };

  beforeEach(() => {
    state.ensureByKey = {
      placement: { ok: true, blueprint: published("placement"), created: false },
      "teil-placement": { ok: true, blueprint: teilPlacementRow(), created: false },
    };
  });

  it("with the switch off: today's placement exactly, the same invitations and result, no Teil stock counted, even when stocked", async () => {
    state.teilStock = PLACEMENT_STOCK;
    for (const preferOld of [undefined, null, false, true]) {
      const r = await invitePlacement(preferOld);
      expect(state.ensured).toStrictEqual([{ orgId: "o1", key: "placement", locale: "en" }]);
      expect(state.invited).toStrictEqual(TODAY_INVITED);
      expect(r).toStrictEqual(TODAY_RESULT);
    }
    expect(state.teilCounted).toBe(0);
  });

  describe("with the switch on", () => {
    beforeEach(() => vi.stubEnv("TEIL_PLACEMENT", "on"));

    it("every placement part stocked: the Teil placement for every row, its parts frozen, the longest route's minutes", async () => {
      state.teilStock = PLACEMENT_STOCK;
      const r = await invitePlacement();
      expect(state.ensured).toStrictEqual([{ orgId: "o1", key: "teil-placement", locale: "en" }]);
      expect(state.invited).toHaveLength(3);
      for (const i of state.invited) {
        expect(i).toMatchObject({ blueprintId: "bp-teil-placement", claimedLevel: null, teilPlacement: freezeTeilPlacement() });
        expect("teil" in i).toBe(false);
        expect(i.difficultyOffset).toBeUndefined();
        const snap = teilPlacementSnapshot(teilPlacementRow().config as BlueprintConfig, i.teilPlacement as ResolvedTeilPlacement);
        expect(snap.sections.map((s) => s.durationMinutes)).toEqual([23, 30, 22, 25, 10]);
      }
      // The invitation message names the longest route (the consent screen says "up to" the same minutes).
      expect(r).toMatchObject({ ok: true, examName: "Placement test", created: [{ line: 1, minutes: 108 }, { line: 2, minutes: 108 }, { line: 3, minutes: 108 }], failed: [] });
      // Counted once for the list, never from the wizard.
      expect(state.teilCounted).toBe(1);
    });

    it("a placement part without a servable set (B2 Lesen 2): today's placement, exactly as with the switch off", async () => {
      state.teilStock = PLACEMENT_STOCK.filter((c) => !(c.level === "B2" && c.part === "L2"));
      expect(await invitePlacement()).toStrictEqual(TODAY_RESULT);
      expect(state.ensured).toStrictEqual([{ orgId: "o1", key: "placement", locale: "en" }]);
      expect(state.invited).toStrictEqual(TODAY_INVITED);
    });

    it("the previous placement test chosen: today's placement, exactly as with the switch off", async () => {
      state.teilStock = PLACEMENT_STOCK;
      expect(await invitePlacement(true)).toStrictEqual(TODAY_RESULT);
      expect(state.ensured).toStrictEqual([{ orgId: "o1", key: "placement", locale: "en" }]);
      expect(state.invited).toStrictEqual(TODAY_INVITED);
    });

    it("never trusts the wizard: the server's own count decides, and a stray value is no choice", async () => {
      state.teilStock = [];
      await invitePlacement(false);
      expect(state.invited).toStrictEqual(TODAY_INVITED);
      state.teilStock = PLACEMENT_STOCK;
      state.invited = [];
      await inviteStudentsAction({ ...input(), placementPreferOld: "yes" } as unknown as InviteStudentsInput);
      expect(state.invited).toHaveLength(3);
      expect(state.invited.every((i) => "teilPlacement" in i)).toBe(true);
    });

    it("the Teil placement's own key, invited directly, is no exam", async () => {
      state.teilStock = PLACEMENT_STOCK;
      expect(await inviteStudentsAction(input({ exam: "template:teil-placement" }))).toEqual({ ok: false, code: "EXAM" });
      expect(state.ensured).toEqual([]);
      expect(state.invited).toEqual([]);
    });

    it("the other exams do not count the placement stock and get no Teil placement", async () => {
      state.teilStock = PLACEMENT_STOCK;
      state.ensureResult = { ok: true, blueprint: published("quick-screen"), created: false };
      await inviteStudentsAction(input({ exam: "template:quick-screen" }));
      expect(state.teilCounted).toBe(0);
      expect(state.invited.every((i) => !("teilPlacement" in i))).toBe(true);
    });
  });
});

describe("inviteStudentsAction: nameless links (owner request 2026-12-07)", () => {
  const expires = "2026-10-28T10:00:00.000Z";

  it("makes N single-use invitations without a name or e-mail and hands every link back by its number", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: true };
    const r = await inviteStudentsAction(input({ text: "", links: 3 }));
    expect(state.invited).toHaveLength(3);
    for (const i of state.invited) expect(i).toMatchObject({ orgId: "o1", blueprintId: "bp-placement", fullName: null, email: null, claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(r).toEqual({
      ok: true,
      examName: "Placement test",
      created: [1, 2, 3].map((line) => ({ line, fullName: "", email: "", url: `http://localhost:3100/a/tok-${line}`, expiresAt: expires, notBefore: null, nameless: true })),
      failed: [],
      mailed: false,
    });
    expect(state.revalidated).toEqual(["/exam/students"]);
  });

  it("ignores the list text when links are asked for", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    const r = await inviteStudentsAction(input({ links: 1 }));
    expect(state.invited).toHaveLength(1);
    expect(state.invited[0]).toMatchObject({ fullName: null, email: null });
    expect(r).toMatchObject({ ok: true, created: [{ line: 1, nameless: true }] });
  });

  it("takes 1 to 100 links, a field's numeric string too", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ links: 100 }));
    expect(state.invited).toHaveLength(100);
    state.invited = [];
    await inviteStudentsAction(input({ links: "2" as never }));
    expect(state.invited).toHaveLength(2);
  });

  it("refuses a count out of range or not whole, and invites and publishes nothing", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: true };
    for (const links of [0, -1, 101, 2.5, Number.NaN, "abc", "3x", true, {}]) {
      expect(await inviteStudentsAction(input({ links: links as never }))).toEqual({ ok: false, code: "LIST" });
    }
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
  });

  it("without links (omitted or null) the list is invited exactly as before", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    const r = await inviteStudentsAction(input({ links: null }));
    expect(state.invited.map((i) => i.fullName)).toEqual(["Ayşe Yılmaz", "Can Demir", "Deniz Kaya"]);
    expect(state.invited.map((i) => i.email)).toEqual(["ayse@ornek.com", "can@ornek.com", "deniz@ornek.com"]);
    if (!r.ok) throw new Error("invite failed");
    expect(r.created.every((c) => !("nameless" in c))).toBe(true);
  });

  it("a verification: every link carries the batch claim; without one nothing is published", async () => {
    state.ensureResult = { ok: true, blueprint: published("level-check"), created: false };
    expect(await inviteStudentsAction(input({ exam: "template:level-check", links: 2 }))).toEqual({ ok: false, code: "CLAIM_REQUIRED" });
    expect(state.ensured).toEqual([]);
    expect(state.invited).toEqual([]);
    await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B2", links: 2 }));
    expect(state.invited.map((i) => i.claimedLevel)).toEqual(["B2", "B2"]);
    expect(state.coverageClaims).toEqual(["B2"]);
  });

  it("a course test: A, B, A down the links, nobody looked up by e-mail", async () => {
    const t = courseExamTemplate("B1.1");
    state.ensureResult = { ok: true, blueprint: { id: "bp-course", orgId: "o1", mode: t.mode, status: "PUBLISHED", config: t.config, name: t.name.en }, created: false };
    state.invite = (i) => ({ ok: true, url: "http://localhost:3100/a/x", expiresAt: new Date(expires), courseForm: i.courseForm });
    const r = await inviteStudentsAction(input({ exam: "template:course-b1-1", links: 3 }));
    expect(state.invited.map((i) => i.courseForm)).toEqual(["A", "B", "A"]);
    expect(state.seenAsked).toEqual([]);
    expect(r).toMatchObject({ ok: true, created: [{ form: "A", nameless: true }, { form: "B", nameless: true }, { form: "A", nameless: true }] });
  });

  it("a Teil verification: the Teil exam for every link, still without a name", async () => {
    const teil = teilExamTemplate("VERIFICATION");
    state.ensureByKey = {
      "level-check": { ok: true, blueprint: published("level-check"), created: false },
      "teil-verification": { ok: true, blueprint: { id: "bp-teil-verification", orgId: "o1", mode: teil.mode, status: "PUBLISHED", config: teil.config, name: teil.name.en }, created: false },
    };
    const parts: Array<[string, TeilFormat]> = [
      ["L1", "MATCH"],
      ["L2", "MATCH"],
      ["L3", "TF"],
      ["L3", "MC3"],
      ["SB1", "CLOZE_MC3"],
      ["SB2", "WORDBANK"],
    ];
    state.teilStock = parts.map(([part, format]) => ({ level: "B1", part, format, sets: 1, bySource: { OFFICIAL: 1 } }));
    state.invite = () => ({ ok: true, url: "http://localhost:3100/a/x", expiresAt: new Date(expires) });
    const r = await inviteStudentsAction(input({ exam: "template:level-check", claimed: "B1", links: 2, teil: { modules: ["L", "SB"], preferOld: false } }));
    expect(state.invited).toHaveLength(2);
    for (const i of state.invited) expect(i).toMatchObject({ blueprintId: "bp-teil-verification", fullName: null, email: null, claimedLevel: "B1", teil: freezeTeil("VERIFICATION", "B1", ["L", "SB"]) });
    expect(r).toMatchObject({ ok: true, created: [{ line: 1, nameless: true }, { line: 2, nameless: true }], failed: [] });
  });

  it("a test link (the manager's own try-out) is one named invitation marked as a test, whatever the list or count says", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    const r = await inviteStudentsAction(input({ test: true, text: "Ali Veli, ali@x.de", links: 5 }));
    expect(state.invited).toHaveLength(1);
    expect(state.invited[0]).toMatchObject({ fullName: expect.stringMatching(/^Test \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/), email: "", isTest: true });
    expect(r).toMatchObject({ ok: true, created: [{ line: 1, email: "" }] });
    if (r.ok) expect(r.created[0]).not.toHaveProperty("nameless");
  });

  it("an ordinary invitation is never marked as a test", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    await inviteStudentsAction(input({ links: 1, test: false }));
    expect(state.invited[0]).not.toHaveProperty("isTest");
  });

  it("a link that fails is reported by its number; the others stand", async () => {
    state.ensureResult = { ok: true, blueprint: published("placement"), created: false };
    state.invite = () => (state.invited.length === 2 ? { ok: false, code: "NOT_PUBLISHED" } : { ok: true, url: `http://localhost:3100/a/ok-${state.invited.length}`, expiresAt: new Date(expires) });
    const r = await inviteStudentsAction(input({ links: 3 }));
    expect(r).toMatchObject({
      ok: true,
      created: [{ line: 1, nameless: true }, { line: 3, nameless: true }],
      failed: [{ line: 2, fullName: "", email: "", code: "NOT_PUBLISHED", nameless: true }],
    });
  });
});
