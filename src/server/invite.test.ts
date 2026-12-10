import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { sha256 } from "@/lib/auth";

/**
 * createInvitation and inviteLink over a fake database: `selects` are the
 * rows each successive select returns; every insert (in or out of the
 * transaction) is recorded under its table's name. The point: the link the
 * invitation hands out once can be computed again from the stored row, while
 * the row itself only holds a hash.
 */
const state = vi.hoisted(() => ({
  selects: [] as unknown[][],
  inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
}));

vi.mock("@/db", async () => {
  const s = await import("@/db/schema");
  const names = new Map<unknown, string>([
    [s.candidates, "candidates"],
    [s.assessments, "assessments"],
    [s.examAssessments, "examAssessments"],
    [s.assessmentLinks, "assessmentLinks"],
    [s.messageOutbox, "messageOutbox"],
    [s.auditLogs, "auditLogs"],
  ]);
  const insert = (table: unknown) => {
    let values: Record<string, unknown> = {};
    const chain = {
      values: (v: Record<string, unknown>) => {
        values = v;
        state.inserts.push({ table: names.get(table) ?? "?", values: v });
        return chain;
      },
      returning: async () => [{ id: `${names.get(table)}-1`, ...values }],
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
    };
    return chain;
  };
  const where = async () => state.selects.shift() ?? [];
  return {
    db: {
      select: () => ({ from: () => ({ where, innerJoin: () => ({ where }) }) }),
      insert,
      transaction: async (fn: (tx: unknown) => unknown) => fn({ insert }),
    },
  };
});

/** Which forms of a course test each e-mail sat before (server/exam-exposure.ts), and what was asked. */
const exposure = vi.hoisted(() => ({ seen: new Map<string, Set<string>>(), asked: [] as unknown[][] }));
vi.mock("@/server/exam-exposure", () => ({
  courseFormsSeenBy: async (...args: unknown[]) => {
    exposure.asked.push(args);
    return exposure.seen;
  },
}));

import { blueprintConfigSchema, type BlueprintConfig } from "@/lib/exam/blueprint";
import { courseBlueprint } from "@/lib/exam/course/config";
import { freezeTeil, resolvedTeil } from "@/lib/exam/teil/config";
import { freezeTeilPlacement, resolvedTeilPlacement, teilPlacementSnapshot } from "@/lib/exam/teil/placement";
import { teilExamTemplate, teilPlacementTemplate } from "@/lib/exam/teil/templates";
import { examTemplateByKey } from "@/lib/exam/templates";
import { outboxLinkPlaceholder } from "@/lib/outbox";
import { createInvitation, examLinkToken, inviteLink, linkVerdict } from "./invite";

const SECRET = "dev-only-storage-secret";
const blueprint = { id: "bp1", orgId: "o1", name: "Yerleştirme", mode: "PLACEMENT", status: "PUBLISHED", config: {} };
const linkRow = () => state.inserts.find((i) => i.table === "assessmentLinks")!.values as { id: string; tokenHash: string; status: string; expiresAt: Date };

beforeEach(() => {
  state.selects = [];
  state.inserts = [];
  exposure.seen = new Map();
  exposure.asked = [];
  vi.unstubAllEnvs();
  vi.stubEnv("AUTH_SECRET", "");
  vi.stubEnv("APP_ORIGIN", "https://kademe.example");
});

describe("examLinkToken", () => {
  it("is a 32 byte base64url value, the same for the same row and secret", () => {
    const a = examLinkToken("11111111-1111-4111-8111-111111111111", SECRET);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(examLinkToken("11111111-1111-4111-8111-111111111111", SECRET)).toBe(a);
  });

  it("changes with the row and with the secret", () => {
    const a = examLinkToken("11111111-1111-4111-8111-111111111111", SECRET);
    expect(examLinkToken("22222222-2222-4222-8222-222222222222", SECRET)).not.toBe(a);
    expect(examLinkToken("11111111-1111-4111-8111-111111111111", "another-secret")).not.toBe(a);
  });
});

