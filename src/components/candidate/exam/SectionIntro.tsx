"use client";

import { useState, type Ref } from "react";
import { useTranslations } from "next-intl";
import { Clock, ListChecks } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { SectionCheer } from "@/components/candidate/exam/SectionCheer";
import { ErrorLine } from "@/components/candidate/exam/ErrorLine";
import { WarmupOffer } from "@/components/candidate/exam/warmup/Warmup";
import { TutorialButton } from "@/components/candidate/exam/tutorial/TutorialButton";
import { useTutorialSuppression } from "@/components/candidate/exam/tutorial/use-tutorial-suppression";
import { TutorialPlayer } from "@/components/candidate/exam/tutorial/TutorialPlayer";
import { TUTORIAL_SCRIPTS } from "@/components/candidate/exam/tutorial/scripts";
import type { WarmupAction, WarmupState } from "@/components/candidate/exam/warmup/warmup-state";
import { textRuleKey } from "@/components/candidate/exam/section-rule";
import type { CandidateState } from "@/lib/exam-flow";
import { useT } from "@/i18n/candidate-client";
import { introNeedsMixedPlaysRule } from "@/lib/exam/listening-plays";
import { currentSitting, teilPartChip } from "./teil-screens";

/**
 * The screen before a section: its length, its rules, the "get ready" row
 * (the how-it-works video and the warm-up offer) and the start button.
 *
 * A Teil module (`teil` set) says what a Teil exam needs instead of the course test's words: the sitting it belongs
 * to ("Sitting 1 of 2" at B2 and C1), its parts by their German names (a dialogue part as "Sprechen 3: Gespräch mit
 * einer Computerstimme", with a line in the candidate's language under the list, D14), the parts not in this exam
 * (dialogue parts without stock), and rules that promise nothing about difficulty order or one play count for every
 * clip.
 */
