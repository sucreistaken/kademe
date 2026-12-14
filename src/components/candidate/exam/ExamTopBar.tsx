"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LanguagePicker } from "@/components/candidate/LanguagePicker";
import { ProctorInfoLine, ProctorNotice } from "@/components/candidate/exam/ProctorNotice";
import { StudentLanguage } from "@/components/candidate/exam/exam-language";
import { PetalGlyph } from "@/components/visual/brand-mark";
import { TimerPill } from "@/components/candidate/exam/TimerPill";
import { recordingLabel } from "@/lib/proctor/recording-status";
import { useT } from "@/i18n/candidate-client";
import { isCandidateLocale, type CandidateLocale } from "@/i18n/locale";
import { cn } from "@/lib/cn";
import { nextTextSize } from "./exam-shell";
import { TEXT_SIZES, type TextSize } from "./question-pages";

/**
 * Which short line the recording chip carries: the screen when it is recorded
 * (the thing a student forgets is visible), otherwise the camera. The full
 * list of what is recorded stays in the chip's tooltip.
 */
export function recordingChipKind(recLabel: ReturnType<typeof recordingLabel>, screenShare: boolean): "screen" | "camera" {
  if (recLabel) return recLabel === "screen" || recLabel === "cameraScreen" || recLabel === "cameraAudioScreen" ? "screen" : "camera";
  return screenShare ? "screen" : "camera";
}

/** An outlined pill on the dark bar (the prototype's `.mini`); pressed it turns white with ink text. */
export const BAR_PILL =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#6b757f] bg-transparent px-3.5 text-[15px] text-white transition-colors hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-yellow aria-pressed:bg-white aria-pressed:text-ex-ink disabled:cursor-not-allowed disabled:opacity-60";

/**
 * The dark bar over the exam (2026-12-14 redesign, prototype `.top`): the Campus German petals and the exam's name on
 * the start side, the sections of the exam in the middle with the open one a yellow pill (status, not navigation),
 * then the time left with the recording chip beside it, and the tools as outlined pills (A+ text size, Help). On a
 * section introduction the language picker stands where the clock will be. `itemRow` (the item cards) hangs under
 * the bar inside the same sticky header, so the pages that measure the header (`data-exam-top-bar`) leave room for it.
 * The proctor's notices float under the whole header.
 */