describe("createInvitation", () => {
  it("stores only the hash of a token derived from the link row, and hands out its URL", async () => {
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const link = linkRow();
    expect(link.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.rawToken).toBe(examLinkToken(link.id, SECRET));
    expect(link.tokenHash).toBe(sha256(r.rawToken));
    // No row, the outbox included, holds the token or the link.
    expect(JSON.stringify(state.inserts)).not.toContain(r.rawToken);
    expect(JSON.stringify(state.inserts)).not.toContain("/a/");
    expect(r.url).toBe(`https://kademe.example/a/${r.rawToken}`);
    expect(r.expiresAt).toBeInstanceOf(Date);
    expect(link.expiresAt).toEqual(r.expiresAt);
    expect(state.inserts.map((i) => i.table)).toEqual(["candidates", "assessments", "examAssessments", "assessmentLinks", "messageOutbox", "auditLogs"]);
  });

  it("a nameless link stores no name and no e-mail, writes no outbox row and says so in the audit", async () => {
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: null, email: null, claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(r).toMatchObject({ ok: true, outboxId: null });
    expect(state.inserts.map((i) => i.table)).toEqual(["candidates", "assessments", "examAssessments", "assessmentLinks", "auditLogs"]);
    expect(state.inserts[0].values).toMatchObject({ fullName: null, email: null });
    expect(state.inserts.find((i) => i.table === "auditLogs")!.values.meta).toMatchObject({ nameless: true });
  });

  it("a test link is marked as a test, runs with proctoring off and keeps the name it was given", async () => {
    state.selects = [[{ ...blueprint, config: { proctoring: { preset: "STRICT", camera: true } } }]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Test 2026-12-11 14:32", email: null, claimedLevel: null, locale: "tr", invitedBy: "u1", isTest: true });
    expect(r).toMatchObject({ ok: true, outboxId: null });
    expect(state.inserts.find((i) => i.table === "assessments")!.values).toMatchObject({ isTest: true });
    expect(state.inserts.find((i) => i.table === "examAssessments")!.values.blueprintSnapshot).toMatchObject({ proctoring: { preset: "OFF", camera: false, screenShare: false, fullscreen: false } });
    expect(state.inserts[0].values).toMatchObject({ fullName: "Test 2026-12-11 14:32", email: null });
    expect(state.inserts.find((i) => i.table === "auditLogs")!.values.meta).toMatchObject({ test: true });
  });

  it("an ordinary invitation is not a test and keeps the exam's own proctoring", async () => {
    state.selects = [[{ ...blueprint, config: { proctoring: { preset: "STRICT" } } }]];
    await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(state.inserts.find((i) => i.table === "assessments")!.values).toMatchObject({ isTest: false });
    expect(state.inserts.find((i) => i.table === "examAssessments")!.values.blueprintSnapshot).toMatchObject({ proctoring: { preset: "STRICT" } });
  });

  it("a named invitation keeps its outbox row and no nameless mark", async () => {
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: " Ayşe Yılmaz ", email: " ayse@ornek.com ", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    if (!r.ok) throw new Error("invite failed");
    expect(r.outboxId).toMatch(/^[0-9a-f-]{36}$/);
    expect(state.inserts[0].values).toMatchObject({ fullName: "Ayşe Yılmaz", email: "ayse@ornek.com" });
    expect(state.inserts.find((i) => i.table === "auditLogs")!.values.meta).not.toHaveProperty("nameless");
  });

  it("writes the outbox message with the invitation's placeholder where the link goes", async () => {
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    if (!r.ok) throw new Error("invite failed");
    const mail = state.inserts.find((i) => i.table === "messageOutbox")!.values as { toEmail: string; subject: string; body: string };
    expect(mail.toEmail).toBe("ayse@ornek.com");
    expect(mail.subject).toBe("Almanca sınavınız: Yerleştirme");
    expect(mail.body).toContain(`Başlamak için: ${outboxLinkPlaceholder(r.assessmentId)}`);
    expect(mail.body).toContain("Merhaba Ayşe Yılmaz,");
    expect(mail.body).toContain("bilgisayarda");
    expect(mail.body).not.toContain("\u2014");
    expect(mail.body).not.toContain("https://");
  });

  it("refuses a draft and a verification exam without a claim, writing nothing", async () => {
    state.selects = [[{ ...blueprint, status: "DRAFT" }]];
    expect(await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "A B", email: "a@b.co", claimedLevel: null, locale: "tr", invitedBy: null })).toEqual({ ok: false, code: "NOT_PUBLISHED" });
    state.selects = [[{ ...blueprint, mode: "LEVEL_VERIFICATION" }]];
    expect(await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "A B", email: "a@b.co", claimedLevel: null, locale: "tr", invitedBy: null })).toEqual({ ok: false, code: "CLAIM_REQUIRED" });
    expect(state.inserts).toEqual([]);
  });
});

