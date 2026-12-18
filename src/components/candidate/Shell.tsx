import { BrandLockup } from "@/components/visual/brand-mark";
import { DocumentLocale } from "@/components/candidate/DocumentLocale";
import { LanguagePicker } from "@/components/candidate/LanguagePicker";
import { candidateT } from "@/i18n/candidate";
import { cn } from "@/lib/cn";
import { dirOf, type CandidateLocale } from "@/i18n/locale";

/**
 * The candidate frame, straight off artboards A8, A9 and A12: the exam's dark bar over a
 * 1000px column on its cream ground (`.brand-theme`, globals.css; user 2026-12-18: one look before, in and after the exam). Vertical padding belongs to the screen,
 * not to the frame, because each artboard sets its own.
 *
 * `lang` sits on the subtree rather than only on <html>: the document is Turkish
 * for the manager panel, and CSS `text-transform: uppercase` follows the
 * element's language, so an English kicker under a Turkish root would render as
 * "WRİTTEN ANSWER". Screen readers pick the right voice from the same attribute.
 *
 * `dir` is set here for the same reason, and DocumentLocale copies both onto
 * <html> so portals (dialogs, menus) outside this subtree follow the language.
 */
export function CandidateShell({
  locale,
  meta,
  language,
  header = true,
  wide = false,
  children,
}: {
  locale: CandidateLocale;
  meta?: React.ReactNode;
  language?: React.ReactNode;
  /**
   * The closing cards on artboard A12 stand on the paper with no bar above
   * them. Nothing on those screens belongs in a frame: the flow is over, and
   * the bar would offer a brand and a language switch for a page with no next
   * question to read.
   */
  header?: boolean;
  /**
   * No 1000px cap on the main area. The exam page uses it so the two-column
   * reading view can use the width it asks for; every other screen of the exam
   * centres its own column. The exam brings its own root (`.exam-theme`), so the wide
   * frame does not add `.brand-theme`.
   */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const t = candidateT(locale);
  return (
    <div lang={locale} dir={dirOf(locale)} className={cn("min-h-dvh bg-ex-bg", !wide && "brand-theme")}>
      <DocumentLocale locale={locale} />
      {header ? (
      <header className="flex h-16 items-center justify-between gap-4 bg-ex-ink px-5 text-white sm:px-7">
        <BrandLockup byline={t("common.byline")} onInk />
        <span className="flex min-w-0 items-center gap-3">
          {meta ? (
            <span className="hidden min-w-0 truncate rounded-full bg-white/10 px-3 py-1 text-[13px] text-[#d5d9dc] md:inline">{meta}</span>
          ) : null}
          {language}
        </span>
      </header>
      ) : null}
      <main className={wide ? "mx-auto w-full" : "mx-auto w-full max-w-[1000px]"}>{children}</main>
    </div>
  );
}

/**
 * Server-side entry for the frame's language picker: nothing to show for a
 * single language. The picker itself is a client component (LanguagePicker).
 */
export function LanguageSwitch({
  locales,
  current,
}: {
  locales: CandidateLocale[];
  current: CandidateLocale;
}) {
  if (locales.length < 2) return null;
  return <LanguagePicker locales={locales} current={current} />;
}

/**
 * The reading column. Each artboard fixes its own width: 600 for the intro,
 * 720 for the device check and the written answer, 760 for the video answer,
 * 490 for the closing cards.
 */
export function CandidateColumn({
  width,
  padding = "px-7 pt-[52px] pb-[60px]",
  children,
}: {
  width: number | "full";
  padding?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex justify-center ${padding}`}>
      <div className="w-full" style={width === "full" ? undefined : { maxWidth: width }}>
        {children}
      </div>
    </div>
  );
}