export function ExamTopBar({
  inQuestion,
  sectionName,
  sections,
  examTitle,
  showLanguagePicker,
  lang,
  locales,
  proctored,
  recLabel,
  screenShare,
  remainingMs,
  sectionMs,
  token,
  sectionPosition,
  onWatchTutorial,
  textSize,
  itemRow,
}: {
  /** A question (or the review) is open: the clock and the tools show. */
  inQuestion: boolean;
  /** The open section's name (the only one shown when `sections` is not given, as in the tutorial's demo bar). */
  sectionName: string;
  /** Every section of the exam in order, the open one `current`. */
  sections?: ReadonlyArray<{ key: string; name: string; current: boolean }>;
  /** "German B1 level exam"; the tutorial's demo bar leaves it out and shows the petals alone. */
  examTitle?: string;
  /** Kept for callers of the older bar (the bar is full width now); unused. */
  counter?: string;
  wide?: boolean;
  /** A section introduction outside the warm-up practice. */
  showLanguagePicker: boolean;
  lang: string;
  locales: CandidateLocale[];
  proctored: boolean;
  /** What the continuous recording captures right now, if it reports it. */
  recLabel: ReturnType<typeof recordingLabel>;
  screenShare: boolean;
  remainingMs: number;
  /** The open section's full length; decides whether the clock has a "low" step. */
  sectionMs: number;
  token: string;
  sectionPosition: number;
  /** Opens the how-it-works video for the open section; the Help pill shows only while a question is on screen. */
  onWatchTutorial?: () => void;
  /** The text size of a Teil reading or listening page and a writing task's text; absent elsewhere. */
  textSize?: { value: TextSize; onChange: (size: TextSize) => void };
  /** The item cards of the part on screen, under the dark bar. */
  itemRow?: ReactNode;
}) {
  const t = useT("exam");
  const s = useT("examShell");
  const rec = useT("recordingSafety");
  const tt = useTranslations("tutorial");
  const recText = recLabel ? rec(recLabel) : screenShare ? t("recordingOn") : t("cameraOn");
  const chip = proctored ? <RecordingChip text={recordingChipKind(recLabel, screenShare) === "screen" ? t("recordingChipScreen") : t("recordingChipCamera")} full={recText} /> : null;
  const path = sections && sections.length > 0 ? sections : [{ key: "only", name: sectionName, current: true }];
  return (
    // A stuck column of a split page sits under this header's measured height (SplitRow finds it by TOP_BAR_ATTR); a
    // Teil reading page fills the window under it (ReadingPartPage). The dark row is h-14 (56px times the exam scale) and the edge 1px.
    <header className="sticky top-0 z-20 border-b border-ex-line bg-ex-bg" data-exam-top-bar="">
      {/* The proctor's notices warn: the student's own language under a German question screen (exam-language.tsx). */}
      <StudentLanguage>
        <ProctorNotice />
      </StudentLanguage>
      <div className="flex h-14 items-center gap-4 bg-ex-ink px-4 text-[16px] text-white sm:px-6 min-[1600px]:px-8" data-role="exam-bar">
        <div className="flex min-w-0 shrink items-center gap-3.5 font-exam-head font-semibold">
          <PetalGlyph className="h-[26px]" />
          {examTitle ? (
            <span title={examTitle} className="hidden min-w-0 truncate whitespace-nowrap xl:inline">
              {examTitle}
            </span>
          ) : null}
        </div>
        <ol aria-label={s("sectionsLabel")} className="flex min-w-0 flex-1 justify-center gap-1 overflow-hidden">
          {path.map((p) => (
            <li
              key={p.key}
              aria-current={p.current ? "step" : undefined}
              title={p.name}
              className={cn(
                "truncate whitespace-nowrap rounded-full px-2.5 py-1 lg:px-3.5",
                p.current ? "shrink-0 bg-ex-yellow font-semibold text-ex-ink" : "hidden text-[#d5d9dc] md:block",
              )}
            >
              {p.name}
            </li>
          ))}
        </ol>
        {showLanguagePicker && isCandidateLocale(lang) ? <LanguagePicker locales={locales} current={lang} /> : null}
        {inQuestion ? (
          <TimerPill key={`${token}.${sectionPosition}`} remainingMs={remainingMs} sectionMs={sectionMs} token={token} sectionPosition={sectionPosition} aside={chip} />
        ) : (
          chip
        )}
        {inQuestion && textSize ? <TextSizeButton value={textSize.value} onChange={textSize.onChange} /> : null}
        {inQuestion && onWatchTutorial ? (
          <button type="button" onClick={onWatchTutorial} title={tt("howItWorks")} className={BAR_PILL}>
            {s("help")}
          </button>
        ) : null}
      </div>
      {itemRow}
      <StudentLanguage>
        <ProctorInfoLine />
      </StudentLanguage>
    </header>
  );
}

const SIZE_LABEL = ["textSizeNormal", "textSizeLarger", "textSizeLargest"] as const;

/**
 * "A+": the size of a reading page's text and questions (17, 19, 21px), as the Goethe digital exam offers. One pill
 * that steps to the next size and back to the first after the largest; it says the size in use to a screen reader.
 */
function TextSizeButton({ value, onChange }: { value: TextSize; onChange: (size: TextSize) => void }) {
  const t = useT("exam");
  const label = `${t("textSize")}: ${t(SIZE_LABEL[Math.max(0, TEXT_SIZES.indexOf(value))])}`;
  return (
    <button type="button" aria-label={label} title={label} onClick={() => onChange(nextTextSize(value))} className={BAR_PILL} data-role="text-size" data-size={value}>
      <span aria-hidden className="font-exam-head font-semibold">
        A+
      </span>
    </button>
  );
}

/**
 * "Something is recording you", next to the clock: a gently breathing red dot
 * (the one place red is allowed besides the brand) and a few words, outlined on
 * the dark bar. The full list is the tooltip and, for a screen reader, the
 * hidden text; the visible words are cut with an ellipsis rather than ever
 * running into a neighbour.
 */
function RecordingChip({ text, full }: { text: string; full: string }) {
  return (
    <span
      title={full}
      data-recording-chip
      className="hidden h-8 max-w-[210px] shrink items-center gap-2 whitespace-nowrap rounded-full border border-[#6b757f] px-3 text-[13px] font-semibold text-white md:inline-flex"
    >
      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-red motion-safe:animate-[rec-pulse_1.6s_ease-in-out_infinite]" />
      <span aria-hidden className="min-w-0 truncate">
        {text}
      </span>
      <span className="sr-only">{full}</span>
    </span>
  );
}