describe("createInvitation: a course test", () => {
  const course = { id: "bp-course", orgId: "o1", name: "Kurs ara sınavı B1.1", mode: "COURSE_TEST", status: "PUBLISHED", config: courseBlueprint("B1.1") };
  const invite = (over: Record<string, unknown> = {}) =>
    createInvitation({ orgId: "o1", blueprintId: "bp-course", fullName: "Ayşe Yılmaz", email: "Ayse@Ornek.com", claimedLevel: null, locale: "en", invitedBy: "u1", ...over });
  const stored = () => state.inserts.find((i) => i.table === "examAssessments")!.values as { mode: string; claimedLevel: unknown; blueprintSnapshot: { course?: { key: string; form: string | null; rules: unknown }; sections: unknown[] } };

  it("needs no claimed level and keeps none, even when one is passed", async () => {
    state.selects = [[course]];
    expect(await invite()).toMatchObject({ ok: true });
    expect(stored()).toMatchObject({ mode: "COURSE_TEST", claimedLevel: null });
    state.inserts = [];
    state.selects = [[course]];
    expect(await invite({ claimedLevel: "B2" })).toMatchObject({ ok: true });
    expect(stored().claimedLevel).toBeNull();
    const audit = state.inserts.find((i) => i.table === "auditLogs")!.values as { meta: Record<string, unknown> };
    expect(audit.meta).toMatchObject({ mode: "COURSE_TEST", claimedLevel: null, course: "B1.1" });
  });

  it("writes the form into the student's copy of the exam and leaves the published exam as it was", async () => {
    state.selects = [[course]];
    const r = await invite({ courseForm: "B" });
    expect(r).toMatchObject({ ok: true, courseForm: "B" });
    expect(stored().blueprintSnapshot.course).toEqual({ key: "B1.1", form: "B", rules: courseBlueprint("B1.1").course!.rules });
    expect(stored().blueprintSnapshot.sections).toEqual(courseBlueprint("B1.1").sections);
    expect(course.config.course!.form).toBeNull();
    // A form that was asked for needs no lookup.
    expect(exposure.asked).toEqual([]);
  });

  it("without a form gives the one the student has not seen, else A", async () => {
    const cases: Array<[string[], string]> = [
      [["A"], "B"],
      [["B"], "A"],
      [[], "A"],
      [["A", "B"], "A"],
    ];
    for (const [sat, form] of cases) {
      state.inserts = [];
      exposure.asked = [];
      exposure.seen = new Map([["ayse@ornek.com", new Set(sat)]]);
      state.selects = [[course]];
      expect(await invite()).toMatchObject({ ok: true, courseForm: form });
      expect(stored().blueprintSnapshot.course?.form).toBe(form);
      expect(exposure.asked).toEqual([["o1", ["Ayse@Ornek.com"], "B1.1"]]);
    }
  });

  it("treats a form that is not A or B as not given", async () => {
    exposure.seen = new Map([["ayse@ornek.com", new Set(["B"])]]);
    for (const bad of ["C", "a", "", null]) {
      state.inserts = [];
      state.selects = [[course]];
      expect(await invite({ courseForm: bad })).toMatchObject({ ok: true, courseForm: "A" });
    }
  });

  it("names the test in German in the mail, whatever language the exam was published in", async () => {
    state.selects = [[course]];
    await invite({ locale: "en" });
    const mail = state.inserts.find((i) => i.table === "messageOutbox")!.values as { subject: string; body: string };
    expect(mail.subject).toBe("Your German exam: Zwischentest B1.1");
    expect(mail.body).toContain('"Zwischentest B1.1"');
    state.inserts = [];
    state.selects = [[{ ...course, name: "Mid-course test B1.1" }]];
    await invite({ locale: "tr" });
    expect((state.inserts.find((i) => i.table === "messageOutbox")!.values as { subject: string }).subject).toBe("Almanca sınavınız: Zwischentest B1.1");
  });

  it("refuses a draft, and a course exam that does not say which course it is, writing nothing", async () => {
    state.selects = [[{ ...course, status: "DRAFT" }]];
    expect(await invite()).toEqual({ ok: false, code: "NOT_PUBLISHED" });
    const withoutCourse = { ...course.config };
    delete withoutCourse.course;
    state.selects = [[{ ...course, config: withoutCourse }]];
    expect(await invite()).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    expect(state.inserts).toEqual([]);
  });

  it("leaves the other exams alone: no form, no lookup, the config as it was", async () => {
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1", courseForm: "B" });
    expect(r.ok).toBe(true);
    expect("courseForm" in r).toBe(false);
    expect(exposure.asked).toEqual([]);
    expect(stored().blueprintSnapshot).toBe(blueprint.config);
  });
});