export function SectionIntro({
  sections,
  cur,
  maxPlays,
  mode,
  claimedLevel,
  teil,
  clipboardBlock,
  warmHere,
  warmDo,
  busy,
  onStart,
  failure,
  headingRef,
  noted = false,
}: {
  sections: CandidateState["sections"];
  cur: NonNullable<CandidateState["current"]>;
  maxPlays: number;
  mode: CandidateState["mode"];
  claimedLevel: CandidateState["claimedLevel"];
  /** A Teil exam (CandidateState.teil); absent for every other exam. */
  teil?: CandidateState["teil"];
  /** Writing: whether pasting is blocked, which changes the writing rule. */
  clipboardBlock: boolean;
  warmHere: WarmupState;
  warmDo: (action: WarmupAction) => unknown;
  busy: boolean;
  onStart: () => void;
  failure: { text: string; retry: () => void } | null;
  headingRef: Ref<HTMLHeadingElement>;
  /**
   * The last section logged something for the teacher (a silent signal or a live warning): one calm
   * yellow-soft line. It never names a detector or a threshold, never promises anything about the
   * score and never threatens; it says the AI noted it, a teacher reviews it, and what helps next.
   */
  noted?: boolean;
}) {
  const t = useT("exam");
  const n = useT("examNav");
  const sec = useT("section");
  const f = useT("examFlow");
  const te = useT("teilExam");
  const td = useT("teilDialog");
  const tt = useTranslations("tutorial");
  const [watching, setWatching] = useState(false);
  useTutorialSuppression(watching);
  return (
    <div className="grid w-full gap-x-10 gap-y-6 px-4 sm:px-6 min-[1600px]:px-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] [@media(max-height:760px)]:gap-y-3 [@media(max-height:760px)]:py-4">
      <div className="min-w-0 lg:pt-4 [@media(max-height:760px)]:lg:pt-0">
        {sections.some((x) => x.position === cur.position - 1 && x.skipped) ? (
          <p role="status" className="mb-4 rounded-[12px] border border-ex-empty-line bg-ex-empty px-4 py-3 text-[15px] leading-[1.5] text-ex-ink">
            {f("skippedNote")}
          </p>
        ) : null}
        {noted ? (
          <Notice role="status" className="mb-4">
            {f("notedNote")}
          </Notice>
        ) : null}
        <SectionCheer sections={sections} current={cur.section} position={cur.position} />
      </div>
      <div className="min-w-0 rounded-[18px] bg-white p-6 shadow-[0_1px_3px_#1d23291f] sm:p-8 [@media(max-height:760px)]:p-5 [@media(max-height:760px)]:sm:p-5">
      <div className="tnum text-[14px] font-semibold uppercase tracking-[0.04em] text-ex-soft">
        {t("sectionOf", { n: cur.position, total: cur.total })}
        {teil?.sittings === 2 ? ` · ${te("sittingOf", { n: currentSitting({ teil }, cur.section), total: 2 })}` : null}
      </div>
      {(() => {
        const s = sections.find((x) => x.position === cur.position)!;
        // A Teil module, and a Teil placement's objective section (`parts` without `teil`), count parts, not questions.
        const count = teil || s.parts
          ? te("parts", { n: s.parts?.length ?? Number(s.itemsLabel) })
          : s.itemsLabel.includes("-")
            ? t("itemsAdaptive", { range: s.itemsLabel })
            : cur.section === "WRITING" || cur.section === "SPEAKING"
              ? t("tasks", { n: s.itemsLabel })
              : s.textOnly
                ? n("texts", { n: s.itemsLabel })
                : t("items", { n: s.itemsLabel });
        // A Teil module: its own first rule (no difficulty order, no single play count for every clip).
        const teilRule = !teil
          ? null
          : cur.section === "GRAMMAR"
            ? te("ruleGrammar")
            : cur.section === "LISTENING"
              ? te("ruleListening")
              : cur.section === "SPEAKING"
                ? te("ruleSpeaking")
                : cur.section === "WRITING"
                  ? f(clipboardBlock ? "ruleWritingPaste" : "ruleWritingPlain")
                  : te("ruleReading");
        return (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="mt-1 font-exam-head text-[30px] [@media(max-height:760px)]:text-[26px] leading-[1.2] font-semibold text-ex-ink outline-none">
              {sec(cur.section)}
            </h1>
            <div className="tnum mt-3 [@media(max-height:760px)]:mt-2 flex flex-wrap gap-2">
              <span className="inline-flex h-9 [@media(max-height:760px)]:h-8 items-center gap-2 rounded-full bg-ex-bg px-3.5 text-[15px] font-semibold text-ex-ink">
                <Clock aria-hidden className="size-4 text-ex-soft" strokeWidth={2.25} />
                {t("minutes", { n: s.minutes })}
              </span>
              <span className="inline-flex h-9 [@media(max-height:760px)]:h-8 items-center gap-2 rounded-full bg-ex-bg px-3.5 text-[15px] font-semibold text-ex-ink">
                <ListChecks aria-hidden className="size-4 text-ex-soft" strokeWidth={2.25} />
                {count}
              </span>
            </div>
            {teil && s.parts?.length ? (
              <div className="mt-4 [@media(max-height:760px)]:mt-2.5">
                <h2 className="sr-only">{te("partsTitle")}</h2>
                <ol lang="de" className="flex flex-wrap gap-2" data-role="teil-parts">
                  {s.parts.map((p) => {
                    // A dialogue part says it is a conversation with a recorded voice (D14).
                    const chip = teilPartChip(teil.level, p);
                    return (
                      <li
                        key={p.id}
                        data-dialog={chip.dialog ? "" : undefined}
                        className="inline-flex min-h-8 items-center rounded-full border border-ex-line bg-ex-bg px-3 py-1 text-[14px] font-semibold leading-[1.3] text-ex-soft"
                      >
                        {chip.label}
                      </li>
                    );
                  })}
                </ol>
                {s.parts.some((p) => teilPartChip(teil.level, p).dialog) ? (
                  <p className="mt-2 text-[14px] leading-[1.5] text-ex-soft" data-role="teil-dialog-note">
                    {td("introNote")}
                  </p>
                ) : null}
                {s.omittedParts?.length ? (
                  <p className="mt-2 text-[14px] leading-[1.5] text-ex-soft" data-role="teil-omitted">
                    {te("omitted", { parts: s.omittedParts.join(", ") })}
                  </p>
                ) : null}
              </div>
            ) : null}
            <ul className="mt-4 [@media(max-height:760px)]:mt-3 flex flex-col gap-2 [@media(max-height:760px)]:gap-1 text-[17px] [@media(max-height:760px)]:text-[15px] leading-[1.5] [@media(max-height:760px)]:leading-[1.4] text-ex-ink">
              {[
                teilRule ??
                (s.textOnly
                  ? n(textRuleKey(s.textKinds), { n: s.itemsLabel, minutes: Math.max(1, Math.round(s.minutes / Number(s.itemsLabel))) })
                  : s.navigable && cur.section === "GRAMMAR"
                    // A course test's form is not ordered by difficulty, so it must not promise "easier to harder".
                    ? n(mode === "COURSE_TEST" ? "ruleGRAMMARCourse" : "ruleGRAMMARFixed")
                    : cur.section === "WRITING"
                      ? f(clipboardBlock ? "ruleWritingPaste" : "ruleWritingPlain")
                      : cur.section === "LISTENING" && mode === "COURSE_TEST"
                        // Every clip follows the exam's count unless it carries its own lower one; the player shows what is left.
                        ? sec("ruleLISTENINGCourse", { plays: maxPlays })
                        : cur.section === "LISTENING" && introNeedsMixedPlaysRule(maxPlays, mode, claimedLevel)
                          ? sec("ruleLISTENINGMixed", { plays: maxPlays })
                          : sec(`rule${cur.section}` as "ruleGRAMMAR", { plays: maxPlays })),
                ...(s.navigable ? [n("ruleBack"), n("ruleReview")] : [t("ruleNoBack")]),
                t("ruleClock"),
              ].map((rule) => (
                <li key={rule} className="flex items-start gap-3">
                  <span aria-hidden className="mt-[9px] [@media(max-height:760px)]:mt-[7px] size-2 shrink-0 rounded-full bg-ex-yellow" />
                  {rule}
                </li>
              ))}
            </ul>
          </>
        );
      })()}
      {/* The get-ready row (practice question, how-it-works video, skip) as the yellow card; Warmup.tsx's own cream row is overridden here. */}
      <div className="[@media(max-height:760px)]:[&>*]:mt-2.5! [&>*]:rounded-[14px]! [&>*]:border! [&>*]:border-ex-empty-line! [&>*]:bg-ex-empty!">
        <WarmupOffer
          state={warmHere}
          onTry={() => warmDo({ type: "try" })}
          onSkip={() => warmDo({ type: "skip" })}
          video={<TutorialButton script={TUTORIAL_SCRIPTS[cur.section]} onOpen={() => setWatching(true)} />}
          videoLead={tt("watchLead")}
        />
      </div>
      <TutorialPlayer script={TUTORIAL_SCRIPTS[cur.section]} open={watching} onOpenChange={setWatching} />
      <button
        type="button"
        disabled={busy}
        onClick={onStart}
        className="mt-6 [@media(max-height:760px)]:mt-3 inline-flex h-12 [@media(max-height:760px)]:h-11 w-full items-center justify-center rounded-full bg-ex-yellow px-8 font-exam-head text-[17px] font-semibold text-ex-ink transition-colors hover:bg-[#ffe04f] disabled:cursor-not-allowed disabled:bg-[#e6e2d8] disabled:text-[#59626a] sm:w-auto"
      >
        {busy ? t("saving") : t("startSection")}
      </button>
      {failure ? <ErrorLine text={failure.text} onRetry={failure.retry} /> : null}
      </div>
    </div>
  );
}
