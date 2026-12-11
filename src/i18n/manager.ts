import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, type PanelLocale } from "@/i18n/locale";
import baseTr from "@/i18n/messages/manager.tr.json";
import baseEn from "@/i18n/messages/manager.en.json";
import baseDe from "@/i18n/messages/manager.de.json";
import settingsTr from "@/i18n/messages/settings.tr.json";
import settingsEn from "@/i18n/messages/settings.en.json";
import settingsDe from "@/i18n/messages/settings.de.json";
import screensTr from "@/i18n/messages/screens.tr.json";
import screensEn from "@/i18n/messages/screens.en.json";
import screensDe from "@/i18n/messages/screens.de.json";
import libraryTr from "@/i18n/messages/library.tr.json";
import libraryEn from "@/i18n/messages/library.en.json";
import libraryDe from "@/i18n/messages/library.de.json";
import hiringTr from "@/i18n/messages/hiring.tr.json";
import hiringEn from "@/i18n/messages/hiring.en.json";
import hiringDe from "@/i18n/messages/hiring.de.json";
import advancedTr from "@/i18n/messages/advanced.tr.json";
import advancedEn from "@/i18n/messages/advanced.en.json";
import advancedDe from "@/i18n/messages/advanced.de.json";
import teilPanelTr from "@/i18n/messages/teil-panel.tr.json";
import teilPanelEn from "@/i18n/messages/teil-panel.en.json";
import teilPanelDe from "@/i18n/messages/teil-panel.de.json";
import teilReportTr from "@/i18n/messages/teil-report.tr.json";
import teilReportEn from "@/i18n/messages/teil-report.en.json";
import teilReportDe from "@/i18n/messages/teil-report.de.json";
import teilInviteTr from "@/i18n/messages/teil-invite.tr.json";
import teilInviteEn from "@/i18n/messages/teil-invite.en.json";
import teilInviteDe from "@/i18n/messages/teil-invite.de.json";
import teilBankTr from "@/i18n/messages/teil-bank.tr.json";
import teilBankEn from "@/i18n/messages/teil-bank.en.json";
import teilBankDe from "@/i18n/messages/teil-bank.de.json";
import linkInviteTr from "@/i18n/messages/link-invite.tr.json";
import linkInviteEn from "@/i18n/messages/link-invite.en.json";
import linkInviteDe from "@/i18n/messages/link-invite.de.json";
import teilEditorTr from "@/i18n/messages/teil-editor.tr.json";
import teilEditorEn from "@/i18n/messages/teil-editor.en.json";
import teilEditorDe from "@/i18n/messages/teil-editor.de.json";
import writingProcessTr from "@/i18n/messages/writing-process.tr.json";
import writingProcessEn from "@/i18n/messages/writing-process.en.json";
import writingProcessDe from "@/i18n/messages/writing-process.de.json";

/**
 * Manager-side dictionaries, mirroring `@/i18n/candidate`: the panel never ships
 * the candidate strings, and the key read in the code is the key found in the
 * file, with no prefix to remember.
 *
 * Several source files per locale rather than one, merged here at the top level:
 *
 *   manager.*.json    the shell. Navigation, and the words every screen shares.
 *   settings.*.json   the settings and audit screens.
 *   screens.*.json    dashboard, positions, candidates, compare, library, review.
 *   library.*.json    organisation library (positions, competencies, scales).
 *   hiring.*.json     hiring screens.
 *   advanced.*.json   the Advanced page and its creators.
 *   teil-panel.*.json, teil-report.*.json, teil-invite.*.json, teil-bank.*.json
 *                     Teil exams: result screen and list, German report, invitation, the bank's Teil sets.
 *   link-invite.*.json the invite wizard's nameless links ("Link oluştur") and their name in the panel.
 *   teil-editor.*.json the Teil set editor (owner edits a set in the panel, spec 2026-12-10).
 *   writing-process.*.json the writing process card (keystroke replay, teacher only).
 *
 * The split is not cosmetic. Several people edit this panel at once, and a
 * single dictionary file means one of them silently overwrites the other's
 * strings. Disjoint files make that a merge instead of a loss. Namespaces stay
 * unique across the files, so a caller still writes `t("settings.title")`
 * without knowing which file it came from.
 *
 * The Turkish files are the source of truth for the key set; the English ones
 * follow key for key. `ManagerMessages` is derived from Turkish, so a key that
 * exists in only one of the pair is a type error rather than a missing string
 * discovered by a user.
 */
export type ManagerMessages = typeof baseTr &
  typeof settingsTr &
  typeof screensTr &
  typeof libraryTr &
  typeof hiringTr &
  typeof advancedTr &
  typeof teilPanelTr &
  typeof teilReportTr &
  typeof teilInviteTr &
  typeof teilBankTr &
  typeof linkInviteTr &
  typeof teilEditorTr &
  typeof writingProcessTr;

const tr: ManagerMessages = {
  ...baseTr,
  ...settingsTr,
  ...screensTr,
  ...libraryTr,
  ...hiringTr,
  ...advancedTr,
  ...teilPanelTr,
  ...teilReportTr,
  ...teilInviteTr,
  ...teilBankTr,
  ...linkInviteTr,
  ...teilEditorTr,
  ...writingProcessTr,
};
const en: ManagerMessages = {
  ...baseEn,
  ...settingsEn,
  ...screensEn,
  ...libraryEn,
  ...hiringEn,
  ...advancedEn,
  ...teilPanelEn,
  ...teilReportEn,
  ...teilInviteEn,
  ...teilBankEn,
  ...linkInviteEn,
  ...teilEditorEn,
  ...writingProcessEn,
} satisfies ManagerMessages;

// German is a copy of English until the translation pass: same keys, same types.
const de: ManagerMessages = {
  ...baseDe,
  ...settingsDe,
  ...screensDe,
  ...libraryDe,
  ...hiringDe,
  ...advancedDe,
  ...teilPanelDe,
  ...teilReportDe,
  ...teilInviteDe,
  ...teilBankDe,
  ...linkInviteDe,
  ...teilEditorDe,
  ...writingProcessDe,
} satisfies ManagerMessages;

export const managerMessages: Record<PanelLocale, ManagerMessages> = { tr, en, de };

export function managerMessagesFor(locale: PanelLocale): ManagerMessages {
  return managerMessages[locale] ?? managerMessages[DEFAULT_LOCALE];
}

/**
 * A translator for server components and server actions. Client components use
 * `useMT()` under the provider instead.
 */
export function managerT(locale: PanelLocale) {
  return createTranslator({ locale, messages: managerMessagesFor(locale) });
}