describe("createInvitation: a Teil exam (plan 2026-12-04, P6.3)", () => {
  const teilRow = (purpose: "VERIFICATION" | "FINAL", over: Record<string, unknown> = {}) => {
    const t = teilExamTemplate(purpose);
    return { id: `bp-${t.key}`, orgId: "o1", name: t.name.tr, mode: t.mode, status: "PUBLISHED", config: t.config, ...over };
  };
  const invite = (teil: ReturnType<typeof freezeTeil>, over: Record<string, unknown> = {}) =>
    createInvitation({ orgId: "o1", blueprintId: "bp-teil", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "en", invitedBy: "u1", teil, ...over });
  const stored = () =>
    state.inserts.find((i) => i.table === "examAssessments")!.values as { mode: string; claimedLevel: unknown; blueprintName: string; blueprintSnapshot: BlueprintConfig };
  const audit = () => (state.inserts.find((i) => i.table === "auditLogs")!.values as { meta: Record<string, unknown> }).meta;

  it("freezes the level and the modules into the student's copy: B2 final, two sittings, module clocks", async () => {
    // Invited without B2 dialogue stock (D10): Sprechen 1, 3 and 4 are frozen deferred, Sprechen has 8 minutes.
    const teil = freezeTeil("FINAL", "B2", ["S", "L", "H", "SB", "W"], { defer: ["S1", "S3", "S4"] });
    state.selects = [[teilRow("FINAL")]];
    const r = await invite(teil);
    expect(r).toMatchObject({ ok: true });
    expect("courseForm" in r).toBe(false);
    const snap = stored().blueprintSnapshot;
    expect(() => blueprintConfigSchema.parse(snap)).not.toThrow();
    expect(resolvedTeil(snap)).toEqual(teil);
    expect(resolvedTeil(snap)?.sittings).toBe(2);
    expect(snap.sections.map((s) => [s.section, s.durationMinutes])).toEqual([
      ["READING", 57],
      ["GRAMMAR", 30],
      ["LISTENING", 45],
      ["WRITING", 65],
      ["SPEAKING", 8],
    ]);
    expect(snap.course).toBeUndefined();
    expect(snap.proctoring.preset).toBe("STRICT");
    expect(stored()).toMatchObject({ mode: "COURSE_TEST", claimedLevel: null, blueprintName: "Kurs sonu sınavı B2" });
    expect(audit()).toMatchObject({ mode: "COURSE_TEST", claimedLevel: null, teil: { purpose: "FINAL", level: "B2", modules: ["L", "SB", "H", "W", "S"] } });
    // A final Teil exam has no forms: nobody is looked up.
    expect(exposure.asked).toEqual([]);
    const mail = state.inserts.find((i) => i.table === "messageOutbox")!.values as { subject: string };
    expect(mail.subject).toBe("Your German exam: Abschlusstest B2");
  });

  it("C1 final: a level the course tests do not have", async () => {
    state.selects = [[teilRow("FINAL", { name: teilExamTemplate("FINAL").name.en })]];
    expect(await invite(freezeTeil("FINAL", "C1", ["L"]))).toMatchObject({ ok: true });
    expect(stored().blueprintName).toBe("End-of-course test C1");
    expect(stored().blueprintSnapshot.sections.map((s) => [s.section, s.durationMinutes])).toEqual([["READING", 65]]);
    expect(resolvedTeil(stored().blueprintSnapshot)?.sittings).toBe(1);
  });

  it("a verification claims the Teil level, whatever claim was passed, and keeps the level check's name", async () => {
    state.selects = [[teilRow("VERIFICATION")]];
    expect(await invite(freezeTeil("VERIFICATION", "B1", ["L", "SB"]), { claimedLevel: "A2" })).toMatchObject({ ok: true });
    expect(stored()).toMatchObject({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", blueprintName: "Dört beceride seviye kontrolü" });
    expect(stored().blueprintSnapshot.sections.map((s) => s.section)).toEqual(["READING", "GRAMMAR"]);
    expect(audit()).toMatchObject({ mode: "LEVEL_VERIFICATION", claimedLevel: "B1", teil: { purpose: "VERIFICATION", level: "B1", modules: ["L", "SB"] } });
  });

  it("leaves the published exam as it was", async () => {
    const row = teilRow("VERIFICATION");
    const before = JSON.stringify(row.config);
    state.selects = [[row]];
    await invite(freezeTeil("VERIFICATION", "B1", ["L"]));
    expect(JSON.stringify(row.config)).toBe(before);
    expect(resolvedTeil(row.config)).toBeNull();
  });

  it("refuses a Teil invitation on an exam that is not the Teil exam of that purpose, writing nothing", async () => {
    state.selects = [[teilRow("VERIFICATION")]];
    expect(await invite(freezeTeil("FINAL", "B1", ["L"]))).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[{ ...blueprint, mode: "LEVEL_VERIFICATION" }]];
    expect(await invite(freezeTeil("VERIFICATION", "B1", ["L"]))).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[{ id: "bp-course", orgId: "o1", name: "Kurs sonu sınavı B1", mode: "COURSE_TEST", status: "PUBLISHED", config: courseBlueprint("B1") }]];
    expect(await invite(freezeTeil("FINAL", "B1", ["L"]))).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[teilRow("FINAL", { status: "DRAFT" })]];
    expect(await invite(freezeTeil("FINAL", "B1", ["L"]))).toEqual({ ok: false, code: "NOT_PUBLISHED" });
    expect(state.inserts).toEqual([]);
  });

  it("refuses an invitation without teil on a Teil exam (or a copy of it), so it never runs the old engine on placeholder sections", async () => {
    state.selects = [[teilRow("VERIFICATION", { id: "bp-copy", name: "Kopie (2)" })]];
    expect(await createInvitation({ orgId: "o1", blueprintId: "bp-copy", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: "B1", locale: "tr", invitedBy: "u1" })).toEqual({
      ok: false,
      code: "BLUEPRINT_NOT_FOUND",
    });
    state.selects = [[teilRow("FINAL")]];
    expect(await createInvitation({ orgId: "o1", blueprintId: "bp-teil", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" })).toEqual({
      ok: false,
      code: "BLUEPRINT_NOT_FOUND",
    });
    expect(state.inserts).toEqual([]);
  });

  it("an invitation without teil keeps its snapshot without teil", async () => {
    state.selects = [[{ ...blueprint, config: courseBlueprint("B1") }]];
    await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect("teil" in stored().blueprintSnapshot).toBe(false);
    expect("teil" in audit()).toBe(false);
  });
});

