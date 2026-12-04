import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CANDIDATE_LOCALES, DEFAULT_CANDIDATE_LOCALE, type CandidateLocale } from "@/i18n/locale";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil, TEIL_MODULE_ORDER, type ResolvedTeilConfig } from "@/lib/exam/teil/config";
import { freezeTeilPlacement, teilPlacementRoute, type ResolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { displayScore, type TeilBand, type TeilResult } from "@/lib/exam/teil/scoring";
import { teilDeferredParts, teilRoute, type TeilModuleStock } from "@/lib/exam/teil/stock";
import { TEIL_SECTION, type TeilLevel, type TeilStockCount } from "@/lib/exam/teil/types";
import type { Cefr, ExamMode } from "@/lib/exam/types";

/**
 * The machine API for another system (the school's CRM), pure parts only
 * (docs/INTEGRATION.md). The CRM asks for an exam link for one person, keeps
 * the id it gets back and later reads the status and result, by polling or by
 * the signed webhook. Nothing here reads the database.
 */

/** Levels the CRM may claim for a verification. C2 has no verification form. */
export const INTEGRATION_CLAIM_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type IntegrationClaim = (typeof INTEGRATION_CLAIM_LEVELS)[number];

/** The ready templates (src/lib/exam/templates.ts) the API can invite to. */
export const PLACEMENT_TEMPLATE = "placement";
export const VERIFICATION_TEMPLATE = "level-check";

/** Exam links last this many days unless the caller asks otherwise (as the panel's default window). */
export const INTEGRATION_DEFAULT_DAYS = 14;
export const INTEGRATION_MAX_DAYS = 60;

const name = z.string().trim().min(1).max(120);

const requestSchema = z.object({
  externalId: z.string().trim().min(1).max(200),
  firstName: name,
  lastName: z.string().trim().max(120).optional().default(""),
  email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(254)),
  language: z.string().trim().toLowerCase().optional(),
  mode: z.enum(["placement", "verification"]).optional(),
  claimedLevel: z.enum(INTEGRATION_CLAIM_LEVELS).nullish(),
  expiresInDays: z.number().int().min(1).max(INTEGRATION_MAX_DAYS).optional(),
});

export type CandidateRequest = {
  externalId: string;
  fullName: string;
  email: string;
  locale: CandidateLocale;
  mode: "placement" | "verification";
  claimedLevel: IntegrationClaim | null;
  expiresInDays: number;
  /** One invitation per externalId and examKey: `placement` or `level-check:B1`. */
  examKey: string;
};

export type RequestError = { field: string; message: string };

/** The candidate locale a language code names ("de", "de-DE", "DE"), else English (the students' default). */
export function candidateLocaleOf(language: string | null | undefined): CandidateLocale {
  const base = (language ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return (CANDIDATE_LOCALES as readonly string[]).includes(base) ? (base as CandidateLocale) : DEFAULT_CANDIDATE_LOCALE;
}

export function examKeyOf(mode: "placement" | "verification", claimed: Cefr | null): string {
  return mode === "placement" ? PLACEMENT_TEMPLATE : `${VERIFICATION_TEMPLATE}:${claimed}`;
}

/**
 * The POST body checked and normalised. The mode follows the claim when not
 * given: a claimed level means a verification of it, none a placement test.
 * A verification without a claim is an error.
 */
export function parseCandidateRequest(body: unknown): { ok: true; value: CandidateRequest } | { ok: false; errors: RequestError[] } {
  const parsed = requestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message })) };
  }
  const v = parsed.data;
  const claimedLevel = v.claimedLevel ?? null;
  const mode = v.mode ?? (claimedLevel ? "verification" : "placement");
  if (mode === "verification" && !claimedLevel) return { ok: false, errors: [{ field: "claimedLevel", message: "required for mode verification" }] };
  return {
    ok: true,
    value: {
      externalId: v.externalId,
      fullName: `${v.firstName} ${v.lastName}`.replace(/\s+/g, " ").trim(),
      email: v.email,
      locale: candidateLocaleOf(v.language),
      mode,
      // A placement test has no claim; one sent along is ignored, so it does not split the idempotency key.
      claimedLevel: mode === "verification" ? claimedLevel : null,
      expiresInDays: v.expiresInDays ?? INTEGRATION_DEFAULT_DAYS,
      examKey: examKeyOf(mode, mode === "verification" ? claimedLevel : null),
    },
  };
}

/**
 * The Teil exam a CRM verification gets (plan 2026-12-04, P6.5), or null for today's level check: all five modules
 * at the claimed level, and only when every one of them is stocked there (`teilRoute` with no teacher in the loop, so
 * never the previous exam by choice). A placement test never routes to Teil.
 */
export function integrationTeil(req: Pick<CandidateRequest, "mode" | "claimedLevel">, stock: Record<TeilLevel, TeilModuleStock[]>): ResolvedTeilConfig | null {
  if (req.mode !== "verification" || !req.claimedLevel) return null;
  const level = req.claimedLevel;
  const route = teilRoute({ purpose: "VERIFICATION", level, modules: TEIL_MODULE_ORDER, stock: stock[level] ?? [], preferOld: false });
  return route.engine === "TEIL" ? freezeTeil("VERIFICATION", level, route.modules, { defer: teilDeferredParts(stock[level] ?? []) }) : null;
}

