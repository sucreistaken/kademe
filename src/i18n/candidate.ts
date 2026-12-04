import { createTranslator } from "next-intl";
import { DEFAULT_CANDIDATE_LOCALE, type CandidateLocale } from "@/i18n/locale";
import baseTr from "@/i18n/messages/candidate.tr.json";
import baseEn from "@/i18n/messages/candidate.en.json";
import baseDe from "@/i18n/messages/candidate.de.json";
import baseEs from "@/i18n/messages/candidate.es.json";
import baseAr from "@/i18n/messages/candidate.ar.json";
import teilExamTr from "@/i18n/messages/candidate-teil-exam.tr.json";
import teilExamEn from "@/i18n/messages/candidate-teil-exam.en.json";
import teilExamDe from "@/i18n/messages/candidate-teil-exam.de.json";
import teilExamEs from "@/i18n/messages/candidate-teil-exam.es.json";
import teilExamAr from "@/i18n/messages/candidate-teil-exam.ar.json";
import teilResultTr from "@/i18n/messages/candidate-teil-result.tr.json";
import teilResultEn from "@/i18n/messages/candidate-teil-result.en.json";
import teilResultDe from "@/i18n/messages/candidate-teil-result.de.json";
import teilResultEs from "@/i18n/messages/candidate-teil-result.es.json";
import teilResultAr from "@/i18n/messages/candidate-teil-result.ar.json";

/**
 * Candidate-side dictionaries.
 *
 * One file per surface per locale, rather than one big file split by a
 * top-level `candidate` / `manager` key. Two reasons: the provider then ships
 * only the strings the page actually renders, and the key you read in the code
 * (`t("intro.start")`) is the key you find in the file, with no prefix to
 * remember. The manager side mirrors this with `manager.tr.json`.
 *
 * Several source files per locale, merged here at the top level like the
 * manager's: `candidate.*.json` (every exam screen), `candidate-teil-exam.*.json`
 * (a Teil exam's screens) and `candidate-teil-result.*.json` (a Teil result for
 * the student). Namespaces stay unique across the files.
 *
 * The Turkish files are the source of truth for the key set; the English, German,
 * Spanish and Arabic files follow them. `CandidateMessages` is derived from Turkish so a key that
 * exists in only one of them is a type error.
 */
export type CandidateMessages = typeof baseTr & typeof teilExamTr & typeof teilResultTr;

const tr: CandidateMessages = { ...baseTr, ...teilExamTr, ...teilResultTr };

export const candidateMessages: Record<CandidateLocale, CandidateMessages> = {
  tr,
  en: { ...baseEn, ...teilExamEn, ...teilResultEn } satisfies CandidateMessages,
  de: { ...baseDe, ...teilExamDe, ...teilResultDe } satisfies CandidateMessages,
  es: { ...baseEs, ...teilExamEs, ...teilResultEs } satisfies CandidateMessages,
  ar: { ...baseAr, ...teilExamAr, ...teilResultAr } satisfies CandidateMessages,
};

export function messagesFor(locale: CandidateLocale): CandidateMessages {
  return candidateMessages[locale] ?? candidateMessages[DEFAULT_CANDIDATE_LOCALE];
}

/**
 * A translator for server components and route handlers. Client components use
 * `useTranslations()` under the provider instead.
 */
export function candidateT(locale: CandidateLocale) {
  return createTranslator({ locale, messages: messagesFor(locale) });
}