describe("createInvitation: the placement (plan 2026-12-04-teil-placement, P3)", () => {
  const teilRowOf = (purpose: "VERIFICATION" | "FINAL") => {
    const t = teilExamTemplate(purpose);
    return { id: `bp-${t.key}`, orgId: "o1", name: t.name.tr, mode: t.mode, status: "PUBLISHED", config: t.config };
  };
  const stored = () => state.inserts.find((i) => i.table === "examAssessments")!.values;
  const audit = () => (state.inserts.find((i) => i.table === "auditLogs")!.values as { meta: Record<string, unknown> }).meta;

  it("without teilPlacement: the published placement's own config is the student's copy, no claim, the audit as before", async () => {
    const config = examTemplateByKey("placement")!.config;
    const before = JSON.stringify(config);
    state.selects = [[{ ...blueprint, config }]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: "B1", locale: "tr", invitedBy: "u1" });
    expect(r).toMatchObject({ ok: true });
    expect(stored()).toStrictEqual({ assessmentId: "assessments-1", blueprintId: "bp1", blueprintName: "Yerleştirme", blueprintSnapshot: config, mode: "PLACEMENT", claimedLevel: null });
    expect(stored().blueprintSnapshot).toBe(config);
    expect(JSON.stringify(config)).toBe(before);
    expect(audit()).toStrictEqual({ blueprintId: "bp1", mode: "PLACEMENT", claimedLevel: null });
    expect(state.inserts.map((i) => i.table)).toEqual(["candidates", "assessments", "examAssessments", "assessmentLinks", "messageOutbox", "auditLogs"]);
  });

  const placementRow = (over: Record<string, unknown> = {}) => {
    const t = teilPlacementTemplate();
    return { id: "bp-teil-placement", orgId: "o1", name: t.name.tr, mode: t.mode, status: "PUBLISHED", config: t.config, ...over };
  };
  const invitePlacement = (over: Record<string, unknown> = {}) =>
    createInvitation({ orgId: "o1", blueprintId: "bp-teil-placement", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "en", invitedBy: "u1", teilPlacement: freezeTeilPlacement(), ...over });

  it("with teilPlacement: the parts frozen into the student's copy on the published Teil placement, no claim, the placement's name", async () => {
    const row = placementRow();
    const before = JSON.stringify(row.config);
    state.selects = [[row]];
    expect(await invitePlacement({ claimedLevel: "B1" })).toMatchObject({ ok: true });
    const snap = stored().blueprintSnapshot as BlueprintConfig;
    expect(() => blueprintConfigSchema.parse(snap)).not.toThrow();
    expect(snap).toStrictEqual(teilPlacementSnapshot(row.config, freezeTeilPlacement()));
    expect(resolvedTeilPlacement(snap)?.parts).toHaveLength(25);
    expect(resolvedTeil(snap)).toBeNull();
    expect(snap.sections.map((s) => [s.section, s.durationMinutes])).toEqual([
      ["GRAMMAR", 23],
      ["READING", 30],
      ["LISTENING", 22],
      ["WRITING", 25],
      ["SPEAKING", 10],
    ]);
    expect(stored()).toMatchObject({ mode: "PLACEMENT", claimedLevel: null, blueprintName: "Yerleştirme sınavı", blueprintId: "bp-teil-placement" });
    expect(audit()).toStrictEqual({ blueprintId: "bp-teil-placement", mode: "PLACEMENT", claimedLevel: null, teilPlacement: { version: 1 } });
    expect(JSON.stringify(row.config)).toBe(before);
    expect(resolvedTeilPlacement(row.config)).toBeNull();
    // The student reads the placement's name in their own language, as for today's placement.
    expect((state.inserts.find((i) => i.table === "messageOutbox")!.values as { subject: string }).subject).toBe("Your German exam: Placement test");
  });

  it("refuses teilPlacement anywhere but the published Teil placement, and with teil, writing nothing", async () => {
    state.selects = [[{ ...blueprint, config: examTemplateByKey("placement")!.config }]];
    expect(await invitePlacement()).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[{ ...teilRowOf("VERIFICATION"), id: "bp-teil-placement" }]];
    expect(await invitePlacement()).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[placementRow({ mode: "LEVEL_VERIFICATION" })]];
    expect(await invitePlacement()).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[placementRow()]];
    expect(await invitePlacement({ teil: freezeTeil("VERIFICATION", "B1", ["L"]) })).toEqual({ ok: false, code: "BLUEPRINT_NOT_FOUND" });
    state.selects = [[placementRow({ status: "DRAFT" })]];
    expect(await invitePlacement()).toEqual({ ok: false, code: "NOT_PUBLISHED" });
    expect(state.inserts).toEqual([]);
  });

  it("refuses an invitation without teilPlacement on the Teil placement (or a copy), so its empty sections never run on the old engine", async () => {
    state.selects = [[placementRow({ id: "bp-copy", name: "Kopie (2)" })]];
    expect(await createInvitation({ orgId: "o1", blueprintId: "bp-copy", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" })).toEqual({
      ok: false,
      code: "BLUEPRINT_NOT_FOUND",
    });
    expect(state.inserts).toEqual([]);
  });
});

