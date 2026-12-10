import { createHmac, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assessmentLinks, assessments, auditLogs, candidates, examAssessments, examBlueprints, messageOutbox } from "@/db/schema";
import { mintToken, safeEqual, sha256 } from "@/lib/auth";
import type { CandidateLocale } from "@/i18n/locale";
import { candidateExamName } from "@/lib/exam/candidate-exam-name";
import { isCourseForm, singleInviteForm } from "@/lib/exam/course/forms";
import type { CourseForm, CourseKey } from "@/lib/exam/course/types";
import type { BlueprintConfig } from "@/lib/exam/blueprint";
import { PRESETS } from "@/lib/proctor/policy";
import { teilSnapshot, type ResolvedTeilConfig } from "@/lib/exam/teil/config";
import { teilPlacementSnapshot, type ResolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { teilInvitationName, teilNameLocale } from "@/lib/exam/teil/templates";
import type { Cefr } from "@/lib/exam/types";
import { outboxLinkPlaceholder } from "@/lib/outbox";
import { resolveSigningSecret } from "@/lib/signing-secret";
import { courseFormsSeenBy } from "@/server/exam-exposure";

/**
 * Invites one student to one exam. Shared by the panel, the seed and the dev
 * scripts so there is exactly one place that knows what an invitation is.
 *
 * The blueprint's config is copied onto the assessment here. That copy is the
 * exam this student takes, whatever happens to the blueprint afterwards.
 *
 * Nothing is e-mailed: the row in message_outbox is the future mail path and
 * nothing reads it yet; its body names the invitation where the link goes
 * (outboxLinkPlaceholder), never the link. The school shares each link
 * itself, so the link must stay retrievable for the panel (inviteLink), while
 * the database still only holds the token's hash: the raw token is an HMAC of
 * the link row's id under the server's secret, so a database read alone never
 * yields it.
 */

export const LINK_TTL_DAYS = 14;

export type InviteInput = {
  orgId: string;
  blueprintId: string;
  /**
   * Null on a nameless link (the invite wizard's "Link oluştur", 2026-12-07): the student types the name on the first
   * page (src/lib/student-name.ts, readSelfName). Such an invitation has no e-mail either, so no outbox row.
   */
  fullName: string | null;
  email: string | null;
  claimedLevel: Cefr | null;
  locale: CandidateLocale;
  invitedBy: string | null;
  baseUrl?: string;
  ttlDays?: number;
  /** The exam's window (src/lib/exam-window): not before this instant (default: open now), last entry at `expiresAt` (default: ttlDays from now). */
  notBefore?: Date | null;
  expiresAt?: Date;
  /** This student's level shift (-1 easier, 1 harder), written into their copy of the exam; omitted keeps the exam's own. */
  difficultyOffset?: -1 | 0 | 1;
  /**
   * Course tests (spec 2026-10-28): the form this student sits, written into
   * their copy of the exam. Omitted or null: the form they have not seen yet,
   * else A (a list of students chooses per row, see course/forms.ts).
   */
  courseForm?: CourseForm | null;
  /**
   * A Teil exam (plan 2026-12-04, P6.3): the level, modules, frozen parts and sittings this student sits
   * (`freezeTeil`), written into their copy of the exam with `teilSnapshot`. Only on the published Teil exam of the
   * same purpose (teil/templates.ts). A verification claims the Teil level; a final exam claims none and has no form.
   */
  teil?: ResolvedTeilConfig;
  /**
   * The placement on Teil sets (plan 2026-12-04-teil-placement, P3): the frozen placement parts
   * (`freezeTeilPlacement`), written into the student's copy with `teilPlacementSnapshot`. Only on the published Teil
   * placement (teil/templates.ts), never together with `teil`; a placement claims no level.
   */
  teilPlacement?: ResolvedTeilPlacement;
  /**
   * A manager's own try-out ("Test sınavı", 2026-12-11): the invitation is marked as a test (`assessments.is_test`) and
   * its copy of the exam runs with proctoring off (`testSnapshot`), whatever the exam's own policy says.
   */
  isTest?: boolean;
};

/** The exam copy a test invitation is written with: the exam as it is, proctoring off (no camera, microphone, screen share, fullscreen or recording). */
export function testSnapshot(config: BlueprintConfig): BlueprintConfig {
  return { ...config, proctoring: PRESETS.OFF };
}

export type InviteResult =
  /** `outboxId`: null for an invitation without an e-mail address (a nameless link), which has nothing to send. */
  | { ok: true; assessmentId: string; candidateId: string; rawToken: string; url: string; expiresAt: Date; notBefore: Date | null; courseForm?: CourseForm; outboxId: string | null }
  | { ok: false; code: "BLUEPRINT_NOT_FOUND" | "NOT_PUBLISHED" | "CLAIM_REQUIRED" };

/**
 * The exam link's raw token for one link row: 32 bytes of HMAC-SHA256 of the
 * row's id, base64url, the same shape as a random token. Without the secret
 * it cannot be computed from the id.
 */
export function examLinkToken(linkId: string, secret: string): string {
  return createHmac("sha256", secret).update(`kademe:exam-link:v1:${linkId}`).digest("base64url");
}

/**
 * The secret links are derived with, or null where the server has none (a
 * production without AUTH_SECRET). Inviting never depends on it: without it
 * the token is random, as before, and the panel says the link cannot be
 * shown again.
 */
function linkSecret(): string | null {
  try {
    return resolveSigningSecret(process.env);
  } catch {
    return null;
  }
}
const origin = (baseUrl?: string) => baseUrl ?? process.env.APP_ORIGIN ?? "http://localhost:3100";
export const examLinkUrl = (raw: string, baseUrl?: string) => `${origin(baseUrl)}/a/${raw}`;

/** The outbox message, with `link` where the student's link goes. The exam needs a computer (desktop only, 2026-10-14). */
function inviteBody(input: Pick<InviteInput, "fullName" | "locale">, examName: string, link: string): string {
  const name = input.fullName?.trim() ?? "";
  switch (input.locale) {
    case "en":
      return [name ? `Hello ${name},` : "Hello,", `Your German exam "${examName}" is ready. To start: ${link}`, "Please open the link on a computer; the exam does not run on a phone or tablet."].join("\n\n");
    case "de":
      return [name ? `Hallo ${name},` : "Hallo,", `Ihre Deutschprüfung "${examName}" ist bereit. Zum Starten: ${link}`, "Bitte öffnen Sie den Link an einem Computer; die Prüfung läuft nicht auf einem Handy oder Tablet."].join("\n\n");
    case "es":
      return [name ? `Hola ${name},` : "Hola,", `Su examen de alemán "${examName}" está listo. Para empezar: ${link}`, "Abra el enlace en un ordenador; el examen no funciona en un móvil ni en una tableta."].join("\n\n");
    case "ar":
      return [name ? `مرحباً ${name}،` : "مرحباً،", `امتحان اللغة الألمانية "${examName}" جاهز. للبدء: ${link}`, "يرجى فتح الرابط على جهاز كمبيوتر؛ لا يعمل الامتحان على الهاتف أو الجهاز اللوحي."].join("\n\n");
    case "tr":
      return [name ? `Merhaba ${name},` : "Merhaba,", `"${examName}" Almanca sınavınız hazır. Başlamak için: ${link}`, "Linki bir bilgisayarda açın; sınav telefon veya tablette çalışmaz."].join("\n\n");
  }
}

/** The outbox subject line, in the student's language. */
function inviteSubject(locale: CandidateLocale, examName: string): string {
  switch (locale) {
    case "en":
      return `Your German exam: ${examName}`;
    case "de":
      return `Ihre Deutschprüfung: ${examName}`;
    case "es":
      return `Su examen de alemán: ${examName}`;
    case "ar":
      return `امتحان اللغة الألمانية: ${examName}`;
    case "tr":
      return `Almanca sınavınız: ${examName}`;
  }
}

/** The form of a course test invitation: the one asked for, else the one this student has not seen, else A. */
async function courseFormFor(input: InviteInput, key: CourseKey): Promise<CourseForm> {
  if (isCourseForm(input.courseForm)) return input.courseForm;
  const seen = await courseFormsSeenBy(input.orgId, [input.email], key);
  return singleInviteForm(seen.get(input.email?.trim().toLowerCase() ?? "") ?? new Set());
}

export async function createInvitation(input: InviteInput): Promise<InviteResult> {
  const [blueprint] = await db
    .select()
    .from(examBlueprints)
    .where(and(eq(examBlueprints.id, input.blueprintId), eq(examBlueprints.orgId, input.orgId)));
  if (!blueprint) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  if (blueprint.status !== "PUBLISHED") return { ok: false, code: "NOT_PUBLISHED" };
  // One invitation never mixes engines: a Teil exam and the Teil placement are two different exams.
  if (input.teil && input.teilPlacement) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  if (input.teil) return createTeilInvitation(input, blueprint, input.teil);
  if (input.teilPlacement) return createTeilPlacementInvitation(input, blueprint, input.teilPlacement);
  // A Teil exam or the Teil placement (or a copy of one) is only ever sat with its parts frozen in: without them its
  // placeholder sections would run on the old engine.
  if (blueprint.config.teil || blueprint.config.teilPlacement) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  if (blueprint.mode === "LEVEL_VERIFICATION" && !input.claimedLevel) return { ok: false, code: "CLAIM_REQUIRED" };

  // Only a verification has a claim; a course test never needs one (spec 2026-10-28). It sits one of
  // its two forms instead. A COURSE_TEST blueprint that does not say which course it is cannot be
  // served, so nobody is invited to it.
  const claimedLevel = blueprint.mode === "LEVEL_VERIFICATION" ? input.claimedLevel : null;
  const course = blueprint.mode === "COURSE_TEST" ? blueprint.config.course : undefined;
  if (blueprint.mode === "COURSE_TEST" && !course) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  const courseForm = course ? await courseFormFor(input, course.key) : null;
  const shifted = input.difficultyOffset === undefined ? blueprint.config : { ...blueprint.config, difficultyOffset: input.difficultyOffset };
  const snapshot = course && courseForm ? { ...shifted, course: { ...course, form: courseForm } } : shifted;

  const written = await writeInvitation(input, {
    blueprint,
    snapshot,
    storedName: blueprint.name,
    claimedLevel,
    auditExtra: course && courseForm ? { course: course.key, form: courseForm } : {},
  });
  return { ...written, ...(courseForm ? { courseForm } : {}) };
}

type Blueprint = typeof examBlueprints.$inferSelect;

/**
 * A Teil invitation (plan 2026-12-04, P6.3): only on the published Teil exam of the same purpose, so one invitation
 * never mixes engines. The student's copy is `teilSnapshot` (the modules as sections, `teil` frozen, no course and no
 * level shift); a verification claims the Teil level, a final exam none; the stored name is the Teil name in the
 * language the exam was published in.
 */
async function createTeilInvitation(input: InviteInput, blueprint: Blueprint, teil: ResolvedTeilConfig): Promise<InviteResult> {
  const mode = teil.purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST";
  if (blueprint.mode !== mode || blueprint.config.teil?.purpose !== teil.purpose) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  return writeInvitation(input, {
    blueprint,
    snapshot: teilSnapshot(blueprint.config, teil),
    storedName: teilInvitationName(teil.purpose, teil.level, teilNameLocale(teil.purpose, blueprint.name)),
    claimedLevel: teil.purpose === "VERIFICATION" ? teil.level : null,
    auditExtra: { teil: { purpose: teil.purpose, level: teil.level, modules: teil.modules } },
  });
}

/**
 * A placement on Teil sets (plan 2026-12-04-teil-placement, P3): only on the published Teil placement (mode PLACEMENT,
 * `teilPlacement` without parts), so one invitation never mixes engines. The student's copy is `teilPlacementSnapshot`
 * (the five placement sections, the parts frozen, no level shift); no claim; the stored name is the published exam's,
 * the placement's own name, so the student and the panel read it as today's placement.
 */
async function createTeilPlacementInvitation(input: InviteInput, blueprint: Blueprint, tp: ResolvedTeilPlacement): Promise<InviteResult> {
  if (blueprint.mode !== "PLACEMENT" || !blueprint.config.teilPlacement || blueprint.config.teil) return { ok: false, code: "BLUEPRINT_NOT_FOUND" };
  return writeInvitation(input, {
    blueprint,
    snapshot: teilPlacementSnapshot(blueprint.config, tp),
    storedName: blueprint.name,
    claimedLevel: null,
    auditExtra: { teilPlacement: { version: tp.version } },
  });
}

/** The rows of one invitation, in one transaction: candidate, assessment, the student's copy, link, outbox, audit. */
async function writeInvitation(
  input: InviteInput,
  w: { blueprint: Blueprint; snapshot: BlueprintConfig; storedName: string; claimedLevel: Cefr | null; auditExtra: Record<string, unknown> },
): Promise<Extract<InviteResult, { ok: true }>> {
  const { blueprint, claimedLevel } = w;
  const snapshot = input.isTest ? testSnapshot(w.snapshot) : w.snapshot;
  // A template's default name is shown in the student's own language, as on the exam screen.
  const shownName = candidateExamName(w.storedName, input.locale);
  const linkId = randomUUID();
  const s = linkSecret();
  const raw = s ? examLinkToken(linkId, s) : mintToken().raw;
  const expiresAt = input.expiresAt ?? new Date(Date.now() + (input.ttlDays ?? LINK_TTL_DAYS) * 86_400_000);
  const notBefore = input.notBefore ?? null;
  const url = examLinkUrl(raw, input.baseUrl);
  // A nameless link has no address: nothing to write to the outbox, nothing to send.
  const fullName = input.fullName?.trim() || null;
  const email = input.email?.trim() || null;
  const outboxId = email ? randomUUID() : null;

  const result = await db.transaction(async (tx) => {
    const [candidate] = await tx
      .insert(candidates)
      .values({ orgId: input.orgId, fullName, email })
      .returning();
    const [assessment] = await tx
      .insert(assessments)
      .values({
        orgId: input.orgId,
        candidateId: candidate.id,
        solution: "LANGUAGE_EXAM",
        locale: input.locale,
        invitedBy: input.invitedBy,
        isTest: input.isTest === true,
      })
      .returning();
    await tx.insert(examAssessments).values({
      assessmentId: assessment.id,
      blueprintId: blueprint.id,
      blueprintName: w.storedName,
      blueprintSnapshot: snapshot,
      mode: blueprint.mode,
      claimedLevel,
    });
    await tx.insert(assessmentLinks).values({
      id: linkId,
      assessmentId: assessment.id,
      tokenHash: sha256(raw),
      status: "NOT_STARTED",
      expiresAt,
      notBefore,
      attemptsAllowed: 1,
    });
    if (outboxId && email) {
      await tx.insert(messageOutbox).values({
        id: outboxId,
        orgId: input.orgId,
        kind: "INVITE",
        toEmail: email,
        subject: inviteSubject(input.locale, shownName),
        body: inviteBody(input, shownName, outboxLinkPlaceholder(assessment.id)),
      });
    }
    await tx.insert(auditLogs).values({
      orgId: input.orgId,
      actorId: input.invitedBy,
      action: "student.invite",
      subjectType: "assessment",
      subjectId: assessment.id,
      meta: { blueprintId: blueprint.id, mode: blueprint.mode, claimedLevel, ...(fullName ? {} : { nameless: true }), ...(input.isTest ? { test: true } : {}), ...w.auditExtra },
    });
    return { assessmentId: assessment.id, candidateId: candidate.id };
  });
  return { ok: true, ...result, rawToken: raw, url, expiresAt, notBefore, outboxId };
}

export type InviteLinkResult =
  | { ok: true; url: string; expiresAt: Date }
  /**
   * NOT_FOUND: no such exam invitation in this organisation. USED: the exam is
   * finished, the link opens nothing. EXPIRED: past its last day or replaced.
   * NOT_RECOVERABLE: an invitation from before links were derived (its token
   * was random and only its hash is stored), or the server's secret changed.
   */
  | { ok: false; code: "NOT_FOUND" | "USED" | "EXPIRED" | "NOT_RECOVERABLE" };

/** Which link of an invitation the panel may hand out again, pure. */
export function linkVerdict(
  link: { id: string; tokenHash: string; status: string; expiresAt: Date },
  now: Date,
  secretValue: string,
): { ok: true; raw: string } | { ok: false; code: "USED" | "EXPIRED" | "NOT_RECOVERABLE" } {
  if (link.status === "COMPLETED") return { ok: false, code: "USED" };
  if (link.status === "EXPIRED" || link.expiresAt.getTime() <= now.getTime()) return { ok: false, code: "EXPIRED" };
  const raw = examLinkToken(link.id, secretValue);
  return safeEqual(sha256(raw), link.tokenHash) ? { ok: true, raw } : { ok: false, code: "NOT_RECOVERABLE" };
}

/**
 * The live link of one exam invitation, again, for the panel's "Linki
 * kopyala". Only the organisation's own exam invitation, only while the link
 * still opens the exam (not started or in progress, before its last day).
 * Each reveal is written to the audit log.
 */
export async function inviteLink(input: { orgId: string; assessmentId: string; actorId: string; baseUrl?: string; now?: Date }): Promise<InviteLinkResult> {
  const rows = await db
    .select({ id: assessmentLinks.id, tokenHash: assessmentLinks.tokenHash, status: assessmentLinks.status, expiresAt: assessmentLinks.expiresAt })
    .from(assessmentLinks)
    .innerJoin(assessments, eq(assessments.id, assessmentLinks.assessmentId))
    .where(and(eq(assessmentLinks.assessmentId, input.assessmentId), eq(assessments.orgId, input.orgId), eq(assessments.solution, "LANGUAGE_EXAM")));
  // At most one link is not EXPIRED (one_active_link_per_assessment); replaced ones stay as EXPIRED rows.
  const link = rows.find((r) => r.status !== "EXPIRED") ?? rows[0] ?? null;
  if (!link) return { ok: false, code: "NOT_FOUND" };
  const s = linkSecret();
  if (!s) return { ok: false, code: "NOT_RECOVERABLE" };
  const verdict = linkVerdict(link, input.now ?? new Date(), s);
  if (!verdict.ok) return verdict;
  await db.insert(auditLogs).values({
    orgId: input.orgId,
    actorId: input.actorId,
    action: "student.link.show",
    subjectType: "assessment",
    subjectId: input.assessmentId,
    meta: null,
  });
  return { ok: true, url: examLinkUrl(verdict.raw, input.baseUrl), expiresAt: link.expiresAt };
}
