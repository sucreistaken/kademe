import Link from "next/link";
import { ArrowRight, ChevronRight, Clock, FilePenLine, Inbox, MessageSquareWarning } from "lucide-react";
import { InviteMenu, InviteUnavailable } from "@/components/manager/invite-menu";
import { inviteChoice } from "@/components/manager/invite-choice";
import { Button } from "@/components/ui/button";
import { shortDateTime } from "@/components/panel/bits";
import { EmptyState } from "@/components/manager/empty-state";
import { PanelHeader } from "@/components/manager/panel-header";
import { DecisionRow, TodayCard, type DecisionRowData } from "@/components/manager/today-cards";
import { extendLink } from "@/app/(manager)/actions";
import { can } from "@/lib/authorize";
import { cn } from "@/lib/cn";
import { shownStudentName } from "@/lib/student-name";
import { attentionRows, daysWaiting, inviteEmphasis, pickNextTask, splitQueue, todaySummary } from "@/lib/today";
import { expiringLinks } from "@/server/links";
import { requireUser } from "@/server/session";
import { inviteTargets } from "@/solutions/registry";
import { solutionModules } from "@/solutions/registry.server";
import type { TodayItem } from "@/solutions/types";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { contentLocale } from "@/i18n/locale";

export const dynamic = "force-dynamic";

const YOU_SHOWN = 8;
const SIDE_SHOWN = 5;
const REVIEW_TAB = "/exam/students?tab=review";
const ATTENTION_ICON = { requests: Inbox, expiring: Clock, draft: FilePenLine, problems: MessageSquareWarning } as const;
const TEXT_LINK = "inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-ink hover:underline";

/**
 * "Today": "what should I look at?", readable in one look. Left, one list of what waits for the manager, oldest first:
 * its first row is the next task (K10) with the screen's one filled button. Right, small boxes of what else goes on:
 * attention rows, exams in progress, expiring links with "7 gün uzat", the AI's unfinished work. A box with nothing in
 * it is not drawn, and no result the AI is still grading is listed among the manager's decisions.
 */
