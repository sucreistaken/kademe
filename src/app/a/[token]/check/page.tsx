import { CandidateShell, LanguageSwitch } from "@/components/candidate/Shell";
import { CandidateIntl } from "@/components/candidate/Intl";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import { SystemCheck } from "@/components/candidate/proctor/SystemCheck";
import { SittingTwoCheck } from "@/components/candidate/exam/SittingBreak";
import { skipsBreak } from "@/components/candidate/exam/sitting-check";
import { sittingTwoAhead } from "@/components/candidate/exam/teil-screens";
import { supportedLocales } from "@/lib/candidate-context";
import { candidateT } from "@/i18n/candidate";
import { shortDate } from "@/i18n/dates";
import { solutionPage } from "@/lib/candidate-pages";
import { enter, type SearchParams } from "@/app/a/[token]/shared";

export const dynamic = "force-dynamic";

/**
 * The system check: every device and permission proved before the first clock starts. Before the second sitting of a
 * Teil exam (B2, C1) it opens with the break screen and runs again, with a new reference photo.
 */
export default async function CandidateCheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: SearchParams;
}) {
  const { token } = await params;
  const hosted = await solutionPage(token, "check", searchParams);
  if (hosted !== undefined) return hosted;
  const entry = await enter(token, "CHECK", searchParams, `/a/${token}/check`);
  if (entry.kind === "problem") return entry.node;
  const ahead = sittingTwoAhead(entry.state);

  return (
    <CandidateIntl locale={entry.locale} timeZone={ORG_TIMEZONE}>
      <CandidateShell
        locale={entry.locale}
        meta={candidateT(entry.locale)("header.preparing")}
        language={
          <LanguageSwitch
            locales={supportedLocales(entry.ctx)}
            current={entry.locale}
          />
        }
      >
        {ahead ? (
          <SittingTwoCheck
            token={token}
            policy={entry.state.proctoring}
            sections={ahead.sections}
            minutes={ahead.minutes}
            lastDay={shortDate(new Date(entry.state.expiresAt), entry.locale)}
            skipBreak={skipsBreak(await searchParams)}
          />
        ) : (
          <SystemCheck token={token} policy={entry.state.proctoring} />
        )}
      </CandidateShell>
    </CandidateIntl>
  );
}