describe("without a secret (production without AUTH_SECRET)", () => {
  it("still invites, with a random token, and says the link cannot be shown again", async () => {
    vi.stubEnv("NODE_ENV", "production");
    state.selects = [[blueprint]];
    const r = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const link = linkRow();
    expect(link.tokenHash).toBe(sha256(r.rawToken));
    expect(r.rawToken).not.toBe(examLinkToken(link.id, SECRET));
    state.inserts = [];
    state.selects = [[{ id: link.id, tokenHash: link.tokenHash, status: "NOT_STARTED", expiresAt: link.expiresAt }]];
    expect(await inviteLink({ orgId: "o1", assessmentId: "a1", actorId: "u1" })).toEqual({ ok: false, code: "NOT_RECOVERABLE" });
    expect(state.inserts).toEqual([]);
  });
});

describe("linkVerdict", () => {
  const now = new Date("2026-10-14T12:00:00Z");
  const later = new Date("2026-10-28T12:00:00Z");
  const id = "33333333-3333-4333-8333-333333333333";
  const derived = { id, tokenHash: sha256(examLinkToken(id, SECRET)), status: "NOT_STARTED", expiresAt: later };

  it("gives the raw token back for a live derived link, also mid-exam", () => {
    expect(linkVerdict(derived, now, SECRET)).toEqual({ ok: true, raw: examLinkToken(id, SECRET) });
    expect(linkVerdict({ ...derived, status: "IN_PROGRESS" }, now, SECRET)).toMatchObject({ ok: true });
  });

  it("never shows a finished, expired or replaced link", () => {
    expect(linkVerdict({ ...derived, status: "COMPLETED" }, now, SECRET)).toEqual({ ok: false, code: "USED" });
    expect(linkVerdict({ ...derived, status: "EXPIRED" }, now, SECRET)).toEqual({ ok: false, code: "EXPIRED" });
    expect(linkVerdict({ ...derived, expiresAt: now }, now, SECRET)).toEqual({ ok: false, code: "EXPIRED" });
  });

  it("cannot recover a random token from before, or after the secret changed", () => {
    const legacy = { ...derived, tokenHash: sha256(randomBytes(32).toString("base64url")) };
    expect(linkVerdict(legacy, now, SECRET)).toEqual({ ok: false, code: "NOT_RECOVERABLE" });
    expect(linkVerdict(derived, now, "rotated")).toEqual({ ok: false, code: "NOT_RECOVERABLE" });
  });
});