/**
 * The placement on Teil sets a CRM placement gets (plan 2026-12-04-teil-placement, T10), or null for today's
 * placement: the panel's route (`teilPlacementRoute`: the TEIL_PLACEMENT switch on and every placement part stocked)
 * with no teacher in the loop, so never the previous placement test by choice. A verification never routes here.
 */
export function integrationPlacement(req: Pick<CandidateRequest, "mode">, counts: readonly TeilStockCount[]): ResolvedTeilPlacement | null {
  if (req.mode !== "placement") return null;
  return teilPlacementRoute({ counts, preferOld: false }).engine === "TEIL" ? freezeTeilPlacement() : null;
}

/**
 * The API key check: both sides hashed first so the compare is constant-time
 * whatever their lengths. No key configured refuses everything.
 */
export function apiKeyMatches(offered: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || !offered) return false;
  const a = createHash("sha256").update(offered).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The key a request offers: `Authorization: Bearer <key>` or `X-Api-Key: <key>`. */
export function offeredApiKey(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim();
  return bearer || headers.get("x-api-key")?.trim() || null;
}

export const INTEGRATION_STATUSES = ["invited", "started", "submitted", "graded", "reviewed", "expired"] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

/**
 * Where one invitation stands, for the caller:
 * - invited: the link is open and the exam has not started;
 * - expired: the link closed before the exam started;
 * - started: the student is in the exam;
 * - submitted: the exam is over, writing or speaking still wait for grading;
 * - graded: every part has a level (engine or AI), a teacher has not finalised it;
 * - reviewed: a teacher finalised the result (the "Review" step).
 */
export function integrationStatusOf(input: {
  linkStatus: string | null;
  linkExpiresAt: Date | null;
  attempt: { startedAt: Date | null; completedAt: Date | null; terminatedAt: Date | null } | null;
  resultStatus: string | null;
  now: Date;
}): IntegrationStatus {
  const { attempt, resultStatus } = input;
  if (resultStatus === "FINAL") return "reviewed";
  if (attempt?.completedAt || attempt?.terminatedAt) {
    if (!resultStatus || resultStatus === "IN_PROGRESS" || resultStatus === "AWAITING_GRADING") return "submitted";
    return "graded";
  }
  if (attempt?.startedAt) return "started";
  if (input.linkStatus === "EXPIRED") return "expired";
  if (input.linkStatus === "NOT_STARTED" && input.linkExpiresAt && input.linkExpiresAt.getTime() <= input.now.getTime()) return "expired";
  return "invited";
}

export type IntegrationSkill = {
  /** Placement: the skill's CEFR level (A0 below A1). A verification never shows letters (spec 2026-11-24): null. */
  level: string | null;
  /** Verification: whether the claimed level holds in this skill; null while undecided or for a placement. */
  reached: boolean | null;
  /** The engine's verdict word for a verification (PASS, BORDERLINE, FAIL, SPLIT, ...); null otherwise. */
  verdict: string | null;
};

export type IntegrationResult = {
  mode: "placement" | "verification" | "course";
  claimedLevel: string | null;
  /** True once a teacher finalised it; before that every value is provisional. */
  final: boolean;
  /** Placement: the overall level. Null for a verification (no letters) and while nothing is known. */
  level: string | null;
  /** Placement only: the sublevel the school places into (A2.1, B1.2, ...), when the engine gives one. */
  sublevel: string | null;
  /** Verification: PASS, FAIL or INCONCLUSIVE (teacher decides). */
  outcome: "PASS" | "FAIL" | "INCONCLUSIVE" | null;
  /** Verification: claimed level reached (true), not reached (false), undecided (null). */
  reached: boolean | null;
  skills: Record<string, IntegrationSkill>;
  /**
   * A Teil exam only (plan 2026-12-04, P6.5): the 200-point rule's numbers, each floored to one decimal. Null while
   * the total is not known (a writing or speaking task waits for its bands). Absent on every other result, so an
   * old-engine body keeps every byte.
   */
  scores?: IntegrationScores | null;
};

export type IntegrationScores = {
  /** Sum of the modules counted, out of `max` (200 with all five modules; the sat modules' weights otherwise). */
  total: number;
  max: number;
  band: TeilBand | null;
  /** Per section (READING, GRAMMAR, LISTENING, WRITING, SPEAKING), the modules with points only. */
  skills: Record<string, { points: number; max: number; minimum: number; reached: boolean }>;
};

const reachedOf = (outcome: string | null | undefined): boolean | null => (outcome === "PASS" ? true : outcome === "FAIL" ? false : null);

function skillVerdictReached(verdict: string | undefined): boolean | null {
  if (verdict === "PASS") return true;
  if (verdict === "FAIL") return false;
  return null;
}

/**
 * The result as the caller sees it, from the stored result row. A
 * finalised result reads the teacher's values; before that the engine's
 * current ones. Null while the exam has not produced anything.
 */
