import type { CandidateMessages } from "@/i18n/candidate";
import type { CandidateLocale } from "@/i18n/locale";
import { SectionTile } from "@/components/visual/section-look";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import type { StudentTeilResult } from "@/lib/exam/teil/student-view";
import { TEIL_SECTION } from "@/lib/exam/teil/types";
import type { Section } from "@/lib/exam/types";

/**
 * A released Teil exam as the student reads it (plan 2026-12-04, P5.2): the outcome and band, the points per module with
 * its minimum, the total, the course to continue in (Abschlusstest only), the skills to practise, the parts to practise
 * by their German part name, the parts that were not part of the exam, and the caution about one exam's diagnosis.
 * No level, no percentage and no colour for the outcome: passed and not passed share one calm box. Numbers come already
 * floored to one decimal (`studentTeilResult`) and are written with the student's decimal separator.
 *
 * Pure markup like AnalysisView: the caller passes the translator of the `teilOutcome` namespace, so it renders in a
 * client component and in a server page alike.
 */
export type TeilTr = (key: keyof CandidateMessages["teilOutcome"] & string, values?: Record<string, string | number>) => string;

const pill = "tnum inline-flex items-center rounded-full bg-subtle px-2.5 py-0.5 text-[12.5px] font-semibold text-ink";
const chip = "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[13.5px] font-semibold text-ink";

/** Western digits in Arabic too, like the numbers the translators print. */
const numberTag = (locale: CandidateLocale): string => (locale === "ar" ? "ar-u-nu-latn" : locale);

export function teilNumberText(n: number, locale: CandidateLocale): string {
  return new Intl.NumberFormat(numberTag(locale), { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(n);
}

export function TeilOutcome({
  teil,
  t,
  locale,
  sectionName,
}: {
  teil: StudentTeilResult;
  /** Translator for the `teilOutcome` namespace. */
  t: TeilTr;
  locale: CandidateLocale;
  /** The module's name in the student's language (the section the module is). */
  sectionName: (section: Section) => string;
}) {
  const num = (n: number) => teilNumberText(n, locale);
  const headline = teil.outcome === "PASS" ? t(`band${teil.band ?? "BESTANDEN"}`) : t("outcomeFAIL");
  const focus = teil.focus.map((skill) => sectionName(TEIL_SECTION[skill]));
  return (
    <div className="flex flex-col gap-5">
      <div data-role="teil-outcome" className="rounded-xl bg-mint-soft px-5 py-4">
        <div className="text-[13px] font-bold text-mint">{t("label")}</div>
        <p className="mt-1 text-[26px] font-extrabold leading-[1.2] text-ink">{headline}</p>
        <p className="tnum mt-2 text-[14px] font-semibold leading-[1.5] text-ink-2">{t("total", { points: num(teil.total), max: num(teil.max) })}</p>
        {teil.partial ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t("partial")}</p> : null}
        {teil.recommendation ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t("next", { course: teil.recommendation })}</p> : null}
        {focus.length ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t("focus", { skills: focus.join(", ") })}</p> : null}
      </div>

      {teil.skills.length ? (
        <section>
          <h3 className="text-[13px] font-bold text-muted">{t("skillsTitle")}</h3>
          <ul className="mt-2 flex flex-col gap-2.5">
            {teil.skills.map((s) => {
              const section = TEIL_SECTION[s.skill];
              return (
                <li key={s.skill} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14.5px]">
                  <SectionTile section={section} className="size-8 rounded-md [&>svg]:size-4" />
                  <span className="min-w-[7rem] flex-1 font-semibold text-ink-2">{sectionName(section)}</span>
                  <span className={pill}>{t("skillPoints", { points: num(s.points), max: num(s.max) })}</span>
                  <span className="text-[13px] text-muted">
                    {t("skillMinimum", { minimum: num(s.minimum) })} {"·"} {t(s.reached ? "skillReached" : "skillNotReached")}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {teil.weakParts.length ? (
        <section>
          <h3 className="text-[13px] font-bold text-muted">{t("weakTitle")}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {teil.weakParts.map((part) => (
              <li key={part} lang="de" className={chip}>
                {teilPartLabel(part)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {teil.omittedParts.length ? (
        <p className="text-[13px] leading-[1.5] text-muted">{t("omitted", { parts: teil.omittedParts.map(teilPartLabel).join(", ") })}</p>
      ) : null}

      <p className="text-[12.5px] leading-[1.5] text-muted">{t("caution")}</p>
    </div>
  );
}
