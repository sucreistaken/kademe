import type { NextRequest } from "next/server";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { managerT } from "@/i18n/manager";
import { managerLocale } from "@/i18n/manager-locale";
import { can } from "@/lib/authorize";
import { listStudents } from "@/server/panel";
import { currentUser } from "@/server/session";
import { resultsCsv, resultsFileName } from "./csv";
import { loadIntegrityBriefs } from "@/components/panel/integrity/serious";
import { loadStudentExtras } from "./extras";
import { integrityCells } from "./integrity-columns";
import { filterStudents, parseTab } from "./filter";
import { levelLabel } from "@/lib/exam/level-label";
import { shownStudentName } from "@/lib/student-name";
import { teilResultText } from "@/components/panel/students/teil-row";
import { teilScoreText } from "@/components/panel/teil/numbers";
import { TEIL_WEIGHTS } from "@/lib/exam/teil/scoring";
import { TEIL_SECTION, type TeilSkill } from "@/lib/exam/teil/types";

export const dynamic = "force-dynamic";

/** "2026-10-14 09:58" in the school's zone: sorts as text and Excel reads it as a date. */
const stamp = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d) : "";

/**
 * The student list as a CSV file, for the list's current filter (tab and
 * search, the same query string the page uses). Taking results out of the
 * product needs "data:export" (the owner), not just the right to see the list,
 * and the export leaves a `students.export` audit row: the filter and the row
 * count, never a student's value.
 */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!can(user, "data:export")) return Response.json({ error: "forbidden" }, { status: 403 });

  const params = new URL(req.url).searchParams;
  const tab = parseTab(params.get("tab"));
  const q = (params.get("q") ?? "").slice(0, 200);
  const locale = await managerLocale();
  const t = managerT(locale);

  const [all, extras, briefs] = await Promise.all([listStudents(user.orgId), loadStudentExtras(user.orgId), loadIntegrityBriefs(user.orgId)]);
  const rows = filterStudents(all, tab, q, locale, t("linkInvite.nameless"));

  const headers = [
    "colName",
    "colEmail",
    "colExam",
    "colStatus",
    "colInvited",
    "colFinished",
    "colOverall",
    "colGrammar",
    "colReading",
    "colListening",
    "colWriting",
    "colSpeaking",
    "colRecommended",
    "colResultState",
  ]
    .map((k) => t(`studentsExport.${k}` as "studentsExport.colName"))
    .concat([t("integrityFlags.colSerious"), t("integrityFlags.colOutcome")]);
  // A Teil exam's points of 200 and band get their own columns, only when the file has a Teil row (older files stay as they were).
  const teilColumns = rows.some((r) => r.teil);
  if (teilColumns) headers.push(t("teilPanel.csvTotal"), t("teilPanel.csvMax"), t("teilPanel.csvBand"));

  // A0 is written with its name, "A0 (Pre-A1)", like on every other page.
  const level = (l: string | null | undefined) => levelLabel(l, t("resultLevel.A0"));
  const body = rows.map((r) => {
    const x = extras.get(r.assessmentId);
    // A course test has no CEFR level: its overall cell reads "Bestanden 52/74" and its recommendation is the next course.
    const c = r.course;
    // A Teil exam reads "Bestanden 145,6/200" (floored, one decimal) and, per module, its points of the module's weight.
    const tl = r.teil;
    const teilPoints = tl && tl.total !== null ? teilScoreText(tl.total, locale) : null;
    // A level verification shows its verdict and, per skill, reached / not reached / teacher review: no letters (spec 2026-11-24).
    const verifying = r.mode === "LEVEL_VERIFICATION";
    const overall = tl
      ? teilResultText(tl, t, locale)
      : c
        ? c.outcome
          ? `${t(`courseStudents.outcome${c.outcome}`)}${c.points !== null ? ` ${c.points}/${c.max}` : ""}`
          : ""
        : verifying
          ? r.outcome
            ? t(`result.outcome${r.outcome}`)
            : ""
          : level(r.level);
    const shown = { REACHED: t("result.skillReached"), NOT_REACHED: t("result.skillNotReached"), REVIEW: t("result.skillReview") } as const;
    const teilSkill = (s: string) => {
      const teilSkillOf = (Object.keys(TEIL_SECTION) as TeilSkill[]).find((k) => TEIL_SECTION[k] === s);
      const score = teilSkillOf ? tl?.skills[teilSkillOf] : null;
      return teilSkillOf && score != null ? `${teilScoreText(score, locale)}/${TEIL_WEIGHTS[teilSkillOf]}` : "";
    };
    const skill = (s: "GRAMMAR" | "READING" | "LISTENING" | "WRITING" | "SPEAKING") =>
      tl ? teilSkill(s) : c ? "" : verifying ? (x?.verification?.[s] ? shown[x.verification[s]!] : "") : level(x?.skills[s]);
    return [
      // A nameless link that nobody opened yet reads as on the list ("İsimsiz (link)"), never as an empty name.
      shownStudentName(r.name, t("linkInvite.nameless")),
      r.email,
      r.examName,
      t(`status.${r.status}`),
      stamp(r.invitedAt),
      stamp(r.completedAt),
      overall,
      skill("GRAMMAR"),
      skill("READING"),
      skill("LISTENING"),
      skill("WRITING"),
      skill("SPEAKING"),
      tl ? tl.recommendation : c ? c.recommendation : x?.recommended,
      (tl ? tl.outcome : c ? c.outcome : verifying ? r.outcome : r.level) ? t(r.levelFinal ? "studentsExport.resultFinal" : "studentsExport.resultDraft") : "",
      ...integrityCells({ integrity: r.integrity, brief: briefs.get(r.assessmentId) }, (o) => t(`integrity.outcome${o}`), t("integrityFlags.outcomeNone")),
      ...(teilColumns ? [teilPoints ?? "", tl ? String(tl.max) : "", tl?.band ? t(`teilPanel.band${tl.band}`) : ""] : []),
    ];
  });

  await db.insert(auditLogs).values({
    orgId: user.orgId,
    actorId: user.id,
    action: "students.export",
    subjectType: "organization",
    subjectId: user.orgId,
    meta: { rows: rows.length, format: "csv", tab, ...(q ? { q } : {}) },
  });

  const csv = resultsCsv(headers, body, locale === "en" ? "," : ";");
  const day = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date());
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${resultsFileName(day)}"`,
      "cache-control": "no-store",
    },
  });
}