describe("inviteLink", () => {
  it("returns the same URL the invitation handed out and writes the reveal to the audit log", async () => {
    state.selects = [[blueprint]];
    const made = await createInvitation({ orgId: "o1", blueprintId: "bp1", fullName: "Ayşe Yılmaz", email: "ayse@ornek.com", claimedLevel: null, locale: "tr", invitedBy: "u1" });
    if (!made.ok) throw new Error("invite failed");
    const link = linkRow();
    state.inserts = [];
    state.selects = [[{ id: link.id, tokenHash: link.tokenHash, status: "NOT_STARTED", expiresAt: link.expiresAt }]];
    const r = await inviteLink({ orgId: "o1", assessmentId: "a1", actorId: "u1" });
    expect(r).toEqual({ ok: true, url: made.url, expiresAt: link.expiresAt });
    expect(state.inserts).toEqual([{ table: "auditLogs", values: expect.objectContaining({ orgId: "o1", actorId: "u1", action: "student.link.show", subjectId: "a1" }) }]);
  });

  it("prefers the live link over replaced ones and says NOT_FOUND for nothing", async () => {
    const id = "44444444-4444-4444-8444-444444444444";
    const live = { id, tokenHash: sha256(examLinkToken(id, SECRET)), status: "NOT_STARTED", expiresAt: new Date(Date.now() + 86_400_000) };
    state.selects = [[{ ...live, id: "old", status: "EXPIRED" }, live]];
    expect(await inviteLink({ orgId: "o1", assessmentId: "a1", actorId: "u1" })).toMatchObject({ ok: true });
    state.selects = [[]];
    expect(await inviteLink({ orgId: "o1", assessmentId: "a1", actorId: "u1" })).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("writes nothing when the link cannot be shown", async () => {
    const id = "55555555-5555-4555-8555-555555555555";
    state.selects = [[{ id, tokenHash: sha256("random"), status: "NOT_STARTED", expiresAt: new Date(Date.now() + 86_400_000) }]];
    expect(await inviteLink({ orgId: "o1", assessmentId: "a1", actorId: "u1" })).toEqual({ ok: false, code: "NOT_RECOVERABLE" });
    expect(state.inserts).toEqual([]);
  });
});
