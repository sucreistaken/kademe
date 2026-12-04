import type { CandidateMessages } from "@/i18n/candidate";
import { SectionTile } from "@/components/visual/section-look";
import type { StudentResult } from "@/lib/exam-flow";
import type { StudentCourseResult } from "@/lib/exam/course/student-view";
import type { Section } from "@/lib/exam/types";
import { isPreA1, levelLabel } from "@/lib/exam/level-label";
import { cn } from "@/lib/cn";
import type { CandidateLocale } from "@/i18n/locale";
import { TeilOutcome, type TeilTr } from "./teil-outcome";

/**
 * The student's analysis, shared by the finish screen and the print page: the
 * level only when the teacher allowed it, one row per section with counts, the
 * topics to practise, the topics that went well and the approved note. Counts
 * are plain ink pills (never red or green, no percentages) and nothing here
 * carries a question, an answer or a key. Pure markup: the caller passes the
 * translators, so it renders in a client component and in a server page alike.
 * A0 reads "A0 (Pre-A1)" and, as the overall level, comes with a short line on
 * what it means.
 *
 * A course test (`result.course`, spec 2026-10-28) has no level: the box on top
 * holds the outcome (passed or not, the same calm box either way), the total,
 * the course to continue in and, when it applies, the skill to practise; each
 * section row carries its points instead of right, wrong and blank. The
 * topics, the strong topics and the approved note below are the same.
 *
 * A Teil exam (`result.teil`, plan 2026-12-04) has no level either: `TeilOutcome` draws the outcome, the points per
 * module with their minimum and the parts to practise, and replaces the per-section counts. It needs the translator of
 * its own `teilOutcome` namespace (`teil`); without it a Teil result draws no box.
 */
type Tr = (key: keyof CandidateMessages["analysis"] & string, values?: Record<string, string | number>) => string;

const STRONG_MAX = 6;

const pill = "tnum inline-flex items-center rounded-full bg-subtle px-2.5 py-0.5 text-[12.5px] font-semibold text-ink";
const chip = "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[13.5px] font-semibold text-ink";

/** The outcome of a course test. One box for passed and not passed: the colour never follows the result. */
function CourseOutcome({ course, t }: { course: StudentCourseResult; t: Tr }) {
  return (
    <div data-role="course-outcome" className="rounded-xl bg-mint-soft px-5 py-4">
      <div className="text-[13px] font-bold text-mint">{t("courseResultLabel")}</div>
      <p className="mt-1 text-[26px] font-extrabold leading-[1.2] text-ink">{t(course.outcome === "PASS" ? "courseOutcomePASS" : "courseOutcomeFAIL")}</p>
      <p className="tnum mt-2 text-[14px] font-semibold leading-[1.5] text-ink-2">{t("courseTotal", { points: course.total, max: course.max })}</p>
      <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{course.recommendation ? t("courseNext", { course: course.recommendation }) : t("courseNextTeacher")}</p>
      {course.focus ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t(course.focus === "SPEAKING" ? "courseFocusSPEAKING" : "courseFocusWRITING")}</p> : null}
    </div>
  );
}

