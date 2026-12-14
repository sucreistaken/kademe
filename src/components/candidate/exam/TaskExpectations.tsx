"use client";

import { ChevronDown } from "lucide-react";
import { useT, type TypedT } from "@/i18n/candidate-client";
import { writingLength, type WritingLength, type WritingLengthFields } from "@/lib/exam/writing-length";
import { durationParts, MINUTES_FROM_SECONDS } from "./teil-screens";

type Expectations = (
  | ({ section: "WRITING" } & WritingLengthFields)
  | { section: "SPEAKING"; thinkSeconds: number; answerSeconds: number }
) & {
  /** So the answer field can point at the box (aria-describedby). */
  id?: string;
};

export const CRITERIA = {
  WRITING: ["assessTask", "assessOrganised", "assessRange", "assessAccuracy"],
  SPEAKING: ["assessTask", "assessCoherent", "assessRange", "assessAccuracy", "assessFluency", "assessPronunciation"],
} as const;

/** The length line of a writing task, or null when the task gives no length (an official task that prints none). */
export function lengthExpectation(t: TypedT<"examItems">, length: WritingLength): string | null {
  switch (length.kind) {
    case "RANGE":
      return t("expectLength", { min: length.min, max: length.max });
    case "MIN":
      return t("expectLengthMin", { min: length.min });
    case "ABOUT":
      return t("expectLengthAbout", { n: length.about });
    case "NONE":
      return null;
  }
}

/** A duration as the candidate reads it: "30 s" below two minutes, "20 min" (or "2 min 30 s") from two minutes on. */
export function durationText(te: TypedT<"teilExam">, seconds: number): string {
  const d = durationParts(seconds);
  switch (d.kind) {
    case "SECONDS":
      return te("durSeconds", { n: d.seconds });
    case "MINUTES":
      return te("durMinutes", { n: d.minutes });
    case "MINUTES_SECONDS":
      return te("durMinutesSeconds", { m: d.minutes, s: d.seconds });
  }
}

/**
 * The times line of a speaking task. Below two minutes each, the line every exam has always shown ("30 s to think,
 * 60 s to speak"); a longer time (an official C1 task prepares for 20 minutes) is said in minutes, never "1200 s".
 */
export function speakingTimesLine(t: TypedT<"examItems">, te: TypedT<"teilExam">, think: number, answer: number): string {
  if (think < MINUTES_FROM_SECONDS && answer < MINUTES_FROM_SECONDS) return t("expectTimes", { think, answer });
  return te("expectTimes", { think: durationText(te, think), answer: durationText(te, answer) });
}

/**
 * What a writing or speaking task expects, said before the candidate starts:
 * the length or the times, and what the answer is looked at for. The list is
 * the same for every task of the section and comes from the UI dictionary, so
 * it carries no level, score or grader guidance. It is the quietest box of the
 * task screen (13 to 14px, no border, two columns), so the task above it
 * keeps the eye.
 */
export function TaskExpectations(props: Expectations) {
  const t = useT("examItems");
  const te = useT("teilExam");
  const line =
    props.section === "WRITING"
      ? lengthExpectation(t, writingLength(props))
      : speakingTimesLine(t, te, props.thinkSeconds, props.answerSeconds);
  return (
    <div id={props.id} className="mt-5 rounded-[16px] bg-white/60 px-4 py-3" data-role="assessment">
      <div className="text-overline uppercase text-muted">{t("assessTitle")}</div>
      {line ? <p className="tnum mt-1.5 text-[14px] font-semibold text-ink">{line}</p> : null}
      <ul role="list" className="mt-1.5 grid list-disc gap-x-6 gap-y-0.5 ps-4 text-[13.5px] leading-[1.5] text-ink-2 marker:text-muted sm:grid-cols-2">
        {CRITERIA[props.section].map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the answer is assessed on, folded behind one small line at the foot of a task column (the writing page's fold,
 * user 2026-12-14): useful once, noise every time after. A speaking task's times are on its recorder instead.
 */
export function AssessmentFold({ section }: { section: keyof typeof CRITERIA }) {
  const t = useT("examItems");
  return (
    <details className="group text-[15px] text-ex-soft" data-role="assessment">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-[8px] py-1 font-semibold text-ex-soft hover:text-ex-ink [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" strokeWidth={2.5} />
        {t("assessTitle")}
      </summary>
      <ul role="list" className="mt-1 list-disc ps-9 leading-[1.6] marker:text-ex-soft">
        {CRITERIA[section].map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
    </details>
  );
}
