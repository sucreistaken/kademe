"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { examBlueprints } from "@/db/schema";
import { bankCoverage } from "@/lib/exam/blueprint";
import { isCefr } from "@/lib/exam/cefr";
import { assignCourseForms, isCourseForm } from "@/lib/exam/course/forms";
import type { CourseForm, CourseKey } from "@/lib/exam/course/types";
import { parseExamChoice } from "@/lib/exam/exam-choice";
import { freezeTeil } from "@/lib/exam/teil/config";
import { freezeTeilPlacement, teilPlacementEnabled, teilPlacementMinutes, teilPlacementRoute, type ResolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { teilDeferredParts, teilLevelsStock } from "@/lib/exam/teil/stock";
import { isTeilLevel } from "@/lib/exam/teil/template";
import { isTeilTemplateKey, teilExamTemplate, teilInvitationName, teilPlacementTemplate } from "@/lib/exam/teil/templates";
import type { TeilLevel } from "@/lib/exam/teil/types";
import { readyTemplateByKey } from "@/lib/exam/templates";
import type { Cefr } from "@/lib/exam/types";
import { resolveWindow, type WindowFault, type WindowInput } from "@/lib/exam-window";
import { managerLocale } from "@/i18n/manager-locale";
import { DEFAULT_CANDIDATE_LOCALE, isCandidateLocale, type CandidateLocale, contentLocale } from "@/i18n/locale";
import { courseFormsSeenBy } from "@/server/exam-exposure";
import { bankCounts } from "@/server/panel";
import { createInvitation } from "@/server/invite";
import { sendOutboxAfterResponse, type OutboxSend } from "@/server/mail";
import { requireUser } from "@/server/session";
import { teilStockCounts } from "@/server/teil-sets";
import { ensureTemplateBlueprint } from "@/server/template-blueprint";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import { PLACEMENT_TEMPLATE_KEY } from "./placement-plan";
import { testRow } from "./test-link";
import { claimFor, linkCount, listWait, MAX_LIST_TEXT, namelessRows, parseStudentRows, type StudentRow } from "./rows";
import { cleanTeilRequest, teilLevelPlans, teilRowLevel, teilTargetOf, type TeilInviteRequest, type TeilTarget } from "./teil-plan";

export type InviteStudentsInput = {
  /** The pasted or uploaded list, as the manager sees it; the server parses it again. Ignored when `links` is given. */
  text: string;
  /**
   * "Link oluştur" (owner request 2026-12-07): this many nameless links, 1 to MAX_LINKS, in place of the list. Each is
   * one single-use invitation without a name or e-mail; its student types the name on the first page. Omitted or null:
   * the list in `text`.
   */
  links?: number | null;
  /** An exam-choice value (src/lib/exam/exam-choice). */
  exam: string;
  /** Verification exams: the claim for every row that does not name its own. */
  claimed: string | null;
  /** The language the student sees the exam and the invitation in. */
  locale: CandidateLocale;
  /** The exam window as typed (school time); omitted: open now, last entry in 14 days. The server resolves it again. */
  window?: WindowInput;
  /** Verification exams: one CEFR level easier (-1) or harder (1) for these students; omitted keeps the exam's own. */
  shift?: -1 | 0 | 1 | null;
  /** Course tests (spec 2026-10-28): force form A or B for every row; omitted or null alternates A, B, A, B (a returning student gets the unseen one). */
  courseForm?: "A" | "B" | null;
  /**
   * The Teil exam (plan 2026-12-04, P6.4), on the level check, an Abschlusstest course or the Teil final exam (C1):
   * the modules for the whole list, the previous exam by choice, the final exam's level (the course's own level wins).
   * The server counts the stock again and routes each row by its level (`teilRoute`); omitted or null: the old path.
   */
  teil?: TeilInviteRequest | null;
  /**
   * The placement (plan 2026-12-04-teil-placement, P3): the teacher chose the previous placement test over the one on
   * Teil sets. Only `true` counts. The server routes the list on its own stock count (`teilPlacementRoute`), and only
   * while TEIL_PLACEMENT is on; otherwise this is ignored and the placement runs as before.
   */
  placementPreferOld?: boolean | null;
  /**
   * "Test sınavı" (2026-12-11): the manager's own try-out. One link named "Test <day time>" in place of the list, the
   * exam copy runs with proctoring off, and the invitation is marked as a test (`assessments.is_test`). Only `true`
   * counts; `text` and `links` are ignored.
   */
  test?: boolean | null;
};

/** TEIL_STOCK: a Teil row whose level has no stocked exam and no previous one (the C1 Abschlusstest). */
export type InviteFailure = "BLUEPRINT_NOT_FOUND" | "NOT_PUBLISHED" | "CLAIM_REQUIRED" | "GENERIC" | "TEIL_STOCK";

export type InviteStudentsResult =
  | {
      ok: true;
      examName: string;
      /**
       * `form`: a course test only, the form this student was given. `minutes`: a Teil exam only, its length for this
       * student. `nameless`: a nameless link (`line` is its number, the name and e-mail are empty).
       */
      created: Array<{ line: number; fullName: string; email: string; url: string; expiresAt: string; notBefore: string | null; form?: CourseForm; minutes?: number; nameless?: true }>;
      failed: Array<{ line: number; fullName: string; email: string; code: InviteFailure; nameless?: true }>;
      /** The invitations also go out by e-mail (the server has SMTP settings, src/server/mail.ts). */
      mailed: boolean;
    }
  | { ok: false; code: "LIST" | "EXAM" | "CLAIM_REQUIRED" | "COVERAGE" | "TEMPLATE_COVERAGE" | "GENERIC" }
  | { ok: false; code: "WINDOW"; fault: WindowFault };

/**
 * The form of every row of a course test list, in list order: the forced one,
 * else A, B, A, B around what each student (same e-mail) already sat in this
 * school (course/forms.ts). Nothing is looked up when a form is forced, nor
 * for nameless links: without an e-mail nobody can be recognised.
 */
async function courseFormsFor(orgId: string, key: CourseKey, rows: ReadonlyArray<{ email: string }>, forced: CourseForm | null): Promise<CourseForm[]> {
  const emails = rows.map((r) => r.email).filter((e) => e.trim() !== "");
  const seen = forced || emails.length === 0 ? new Map<string, Set<CourseForm>>() : await courseFormsSeenBy(orgId, emails, key);
  return assignCourseForms(rows.map((r) => seen.get(r.email.trim().toLowerCase()) ?? new Set<CourseForm>()), forced);
}

/**
 * The placement parts a placement list freezes (plan 2026-12-04-teil-placement, T10), or null for today's placement:
 * routed on the server's own stock count, never the wizard's. With the switch off nothing is counted at all, so the
 * placement runs exactly as before the Teil placement.
 */
async function teilPlacementFor(orgId: string, preferOld: unknown): Promise<ResolvedTeilPlacement | null> {
  if (!teilPlacementEnabled()) return null;
  const route = teilPlacementRoute({ counts: await teilStockCounts(orgId), preferOld: preferOld === true });
  return route.engine === "TEIL" ? freezeTeilPlacement() : null;
}

/**
 * The rows to invite: N nameless links when `links` is given (a whole number 1 to MAX_LINKS, anything else invites
 * nobody), else the list parsed again with the wizard's rules (the manager's language decides the capitals of a
 * lower-case name, as in the wizard's preview). Null when nothing can be invited; the wizard showed the same reason.
 */
async function inviteRows(input: InviteStudentsInput): Promise<StudentRow[] | null> {
  if (input?.test === true) return [testRow(new Date(), ORG_TIMEZONE)];
  if (input?.links !== undefined && input?.links !== null) {
    const n = linkCount(input.links);
    return n ? namelessRows(n) : null;
  }
  const text = typeof input?.text === "string" ? input.text.slice(0, MAX_LIST_TEXT) : "";
  const parsed = parseStudentRows(text, contentLocale(await managerLocale()));
  return listWait(parsed) ? null : parsed.rows;
}

/** A nameless link's row: a list row always has an e-mail. Its invitation stores no name and no e-mail (null, not ""). */
const isNamelessRow = (row: Pick<StudentRow, "email" | "fullName">) => row.email.trim() === "" && row.fullName.trim() === "";
const nameOf = (row: StudentRow) => row.fullName.replace(/\s+/g, " ").trim();
const nameless = (row: StudentRow) => (isNamelessRow(row) ? { nameless: true as const } : {});
/** What createInvitation stores for a row: its name and e-mail, or nothing for a nameless link. */
const person = (row: StudentRow) => (isNamelessRow(row) ? { fullName: null, email: null } : { fullName: nameOf(row), email: row.email });

/** The posted window with only strings in it (a server action's input is not typed at runtime). */
function cleanWindow(w: unknown): WindowInput {
  const moment = (m: unknown) => {
    const v = m as { date?: unknown; time?: unknown } | null | undefined;
    if (v == null) return null;
    // Anything that is not a pair of strings fails the window's own check rather than reading as "now".
    return { date: typeof v.date === "string" ? v.date : "", time: typeof v.time === "string" ? v.time : "" };
  };
  const raw = (w ?? {}) as { start?: unknown; end?: unknown };
  return { start: moment(raw.start), end: moment(raw.end) };
}

/**
 * Invites every student of the list to one exam and hands every link back.
 * Nothing is e-mailed; the school shares the links (the result screen and the
 * student list both offer them). The list is parsed again here with the same
 * rules the wizard showed, and a list with any marked row invites nobody. The
 * bank is checked for the exam (and every claim on the list) before anything
 * is written, so no student meets an empty section. A ready template is
 * published on its first use after the editor's coverage check. Each student
 * is one invitation of its own; one that fails is reported on its line and
 * the others stand.
 *
 * A course test (spec 2026-10-28) has no claim; each student is given one of
 * its two forms (course/forms.ts): the one the teacher forced, else A, B, A,
 * B in the order of the list, except a returning student, who gets the form
 * they have not seen.
 */
export async function inviteStudentsAction(input: InviteStudentsInput): Promise<InviteStudentsResult> {
  const user = await requireUser("student:invite");
  const rows = await inviteRows(input);
  if (!rows) return { ok: false, code: "LIST" };
  const choice = parseExamChoice(typeof input.exam === "string" ? input.exam : "");
  if (!choice) return { ok: false, code: "EXAM" };
  const batch: Cefr | null = isCefr(input.claimed) ? input.claimed : null;
  const locale: CandidateLocale = isCandidateLocale(input.locale) ? input.locale : DEFAULT_CANDIDATE_LOCALE;
  // The window is checked before anything is published or written.
  const window = resolveWindow(cleanWindow(input.window), { now: new Date() });
  if (!window.ok) return { ok: false, code: "WINDOW", fault: window.fault };

  if (choice.kind === "template") {
    const teil = cleanTeilRequest(input.teil);
    const target = teil ? teilTargetOf(choice.key, teil) : null;
    if (target && teil) return inviteTeil({ user, rows, target, teil, batch, locale, window, shift: input.shift, courseForm: input.courseForm, isTest: input.test === true });
    // The Teil exams are reached only through a Teil request.
    if (isTeilTemplateKey(choice.key)) return { ok: false, code: "EXAM" };
  }

  let bp: typeof examBlueprints.$inferSelect | undefined;
  const teilPlacement = choice.kind === "template" && choice.key === PLACEMENT_TEMPLATE_KEY ? await teilPlacementFor(user.orgId, input.placementPreferOld) : null;
  if (choice.kind === "template") {
    const template = teilPlacement ? teilPlacementTemplate() : readyTemplateByKey(choice.key);
    if (!template) return { ok: false, code: "EXAM" };
    // Asked before anything is published, so a missing claim publishes nothing.
    if (template.mode === "LEVEL_VERIFICATION" && rows.some((r) => !claimFor(r, template.mode, batch))) return { ok: false, code: "CLAIM_REQUIRED" };
    const ensured = await ensureTemplateBlueprint(user.orgId, user.id, template, contentLocale(await managerLocale()));
    if (!ensured.ok) return { ok: false, code: ensured.code };
    bp = ensured.blueprint;
  } else {
    [bp] = await db.select().from(examBlueprints).where(eq(examBlueprints.id, choice.id));
    if (!bp || bp.orgId !== user.orgId || bp.status !== "PUBLISHED") return { ok: false, code: "EXAM" };
  }
  const exam = bp;
  const isTest = input.test === true;
  const claims = rows.map((r) => claimFor(r, exam.mode, batch));
  if (exam.mode === "LEVEL_VERIFICATION" && claims.some((c) => !c)) return { ok: false, code: "CLAIM_REQUIRED" };
  // The difficulty the manager chose for this list; only verification exams take one.
  const shift = exam.mode === "LEVEL_VERIFICATION" && (input.shift === -1 || input.shift === 0 || input.shift === 1) ? input.shift : undefined;
  const config = shift === undefined ? exam.config : { ...exam.config, difficultyOffset: shift };
  const counts = await bankCounts(user.orgId);
  for (const claim of new Set(claims)) {
    if (!bankCoverage(counts, config, exam.mode, claim).ok) return { ok: false, code: "COVERAGE" };
  }
  // A course test gives each student a form: forced for all, else alternating down the list around what they sat before.
  const courseKey = exam.mode === "COURSE_TEST" ? exam.config.course?.key : undefined;
  if (exam.mode === "COURSE_TEST" && !courseKey) return { ok: false, code: "EXAM" };
  const forms = courseKey ? await courseFormsFor(user.orgId, courseKey, rows, isCourseForm(input.courseForm) ? input.courseForm : null) : null;
  // A Teil placement's length depends on the student's level; the message names the longest route, as the consent screen does.
  const placementMinutes = teilPlacement ? teilPlacementMinutes().max : null;

  const created: Extract<InviteStudentsResult, { ok: true }>["created"] = [];
  const failed: Extract<InviteStudentsResult, { ok: true }>["failed"] = [];
  const mail: OutboxSend[] = [];
  for (const [i, row] of rows.entries()) {
    const fullName = nameOf(row);
    try {
      const r = await createInvitation({ orgId: user.orgId, blueprintId: exam.id, ...person(row), claimedLevel: claims[i], locale, invitedBy: user.id, notBefore: window.notBefore, expiresAt: window.expiresAt, difficultyOffset: shift, ...(isTest ? { isTest } : {}), ...(forms ? { courseForm: forms[i] } : {}), ...(teilPlacement ? { teilPlacement } : {}) });
      if (r.ok && r.outboxId) mail.push({ id: r.outboxId, assessmentId: r.assessmentId, link: r.url });
      if (r.ok) created.push({ line: row.line, fullName, email: row.email, url: r.url, expiresAt: r.expiresAt.toISOString(), notBefore: r.notBefore?.toISOString() ?? null, ...(r.courseForm ? { form: r.courseForm } : {}), ...(placementMinutes ? { minutes: placementMinutes } : {}), ...nameless(row) });
      else failed.push({ line: row.line, fullName, email: row.email, code: r.code, ...nameless(row) });
    } catch {
      failed.push({ line: row.line, fullName, email: row.email, code: "GENERIC", ...nameless(row) });
    }
  }
  if (created.length) revalidatePath("/exam/students");
  const mailed = sendOutboxAfterResponse(mail);
  return { ok: true, examName: exam.name, created, failed, mailed };
}

type Created = Extract<InviteStudentsResult, { ok: true }>["created"];
type Failed = Extract<InviteStudentsResult, { ok: true }>["failed"];
type Blueprint = typeof examBlueprints.$inferSelect;

/**
 * A list on an exam with a Teil path (plan 2026-12-04, P6.4, decision D3). Each row's level (its claim, or the final
 * exam's level) is routed on the server's own stock count: TEIL rows get the Teil exam of the purpose with the chosen
 * modules frozen in; OLD rows get the previous exam exactly as the old path gives it (claim, level shift, bank check,
 * course forms); NONE rows (no stock and no previous exam: the C1 Abschlusstest) fail with TEIL_STOCK and the others
 * stand. Everything that can refuse the whole list (a missing claim, the previous exam's bank) is checked before
 * anyone is invited.
 */
async function inviteTeil(a: {
  user: { id: string; orgId: string };
  rows: StudentRow[];
  target: TeilTarget;
  teil: TeilInviteRequest;
  batch: Cefr | null;
  locale: CandidateLocale;
  window: { notBefore: Date | null; expiresAt: Date };
  shift: InviteStudentsInput["shift"];
  courseForm: unknown;
  isTest: boolean;
}): Promise<InviteStudentsResult> {
  const { user, rows, target } = a;
  const levels = rows.map((r) => teilRowLevel(target, claimFor(r, "LEVEL_VERIFICATION", a.batch)));
  if (levels.some((l) => !l)) return { ok: false, code: "CLAIM_REQUIRED" };
  const stock = teilLevelsStock(await teilStockCounts(user.orgId));
  const plans = new Map(teilLevelPlans({ target, levels, request: a.teil, stock }).map((p) => [p.level, p]));
  const routeOf = (i: number) => plans.get(levels[i]!)!.route;
  const panel = contentLocale(await managerLocale());

  // The previous exam, for the rows that keep it, checked as the old path checks it.
  const oldRows = rows.flatMap((_, i) => (routeOf(i).engine === "OLD" ? [i] : []));
  let old: { bp: Blueprint; shift: -1 | 0 | 1 | undefined; forms: Map<number, CourseForm> } | null = null;
  if (oldRows.length) {
    const template = target.oldTemplate ? readyTemplateByKey(target.oldTemplate) : null;
    if (!template) return { ok: false, code: "EXAM" };
    const ensured = await ensureTemplateBlueprint(user.orgId, user.id, template, panel);
    if (!ensured.ok) return { ok: false, code: ensured.code };
    const bp = ensured.blueprint;
    const shift = bp.mode === "LEVEL_VERIFICATION" && (a.shift === -1 || a.shift === 0 || a.shift === 1) ? a.shift : undefined;
    const config = shift === undefined ? bp.config : { ...bp.config, difficultyOffset: shift };
    const counts = await bankCounts(user.orgId);
    for (const claim of new Set(oldRows.map((i) => claimFor(rows[i], bp.mode, a.batch)))) {
      if (!bankCoverage(counts, config, bp.mode, claim).ok) return { ok: false, code: "COVERAGE" };
    }
    const courseKey = bp.mode === "COURSE_TEST" ? bp.config.course?.key : undefined;
    if (bp.mode === "COURSE_TEST" && !courseKey) return { ok: false, code: "EXAM" };
    const forced = isCourseForm(a.courseForm) ? a.courseForm : null;
    const forms = courseKey ? await courseFormsFor(user.orgId, courseKey, oldRows.map((i) => rows[i]), forced) : [];
    old = { bp, shift, forms: new Map(forms.map((f, k) => [oldRows[k], f])) };
  }
  let teilBp: Blueprint | null = null;
  if (levels.some((_, i) => routeOf(i).engine === "TEIL")) {
    const ensured = await ensureTemplateBlueprint(user.orgId, user.id, teilExamTemplate(target.purpose), panel);
    if (!ensured.ok) return { ok: false, code: ensured.code };
    teilBp = ensured.blueprint;
  }

  const created: Created = [];
  const failed: Failed = [];
  const mail: OutboxSend[] = [];
  const common = { orgId: user.orgId, locale: a.locale, invitedBy: user.id, notBefore: a.window.notBefore, expiresAt: a.window.expiresAt, ...(a.isTest ? { isTest: true } : {}) };
  for (const [i, row] of rows.entries()) {
    const fullName = nameOf(row);
    const route = routeOf(i);
    const level = levels[i]!;
    if (route.engine === "NONE") {
      failed.push({ line: row.line, fullName, email: row.email, code: "TEIL_STOCK", ...nameless(row) });
      continue;
    }
    try {
      const teil = route.engine === "TEIL" && isTeilLevel(level) ? freezeTeil(target.purpose, level, route.modules, { defer: teilDeferredParts(stock[level]) }) : null;
      const form = old?.forms.get(i);
      const r =
        teil && teilBp
          ? await createInvitation({ ...common, blueprintId: teilBp.id, ...person(row), claimedLevel: target.purpose === "VERIFICATION" ? level : null, teil })
          : await createInvitation({ ...common, blueprintId: old!.bp.id, ...person(row), claimedLevel: claimFor(row, old!.bp.mode, a.batch), difficultyOffset: old!.shift, ...(form ? { courseForm: form } : {}) });
      if (!r.ok) {
        failed.push({ line: row.line, fullName, email: row.email, code: r.code, ...nameless(row) });
        continue;
      }
      if (r.outboxId) mail.push({ id: r.outboxId, assessmentId: r.assessmentId, link: r.url });
      const minutes = teil ? (plans.get(level)?.minutes ?? undefined) : undefined;
      created.push({ line: row.line, fullName, email: row.email, url: r.url, expiresAt: r.expiresAt.toISOString(), notBefore: r.notBefore?.toISOString() ?? null, ...(r.courseForm ? { form: r.courseForm } : {}), ...(minutes ? { minutes } : {}), ...nameless(row) });
    } catch {
      failed.push({ line: row.line, fullName, email: row.email, code: "GENERIC", ...nameless(row) });
    }
  }
  if (created.length) revalidatePath("/exam/students");
  const mailed = sendOutboxAfterResponse(mail);
  const firstLevel = levels.find((l): l is TeilLevel => !!l && isTeilLevel(l)) ?? "B1";
  return { ok: true, examName: old?.bp.name ?? teilInvitationName(target.purpose, firstLevel, panel), created, failed, mailed };
}