export function AnalysisView({
  result,
  t,
  sectionName,
  teil: teilView,
  className,
}: {
  result: StudentResult;
  /** Translator for the `analysis` namespace. */
  t: Tr;
  sectionName: (section: Section) => string;
  /** Translator (`teilOutcome` namespace) and locale for a Teil result's box. */
  teil?: { t: TeilTr; locale: CandidateLocale };
  className?: string;
}) {
  const analysis = result.analysis;
  const course = result.course ?? null;
  const teil = result.teil ?? null;
  if (!analysis && !course && !teil) return null;
  const feedback = result.feedback;
  const levelBySection = new Map((result.skills ?? []).map((s) => [s.section, s.level]));
  const reachedBySection = new Map((result.verification?.skills ?? []).map((s) => [s.section, s.reached]));
  const strong = (analysis?.strongTopics ?? []).slice(0, STRONG_MAX);
  const missedTopics = analysis?.missedTopics ?? [];
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {teil ? (
        teilView ? <TeilOutcome teil={teil} t={teilView.t} locale={teilView.locale} sectionName={sectionName} /> : null
      ) : course ? (
        <CourseOutcome course={course} t={t} />
      ) : result.levelShown && result.verification && result.outcome ? (
        <div className="rounded-xl bg-mint-soft px-5 py-4">
          <div className="text-[13px] font-bold text-mint">{t("verificationTitle")}</div>
          <p className="mt-1 text-[15px] font-semibold leading-[1.5] text-ink">{t(`outcome${result.outcome}`)}</p>
        </div>
      ) : result.levelShown && result.overall ? (
        <div className="flex items-center gap-4 rounded-xl bg-mint-soft px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-bold text-mint">{t("levelLabel")}</div>
            {result.outcome ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t(`outcome${result.outcome}`)}</p> : null}
            {isPreA1(result.overall) ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t("levelA0Note")}</p> : null}
          </div>
          <div className="tnum text-[40px] font-black leading-none text-ink">{result.overall}</div>
        </div>
      ) : null}

      {teil ? null : (
      <section>
        <h3 className="text-[13px] font-bold text-muted">{t("sectionsTitle")}</h3>
        <ul className="mt-2 flex flex-col gap-2.5">
          {course
            ? course.sections.map((s) => (
                <li key={s.section} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14.5px]">
                  <SectionTile section={s.section} className="size-8 rounded-md [&>svg]:size-4" />
                  <span className="min-w-[7rem] flex-1 font-semibold text-ink-2">{sectionName(s.section)}</span>
                  <span className={pill}>{t("coursePoints", { points: s.points, max: s.max })}</span>
                </li>
              ))
            : (analysis?.sections ?? []).map((s) => {
                const level = result.levelShown ? levelBySection.get(s.section) : null;
                return (
                  <li key={s.section} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14.5px]">
                    <SectionTile section={s.section} className="size-8 rounded-md [&>svg]:size-4" />
                    <span className="min-w-[7rem] flex-1 font-semibold text-ink-2">{sectionName(s.section)}</span>
                    {level ? <span className={pill}>{levelLabel(level, t("levelA0"))}</span> : null}
                    {result.levelShown && reachedBySection.has(s.section) ? <span className={pill}>{t(reachedBySection.get(s.section) ? "skillReached" : "skillNotReached")}</span> : null}
                    {s.teacherAssessed ? (
                      <span className="text-[13px] text-muted">{t("teacherAssessed")}</span>
                    ) : (
                      <span className="flex flex-wrap gap-1.5">
                        <span className={pill}>{t("right", { count: s.right })}</span>
                        <span className={pill}>{t("wrong", { count: s.wrong })}</span>
                        <span className={pill}>{t("blank", { count: s.blank })}</span>
                      </span>
                    )}
                  </li>
                );
              })}
        </ul>
      </section>
      )}

      {missedTopics.length ? (
        <section>
          <h3 className="text-[13px] font-bold text-muted">{t("practiceTitle")}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {missedTopics.map((m) => (
              <li key={m.topic} className={chip}>
                <span>{m.label}</span>
                <span className="tnum text-[12.5px] font-medium text-muted">{t("missedOf", { missed: m.missed, asked: m.asked })}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {strong.length ? (
        <section>
          <h3 className="text-[13px] font-bold text-muted">{t("strongTitle")}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {strong.map((s) => (
              <li key={s.topic} className={chip}>
                {s.label}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {feedback ? (
        <section className="flex flex-col gap-3 rounded-xl bg-paper px-4 py-4 text-[14.5px] leading-[1.6] text-ink-2">
          {feedback.strengths.length ? (
            <div>
              <h3 className="text-[13px] font-bold text-muted">{t("feedbackStrengths")}</h3>
              <ul className="mt-1 list-disc ps-5">
                {feedback.strengths.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {feedback.improve.length ? (
            <div>
              <h3 className="text-[13px] font-bold text-muted">{t("feedbackImprove")}</h3>
              <ul className="mt-1 list-disc ps-5">
                {feedback.improve.map((x) => (
                  <li key={x.topic}>
                    <span className="font-semibold text-ink">{x.topic}</span>
                    {x.why ? `: ${x.why}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {feedback.nextStep ? (
            <div>
              <h3 className="text-[13px] font-bold text-muted">{t("feedbackNext")}</h3>
              <p className="mt-1">{feedback.nextStep}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      <p className="text-[12.5px] leading-[1.5] text-muted">{t("note")}</p>
    </div>
  );
}
