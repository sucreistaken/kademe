import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freezeTeil } from "@/lib/exam/teil/config";
import { freezeTeilPlacement } from "@/lib/exam/teil/placement";
import { teilParts } from "@/lib/exam/teil/template";
import type { TeilLevel, TeilStockCount } from "@/lib/exam/teil/types";

/**
 * integrationInvite (the CRM's POST, plan 2026-12-04 P6.5) with the stock, the template publisher, the bank and
 * createInvitation faked: a verification at a fully stocked level gets the Teil exam, anything else today's exam.
 */
const h = vi.hoisted(() => ({
  stock: [] as unknown[],
  ensured: [] as string[],
  ensureOk: true,
  coverageOk: true,
  invited: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/teil-sets", () => ({ teilStockCounts: async () => h.stock }));
vi.mock("@/server/panel", () => ({ bankCounts: async () => [] }));
vi.mock("@/lib/exam/blueprint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exam/blueprint")>()),
  bankCoverage: () => ({ ok: h.coverageOk, rows: [] }),
}));
vi.mock("@/server/template-blueprint", () => ({
  ensureTemplateBlueprint: async (_org: string, _user: string, template: { key: string; mode: string; config: unknown }) => {
    h.ensured.push(template.key);
    return h.ensureOk ? { ok: true, blueprint: { id: `bp-${template.key}`, mode: template.mode, config: template.config }, created: false } : { ok: false, code: "TEMPLATE_COVERAGE" };
  },
}));
vi.mock("@/server/invite", () => ({
  createInvitation: async (input: Record<string, unknown>) => {
    h.invited.push(input);
    return { ok: true, assessmentId: "a-1" };
  },
  examLinkUrl: () => "",
  linkVerdict: () => ({ ok: false }),
}));

import { parseCandidateRequest, type CandidateRequest } from "@/lib/exam/integration";
import { integrationInvite } from "./exam-integration";

const ctx = { orgId: "o1", actorId: "u1" };
const full = (level: TeilLevel): TeilStockCount[] =>
  teilParts(level).flatMap((p) => p.components.filter((c) => c.format !== "DIALOG").map((c) => ({ level, part: p.id, format: c.format, sets: 1, bySource: { OFFICIAL: 1 } })));
const request = (body: Record<string, unknown>): CandidateRequest => {
  const r = parseCandidateRequest({ externalId: "lead-1", firstName: "Ayşe", lastName: "Yılmaz", email: "ayse@example.com", ...body });
  if (!r.ok) throw new Error("bad request");
  return r.value;
};

beforeEach(() => {
  h.stock = [];
  h.ensured = [];
  h.ensureOk = true;
  h.coverageOk = true;
  h.invited = [];
});

describe("integrationInvite", () => {
  it("a verification at a fully stocked level: the Teil exam with all five modules, claimed at that level", async () => {
    h.stock = full("B1");
    expect(await integrationInvite(ctx, request({ claimedLevel: "B1" }))).toEqual({ ok: true, assessmentId: "a-1" });
    expect(h.ensured).toEqual(["teil-verification"]);
    expect(h.invited).toHaveLength(1);
    expect(h.invited[0]).toMatchObject({ blueprintId: "bp-teil-verification", claimedLevel: "B1", teil: { purpose: "VERIFICATION", level: "B1", modules: ["L", "SB", "H", "W", "S"] } });
  });

  it("an unstocked level, a partly stocked one and a placement test: today's exam, exactly as before", async () => {
    h.stock = full("B1").filter((c) => c.part !== "S2");
    await integrationInvite(ctx, request({ claimedLevel: "B1" }));
    h.stock = full("B1");
    await integrationInvite(ctx, request({ claimedLevel: "A2" }));
    await integrationInvite(ctx, request({}));
    expect(h.ensured).toEqual(["level-check", "level-check", "placement"]);
    expect(h.invited.every((i) => !("teil" in i))).toBe(true);
    expect(h.invited.map((i) => i.claimedLevel)).toEqual(["B1", "A2", null]);
  });

  it("today's exam still refuses an uncovered bank; the Teil exam does not ask the old bank", async () => {
    h.coverageOk = false;
    expect(await integrationInvite(ctx, request({ claimedLevel: "B1" }))).toEqual({ ok: false, code: "COVERAGE" });
    h.stock = full("B1");
    expect(await integrationInvite(ctx, request({ claimedLevel: "B1" }))).toEqual({ ok: true, assessmentId: "a-1" });
  });
});

