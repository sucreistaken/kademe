"use client";

import { useT, type TypedT } from "@/i18n/candidate-client";
import { writingLength, type WritingLength, type WritingLengthFields } from "@/lib/exam/writing-length";

type Expectations = (
  | ({ section: "WRITING" } & WritingLengthFields)
  | { section: "SPEAKING"; thinkSeconds: number; answerSeconds: number }
) & {
  /** So the answer field can point at the box (aria-describedby). */
  id?: string;
};

const CRITERIA = {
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
  const line =
    props.section === "WRITING"
      ? lengthExpectation(t, writingLength(props))
      : t("expectTimes", { think: props.thinkSeconds, answer: props.answerSeconds });
  return (
    <div id={props.id} className="mt-5 rounded-[12px] bg-canvas px-4 py-3" data-role="assessment">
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