export function integrationResultOf(input: {
  mode: ExamMode;
  claimedLevel: string | null;
  result: {
    status: string;
    computed: ComputedResult | null;
    finalOverall: string | null;
    finalOutcome: string | null;
    finalSkills: Record<string, { level: string }> | null;
  } | null;
}): IntegrationResult | null {
  const r = input.result;
  if (!r || !r.computed) return null;
  const final = r.status === "FINAL";
  const c = r.computed;
  const mode = input.mode === "LEVEL_VERIFICATION" ? "verification" : input.mode === "COURSE_TEST" ? "course" : "placement";
  if (c.teil) return teilIntegrationResult(mode, input.claimedLevel, final, r.finalOutcome, c.teil);
  const skills: Record<string, IntegrationSkill> = {};
  for (const [section, s] of Object.entries(c.skills)) {
    if (!s) continue;
    if (mode === "verification") {
      skills[section] = { level: null, reached: skillVerdictReached(s.verdict), verdict: s.verdict ?? null };
    } else {
      const finalLevel = final ? r.finalSkills?.[section]?.level : undefined;
      skills[section] = { level: finalLevel ?? s.level ?? null, reached: null, verdict: null };
    }
  }
  if (mode === "verification") {
    const outcome = (final ? r.finalOutcome : c.verification?.outcome) ?? null;
    const o = outcome === "PASS" || outcome === "FAIL" || outcome === "INCONCLUSIVE" ? outcome : null;
    return { mode, claimedLevel: input.claimedLevel, final, level: null, sublevel: null, outcome: o, reached: reachedOf(o), skills };
  }
  const level = (final ? r.finalOverall : c.overall) ?? null;
  const sublevel = mode === "placement" ? (c.placement?.sublevel ?? null) : null;
  return { mode, claimedLevel: input.claimedLevel, final, level, sublevel, outcome: null, reached: null, skills };
}

/**
 * A Teil result for the caller (verification or Abschlusstest): no letters; the outcome PASS or FAIL by the 200-point
 * rule (the teacher's once final), INCONCLUSIVE while a module was never sat and the teacher has not closed the
 * result, null while a task waits for its bands. `reached` is "passed"; each section's `reached` is its module at its
 * minimum. A Teil result is never recomputed after FINAL (plan D16), so the numbers are the ones signed.
 */
function teilIntegrationResult(
  mode: IntegrationResult["mode"],
  claimedLevel: string | null,
  final: boolean,
  finalOutcome: string | null,
  teil: TeilResult,
): IntegrationResult {
  const decided = final ? finalOutcome : teil.outcome;
  const outcome: IntegrationResult["outcome"] = decided === "PASS" || decided === "FAIL" ? decided : teil.open ? "INCONCLUSIVE" : null;
  const skills: Record<string, IntegrationSkill> = {};
  const scored: IntegrationScores["skills"] = {};
  for (const s of teil.skills) {
    const section = TEIL_SECTION[s.skill];
    skills[section] = { level: null, reached: s.reached, verdict: s.reached === null ? null : s.reached ? "PASS" : "FAIL" };
    if (s.score !== null && s.reached !== null) scored[section] = { points: displayScore(s.score), max: s.weight, minimum: s.minimum, reached: s.reached };
  }
  const scores: IntegrationScores | null = teil.total === null ? null : { total: displayScore(teil.total), max: teil.max, band: teil.band, skills: scored };
  return { mode, claimedLevel, final, level: null, sublevel: null, outcome, reached: reachedOf(outcome), skills, scores };
}

/** What the GET returns and the webhook carries, one shape for both. */
export type CandidateStatusBody = {
  candidateId: string;
  externalId: string;
  status: IntegrationStatus;
  link: string | null;
  expiresAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  result: IntegrationResult | null;
  reportUrl: string;
};

/** Webhooks fire for these statuses (a change to any of them is delivered once). */
export const WEBHOOK_STATUSES: readonly IntegrationStatus[] = ["started", "submitted", "graded", "reviewed", "expired"];

/** Give up on one change after this many failed deliveries; the caller still has the GET. */
export const WEBHOOK_MAX_ATTEMPTS = 10;

/** Backoff after the n-th failure (1-based): 1, 2, 4, ... minutes, at most 6 hours. */
export function webhookBackoffMs(failures: number): number {
  const minutes = Math.min(2 ** Math.max(0, failures - 1), 360);
  return minutes * 60_000;
}

/**
 * The webhook signature header: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`.
 * The receiver recomputes it over the raw body and refuses old timestamps.
 */
export function webhookSignature(secret: string, body: string, unixSeconds: number): string {
  const mac = createHmac("sha256", secret).update(`${unixSeconds}.${body}`).digest("hex");
  return `t=${unixSeconds},v1=${mac}`;
}

/** Checks a signature header the way a receiver should (used by the tests and documented for the CRM). */
export function verifyWebhookSignature(secret: string, body: string, header: string | null, nowSeconds: number, toleranceSeconds = 300): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > toleranceSeconds || !parts.v1) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`).digest("hex"));
  const offered = Buffer.from(parts.v1);
  return expected.length === offered.length && timingSafeEqual(expected, offered);
}
