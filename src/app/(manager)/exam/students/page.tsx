import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dot, INTEGRITY_TONE, Level, PageHead, STATUS_TONE, shortDateTime } from "@/components/panel/bits";
import { StudentLinkButton } from "@/components/panel/student-link-button";
import { loadIntegrityBriefs } from "@/components/panel/integrity/serious";
import { CourseResultCell } from "@/components/panel/students/course-cells";
import { TeilResultCell } from "@/components/panel/students/teil-cells";
import { examModeLabel } from "@/components/panel/students/teil-row";
import { GroupReport } from "@/components/panel/students/group-report-panel";
import { formatDeadline, isFreshInvite } from "@/components/panel/students/message";
import { StudentMessageButton } from "@/components/panel/students/student-message-button";
import { can } from "@/lib/authorize";
import { levelLabel } from "@/lib/exam/level-label";
import { listStudents } from "@/server/panel";
import { requireUser } from "@/server/session";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { shownStudentName } from "@/lib/student-name";
import { loadStudentExtras, schoolName } from "./export/extras";
import { filterStudents, inTab, parseTab, TABS, type Tab } from "./export/filter";
import { tabLook } from "@/components/panel/tab-look";

export const dynamic = "force-dynamic";

/** Every student, one row each. A zero-result filter offers the way back. */
export default async function StudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const locale = await managerLocale();
  const t = managerT(locale);
  const sp = await searchParams;
  const tab = parseTab(sp.tab);
  const [all, briefs] = await Promise.all([listStudents(user.orgId, { withTests: true }), loadIntegrityBriefs(user.orgId)]);
  const canExport = can(user, "data:export");
  const canInvite = can(user, "student:invite");
  // Only the not-started rows' message needs the school and the exam length.
  const [extras, school] = canInvite && all.some((r) => r.status === "NOT_STARTED") ? await Promise.all([loadStudentExtras(user.orgId), schoolName(user.orgId)]) : [null, ""];
  const now = new Date();
  const q = (sp.q ?? "").trim();
  const nameless = t("linkInvite.nameless");
  const rows = filterStudents(all, tab, q, locale, nameless);
  const exportHref = `/exam/students/export?tab=${tab}${q ? `&q=${encodeURIComponent(sp.q ?? "")}` : ""}`;
  // The manager's own test links sit on a tab of their own, shown once there is one; the other tabs and the counts are students only.
  const testCount = all.filter((r) => r.isTest).length;
  const tabs = TABS.filter((k) => k !== "test" || testCount > 0 || tab === "test");
  const studentCount = all.length - testCount;
  const tabLabel: Record<Tab, string> = {
    all: t("students.tabAll"),
    review: t("students.tabReview"),
    running: t("students.tabRunning"),
    final: t("students.tabFinal"),
    test: t("students.tabTest"),
  };

  return (
    <main className="mx-auto w-full max-w-[1360px] px-6 py-8">
      <PageHead
        title={t("students.title")}
        action={
          canInvite || canExport ? (
            <div className="flex flex-wrap items-center gap-2">
              {canExport && rows.length > 0 ? (
                <Button asChild variant="secondary">
                  <a href={exportHref} download title={t("studentsExport.downloadHint")}>
                    {t("studentsExport.download")}
                  </a>
                </Button>
              ) : null}
              {canInvite ? (
                <>
                  <Button asChild variant="secondary">
                    <Link href="/exam/students/new?test=1" title={t("testExam.hint")}>
                      {t("testExam.button")}
                    </Link>
                  </Button>
                  <Button asChild variant="primary">
                    <Link href="/exam/students/new">{t("today.invite")}</Link>
                  </Button>
                </>
              ) : null}
            </div>
          ) : undefined
        }
      />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <nav className="flex flex-wrap gap-1">
          {tabs.map((k) => (
            <Link
              key={k}
              href={`/exam/students?tab=${k}${q ? `&q=${encodeURIComponent(sp.q ?? "")}` : ""}`}
              className={tabLook(k === tab)}
            >
              {tabLabel[k]} <span className="tnum opacity-70">{all.filter((r) => inTab(r, k)).length}</span>
            </Link>
          ))}
        </nav>
        <form className="flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <input
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder={t("students.search")}
            aria-label={t("students.search")}
            className="h-10 w-[280px] rounded-full border border-line-strong bg-surface px-4 text-[15px]"
          />
        </form>
      </div>

      {studentCount === 0 && tab !== "test" ? (
        <Card className="mt-6 px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-ink">{t("students.empty")}</p>
          <p className="mt-1 text-[13.5px] text-muted">{t("students.emptyHint")}</p>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="mt-6 px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-ink">{t("students.noMatch")}</p>
          <Link href="/exam/students" className="mt-2 inline-block text-[13.5px] text-ink underline underline-offset-2">
            {t("students.clearFilters")}
          </Link>
        </Card>
      ) : (
        <>
        <GroupReport
          rows={rows.map((r) => ({ ...r, seriousFlags: briefs.get(r.assessmentId)?.serious ?? 0 }))}
          labels={{
            serious: t("integrityFlags.groupSerious"),
            title: t("studentsExport.groupTitle"),
            sub: t("studentsExport.groupSub", { n: rows.length }),
            invited: t("studentsExport.invited"),
            started: t("studentsExport.started"),
            finished: t("studentsExport.finished"),
            notStarted: t("studentsExport.notStarted"),
            levels: t("studentsExport.levels"),
            levelCount: (level, n) => t("studentsExport.levelCount", { level: levelLabel(level, t("resultLevel.A0")), n }),
          }}
        />
        <Card className="relative mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead className="border-b border-line text-[14px] text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">{t("students.colStudent")}</th>
                <th className="px-3 py-3 font-medium">{t("students.colExam")}</th>
                <th className="px-3 py-3 font-medium">{t("students.colResult")}</th>
                <th className="px-3 py-3 font-medium">{t("students.colStatus")}</th>
                <th className="px-3 py-3 font-medium">{t("students.colIntegrity")}</th>
                <th className="px-5 py-3 font-medium">{t("students.colDate")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.assessmentId} className="hover:bg-canvas">
                  <td className="px-5 py-3">
                    <Link href={`/exam/students/${r.assessmentId}`} className="block">
                      {/* A nameless link reads "İsimsiz (link)" until its student types a name on the first page. */}
                      <span className={cn("block text-[16px] font-semibold", r.name ? "text-ink" : "text-muted")}>
                        {shownStudentName(r.name, nameless)}
                        {r.isTest ? <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 align-[1px] text-[11.5px] font-medium text-muted">{t("testExam.badge")}</span> : null}
                      </span>
                      <span className="text-[13px] text-muted">{r.email}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-[15px] text-ink-2">
                    {examModeLabel(r.mode, r.teil, t)}
                    {/* The level it is about: a course test names its course (B1.1, B1), a Teil exam its level, a verification the claimed one. */}
                    <span className="block text-[13px] text-muted">
                      {[r.course ? r.course.key : r.teil ? r.teil.level : r.claimed, r.course?.form ? t("courseStudents.form", { form: r.course.form }) : null].filter(Boolean).join(" · ") || r.examName}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {r.teil ? (
                      <TeilResultCell teil={r.teil} t={t} locale={locale} />
                    ) : r.course ? (
                      <CourseResultCell course={r.course} t={t} />
                    ) : (
                      <>
                        {r.mode === "LEVEL_VERIFICATION" ? (
                          <span className={r.levelFinal ? "text-[13px] font-medium text-ink" : "text-[13px] text-muted"}>{r.outcome ? t(`result.outcome${r.outcome}`) : "-"}</span>
                        ) : (
                          <>
                            <Level level={r.level} muted={!r.levelFinal} preA1={t("resultLevel.A0")} />
                            {r.outcome ? <span className="ml-2 text-[12.5px] text-muted">{t(`result.outcome${r.outcome}`)}</span> : null}
                          </>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Dot tone={STATUS_TONE[r.status]}>{t(`status.${r.status}`)}</Dot>
                    {/* The link is never in this page's markup: the button asks for it on the click. */}
                    {canInvite && (r.status === "NOT_STARTED" || r.status === "IN_EXAM") && r.expiresAt && r.expiresAt > now ? (
                      <StudentLinkButton assessmentId={r.assessmentId} name={shownStudentName(r.name, nameless)} />
                    ) : null}
                    {canInvite && r.status === "NOT_STARTED" && r.expiresAt && r.expiresAt > now ? (
                      <StudentMessageButton
                        assessmentId={r.assessmentId}
                        name={r.name ?? ""}
                        shownName={shownStudentName(r.name, nameless)}
                        school={school}
                        deadline={formatDeadline(r.expiresAt)}
                        minutes={extras?.get(r.assessmentId)?.minutes ?? 0}
                        fresh={isFreshInvite(r.invitedAt, now)}
                      />
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    {/* Only a row that asks for a look is a pill; "no data yet" and "unproctored" stay quiet words. */}
                    {INTEGRITY_TONE[r.integrity] === "neutral" ? (
                      <span className="text-[14px] text-muted">{t(`integrityLevel.${r.integrity}`)}</span>
                    ) : (
                      <Dot tone={INTEGRITY_TONE[r.integrity]}>{t(`integrityLevel.${r.integrity}`)}</Dot>
                    )}
                    {(briefs.get(r.assessmentId)?.serious ?? 0) > 0 ? (
                      <Link
                        href={`/exam/students/${r.assessmentId}?tab=integrity`}
                        title={t("integrityFlags.badgeTitle", { n: briefs.get(r.assessmentId)!.serious })}
                        aria-label={t("integrityFlags.badgeTitle", { n: briefs.get(r.assessmentId)!.serious })}
                        data-testid="serious-badge"
                        className="tnum ml-2 inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[12px] font-bold text-danger hover:underline"
                      >
                        <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden fill="currentColor">
                          <path d="M3 1.5h1.5v13H3zM5.5 2h7l-1.8 3 1.8 3h-7z" />
                        </svg>
                        {briefs.get(r.assessmentId)!.serious}
                      </Link>
                    ) : null}
                  </td>
                  <td className="tnum px-5 py-3 text-[14px] whitespace-nowrap text-muted">{shortDateTime(r.completedAt ?? r.invitedAt, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        </>
      )}
    </main>
  );
}