describe("integrationInvite: the placement on Teil sets (plan 2026-12-04-teil-placement, P3)", () => {
  /** One servable set for every component of the 25 placement parts. */
  const placementStock = (): TeilStockCount[] => freezeTeilPlacement().parts.flatMap((p) => p.components.map((c) => ({ level: p.level, part: p.id, format: c.format, sets: 1, bySource: { OFFICIAL: 1 } })));

  beforeEach(() => vi.stubEnv("TEIL_PLACEMENT", undefined));
  afterEach(() => vi.unstubAllEnvs());

  it("with the switch off: today's placement exactly, even with every placement part stocked", async () => {
    h.stock = placementStock();
    expect(await integrationInvite(ctx, request({}))).toStrictEqual({ ok: true, assessmentId: "a-1" });
    expect(h.ensured).toStrictEqual(["placement"]);
    expect(h.invited).toStrictEqual([{ orgId: "o1", blueprintId: "bp-placement", fullName: "Ayşe Yılmaz", email: "ayse@example.com", claimedLevel: null, locale: "en", invitedBy: "u1", ttlDays: 14 }]);
  });

  /** A verification at a fully stocked B1 and at an unstocked A2, as the CRM invited them before the Teil placement. */
  const verificationsAsBefore = async () => {
    h.stock = [...full("B1"), ...placementStock()];
    h.ensured = [];
    h.invited = [];
    expect(await integrationInvite(ctx, request({ claimedLevel: "B1" }))).toStrictEqual({ ok: true, assessmentId: "a-1" });
    expect(await integrationInvite(ctx, request({ claimedLevel: "A2" }))).toStrictEqual({ ok: true, assessmentId: "a-1" });
    expect(h.ensured).toStrictEqual(["teil-verification", "level-check"]);
    const common = { orgId: "o1", fullName: "Ayşe Yılmaz", email: "ayse@example.com", locale: "en", invitedBy: "u1", ttlDays: 14 };
    expect(h.invited).toStrictEqual([
      { ...common, blueprintId: "bp-teil-verification", claimedLevel: "B1", teil: freezeTeil("VERIFICATION", "B1", ["L", "SB", "H", "W", "S"], { defer: ["S3", "S4"] }) },
      { ...common, blueprintId: "bp-level-check", claimedLevel: "A2" },
    ]);
  };

  it("with the switch off: a verification exactly as before", verificationsAsBefore);

  describe("with the switch on", () => {
    beforeEach(() => vi.stubEnv("TEIL_PLACEMENT", "on"));

    it("every placement part stocked: the Teil placement with its parts frozen, no claim", async () => {
      h.stock = placementStock();
      expect(await integrationInvite(ctx, request({}))).toStrictEqual({ ok: true, assessmentId: "a-1" });
      expect(h.ensured).toStrictEqual(["teil-placement"]);
      expect(h.invited).toStrictEqual([
        { orgId: "o1", blueprintId: "bp-teil-placement", fullName: "Ayşe Yılmaz", email: "ayse@example.com", claimedLevel: null, locale: "en", invitedBy: "u1", ttlDays: 14, teilPlacement: freezeTeilPlacement() },
      ]);
    });

    it("a placement part without a servable set: today's placement exactly", async () => {
      h.stock = placementStock().filter((c) => !(c.level === "B2" && c.part === "L2"));
      expect(await integrationInvite(ctx, request({}))).toStrictEqual({ ok: true, assessmentId: "a-1" });
      expect(h.ensured).toStrictEqual(["placement"]);
      expect(h.invited).toStrictEqual([{ orgId: "o1", blueprintId: "bp-placement", fullName: "Ayşe Yılmaz", email: "ayse@example.com", claimedLevel: null, locale: "en", invitedBy: "u1", ttlDays: 14 }]);
    });

    it("the Teil placement that cannot be published refuses as a coverage gap; the old bank is not asked", async () => {
      h.stock = placementStock();
      h.coverageOk = false;
      h.ensureOk = false;
      expect(await integrationInvite(ctx, request({}))).toEqual({ ok: false, code: "COVERAGE" });
      expect(h.invited).toEqual([]);
      h.ensureOk = true;
      expect(await integrationInvite(ctx, request({}))).toEqual({ ok: true, assessmentId: "a-1" });
    });

    it("a verification exactly as before", verificationsAsBefore);
  });
});