export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const locale = await managerLocale();
  const t = managerT(locale);
  const sp = await searchParams;
  const modules = solutionModules();
  const items: TodayItem[] = (await Promise.all(modules.map((m) => m.today(user.orgId, user.id, contentLocale(locale))))).flat();
  const labelOf = (key: TodayItem["solution"]) => modules.find((m) => m.key === key)?.label[contentLocale(locale)] ?? "";
  const now = new Date();
  const { you, ai } = splitQueue(items);
  const next = pickNextTask(items);
  const attention = attentionRows(items);
  const summary = todaySummary(items);
  const running = items.filter((i) => i.lane === "running");
  const expiring = await expiringLinks(user.orgId);
  // Extending a link needs the same right as inviting a student.
  const canExtend = can(user, "student:invite");
  // Every solution that can invite and that this user may invite for (HIRING-UX 4.5).
  const invite = inviteChoice(inviteTargets(), (capability) => can(user, capability), contentLocale(locale));
  const emphasis = inviteEmphasis({ next: next !== null, attention: attention.length });
  const inviteButton = (variant: "primary" | "secondary") =>
    invite.kind === "many" ? (
      <InviteMenu label={t("today.inviteMenu")} items={invite.items} variant={variant} />
    ) : invite.kind === "one" ? (
      <Button asChild variant={variant}>
        <Link href={invite.href}>{invite.label}</Link>
      </Button>
    ) : (
      <InviteUnavailable label={t("today.inviteMenu")} reason={t("today.noInvitePermission")} variant={variant} />
    );
  // "Test sınavı" (2026-12-11): the manager's own try-out link, next to the invite in the header, for whoever may invite exam students.
  const testButton = can(user, "student:invite") ? (
    <Button asChild variant="secondary" title={t("testExam.hint")}>
      <Link href="/exam/students/new?test=1">{t("testExam.button")}</Link>
    </Button>
  ) : null;
  const waitedText = (item: TodayItem) => {
    const days = daysWaiting(item.sortAt, now);
    return days === null ? null : t("today.waited", { days });
  };
  // The next task is the list's first, tinted row; the others follow.
  const rest = you.filter((i) => i.id !== next?.id);
  const showEmpty = emphasis === "empty" && you.length === 0;
  const decisions = rest.length + (next ? 1 : 0);
  const hasAside = attention.length > 0 || ai.length > 0 || running.length > 0 || expiring.length > 0 || !!sp.extended;
  const rowOf = (item: TodayItem): DecisionRowData => {
    const first = item.cells[0];
    const dots = item.cells.flatMap((c) => (c.kind === "dot" ? [c] : []));
    const task = item.lane === "task";
    return {
      href: item.href,
      title: item.title,
      what: task ? [labelOf(item.solution), item.subtitle].filter(Boolean).join(" · ") : first?.kind === "text" ? first.text : item.subtitle,
      needs: task ? (item.detail ? `“${item.detail}”` : null) : (dots[0]?.text ?? null),
      // Only a warning is worth a second line; "clean" or "no data" says nothing to do.
      alert: dots.slice(1).find((d) => d.tone === "warn")?.text ?? null,
      waited: task ? (item.sortAt ? shortDateTime(item.sortAt, locale) : null) : waitedText(item),
    };
  };

  return (
    <main className="mx-auto w-full max-w-[1360px] px-6 py-8">
      <PanelHeader
        title={t("today.title")}
        meta={t("today.summary", { count: summary.count })}
        primary={
          emphasis === "empty" ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              {testButton}
              {inviteButton(emphasis === "outline" ? "secondary" : "primary")}
            </div>
          )
        }
      />

      {showEmpty ? (
        // "Davet edebilirsin" only to someone who can; a user who may invite for nothing sees the disabled invite and its reason.
        <EmptyState
          className="mt-8"
          illustration="emptyToday"
          mascot="rest"
          title={t("today.emptyTitle")}
          body={invite.kind === "none" ? undefined : t("today.emptyBody")}
          action={inviteButton("primary")}
        />
      ) : null}

      {/* Left: one list of everything that waits for the manager, the next one on top. Right: small boxes of what else goes on, starting on the same line. */}
      <div className={cn("mt-6 grid gap-5 lg:items-start", decisions > 0 && hasAside && "lg:grid-cols-[minmax(0,1fr)_340px]")}>
        {decisions > 0 ? (
          <TodayCard
            id="today-you"
            title={t("today.youTitle")}
            count={decisions}
            footer={
              rest.length > YOU_SHOWN ? (
                <Link href={REVIEW_TAB} className={TEXT_LINK}>
                  {t("today.showAll", { count: you.length })}
                  <ArrowRight className="size-4" strokeWidth={1.75} aria-hidden />
                </Link>
              ) : null
            }
          >
            {next ? <DecisionRow row={rowOf(next)} next={{ heading: t("today.nextTitle"), action: next.lane === "task" ? t("today.nextRequest") : t("today.review") }} /> : null}
            {rest.slice(0, YOU_SHOWN).map((r) => (
              <DecisionRow key={r.id} row={rowOf(r)} />
            ))}
          </TodayCard>
        ) : null}

        {hasAside ? (
          <aside className={cn("grid gap-5", decisions === 0 && "md:grid-cols-2 md:items-start")}>
            {attention.length ? (
              <TodayCard id="today-attention" title={t("today.attentionTitle")} count={attention.length}>
                {attention.map((row) => {
                  const Icon = ATTENTION_ICON[row.attention ?? "requests"];
                  return (
                    <Link key={row.id} href={row.href} className="flex items-start gap-3 px-5 py-3 hover:bg-canvas">
                      <Icon className="mt-1 size-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-ink">{row.title}</span>
                        {row.subtitle ? <span className="block text-[14px] text-muted">{row.subtitle}</span> : null}
                        {/* Ruling C6: data-rights requests are counted here and said plainly; they are handled with plan 3. */}
                        {row.detail ? <span className="block text-[13px] text-muted">{row.detail}</span> : null}
                      </span>
                      <ChevronRight className="mt-1 size-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
                    </Link>
                  );
                })}
              </TodayCard>
            ) : null}

            {running.length ? (
              <TodayCard id="today-running" title={t("today.runningTitle")} count={running.length}>
                {running.slice(0, SIDE_SHOWN).map((r) => (
                  <Link key={r.id} href={r.href} className="block px-5 py-3 hover:bg-canvas">
                    <span className="block truncate text-[15px] font-semibold text-ink">{r.title}</span>
                    {r.cells[0]?.text ? <span className="block text-[14px] text-muted">{r.cells[0].text}</span> : null}
                  </Link>
                ))}
                {running.length > SIDE_SHOWN ? (
                  <Link href="/exam/students?tab=running" className={`${TEXT_LINK} px-5`}>
                    {t("today.showAll", { count: running.length })}
                  </Link>
                ) : null}
              </TodayCard>
            ) : null}

            {expiring.length || sp.extended ? (
              <TodayCard id="today-expiring" title={t("today.expiringTitle")} count={expiring.length}>
                {sp.extended ? <p className="px-5 py-3 text-[14px] text-muted">{t("today.extended")}</p> : null}
                {expiring.map((e) => (
                  <div key={e.link.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-ink">{shownStudentName(e.name, t("linkInvite.nameless"))}</span>
                      <span className="text-[14px] text-muted">{shortDateTime(e.link.expiresAt, locale)}</span>
                    </span>
                    {canExtend ? (
                      <form action={extendLink} className="shrink-0">
                        <input type="hidden" name="linkId" value={e.link.id} />
                        <input type="hidden" name="back" value="/dashboard" />
                        <Button type="submit" size="sm">
                          {t("today.extend")}
                        </Button>
                      </form>
                    ) : null}
                  </div>
                ))}
              </TodayCard>
            ) : null}

            {ai.length ? (
              <TodayCard id="today-ai" title={t("today.aiTitle")} count={ai.length}>
                {ai.slice(0, SIDE_SHOWN).map((r) => (
                  <Link key={r.id} href={r.href} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <span className="truncate text-[15px] font-semibold text-ink">{r.title}</span>
                    <span className="tnum shrink-0 text-[14px] text-muted">{r.sortAt ? shortDateTime(r.sortAt, locale) : ""}</span>
                  </Link>
                ))}
                <p className="px-5 py-3 text-[13px] text-muted">{t("today.aiHint")}</p>
              </TodayCard>
            ) : null}
          </aside>
        ) : null}
      </div>
    </main>
  );
}
