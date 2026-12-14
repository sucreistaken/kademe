"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createTranslator, NextIntlClientProvider, useLocale, useTimeZone } from "next-intl";
import { messagesFor, type CandidateMessages } from "@/i18n/candidate";
import { useT, type TypedT } from "@/i18n/candidate-client";
import { DEFAULT_CANDIDATE_LOCALE, dirOf, isCandidateLocale, type CandidateLocale } from "@/i18n/locale";

/**
 * The language of a question screen's interface text (user 2026-12-15: "the screen text should be German"). The exam
 * content is German, and English or Turkish bars, headings, hints and dialogs around it read as a mix, so while a
 * question (or the review) is open they are German whatever language the invite chose. The student's own language
 * stays for what must be understood at once (StudentLanguage): the proctoring warnings and overlays, the time-up,
 * failure and leave notices, and the help (the how-it-works video). Everything outside a question screen (the
 * section introductions with their warm-up and language picker, the pages before the exam) is untouched.
 */
export const EXAM_CHROME_LOCALE = "de" satisfies CandidateLocale;

/** The student's interface language and the language of the part of the screen below (German or the student's). */
type ExamLocales = { student: CandidateLocale; screen: CandidateLocale };

const ExamLocalesContext = createContext<ExamLocales | null>(null);

/**
 * The exam screen's language: German below it while `german` (a question screen), else the student's own. It is the
 * same provider in both cases, so moving between an introduction and a question never remounts the screen.
 */
export function ExamChromeLanguage({ german, children }: { german: boolean; children: ReactNode }) {
  const outer = useLocale();
  const student = useContext(ExamLocalesContext)?.student ?? (isCandidateLocale(outer) ? outer : DEFAULT_CANDIDATE_LOCALE);
  const screen = german ? EXAM_CHROME_LOCALE : student;
  const locales = useMemo(() => ({ student, screen }), [student, screen]);
  return (
    <ExamLocalesContext.Provider value={locales}>
      {/* The time zone and the other settings come from the candidate provider above (CandidateIntl). */}
      <NextIntlClientProvider locale={screen} messages={messagesFor(screen)}>
        {children}
      </NextIntlClientProvider>
    </ExamLocalesContext.Provider>
  );
}

/**
 * A part of the exam screen that stays in the student's own language under the German chrome: its translations, and
 * the `lang` and `dir` of its markup (a box-less wrapper, so a flex row or a fixed overlay inside lays out as before).
 * A portal inside keeps the translations (React context crosses portals) and takes `lang` and `dir` from <html>,
 * which DocumentLocale sets to the student's language. Outside an ExamChromeLanguage it changes nothing.
 */
export function StudentLanguage({ as: Tag = "div", children }: { as?: "div" | "span"; children: ReactNode }) {
  const student = useContext(ExamLocalesContext)?.student ?? null;
  const locales = useMemo(() => (student ? { student, screen: student } : null), [student]);
  if (!student) return <>{children}</>;
  return (
    <ExamLocalesContext.Provider value={locales}>
      <NextIntlClientProvider locale={student} messages={messagesFor(student)}>
        <Tag lang={student} dir={dirOf(student)} className="contents">
          {children}
        </Tag>
      </NextIntlClientProvider>
    </ExamLocalesContext.Provider>
  );
}

/**
 * A translator for what the exam runner says itself: it renders the ExamChromeLanguage, so it sits above it and reads
 * the student's provider. German while `german`, the student's language otherwise.
 */
export function useChromeT<Namespace extends keyof CandidateMessages>(namespace: Namespace, german: boolean): TypedT<Namespace> {
  const own = useT(namespace);
  const timeZone = useTimeZone();
  const de = useMemo(
    () =>
      createTranslator({
        locale: EXAM_CHROME_LOCALE,
        messages: messagesFor(EXAM_CHROME_LOCALE),
        namespace: namespace as keyof CandidateMessages,
        timeZone,
      }) as unknown as TypedT<Namespace>,
    [namespace, timeZone],
  );
  return german ? de : own;
}

/**
 * `lang` and `dir` for a portal's content (a dialog, a list): it renders under <body>, outside the screen's markup,
 * where <html> says the student's language even on a German question screen. Nothing outside the exam screen.
 */
export function useScreenLang(): { lang?: CandidateLocale; dir?: "ltr" | "rtl" } {
  const screen = useContext(ExamLocalesContext)?.screen;
  return screen ? { lang: screen, dir: dirOf(screen) } : {};
}
