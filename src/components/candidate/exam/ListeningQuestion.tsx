"use client";

import { useId, type ReactNode, type Ref } from "react";
import { Bookmark, Check } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateItem } from "@/lib/exam/safe";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import type { ItemAnswer } from "@/lib/exam/types";
import { ANSWER_CARD, OPTION_DONE, OPTION_IDLE, OPTION_OPEN } from "./exam-look";
import { radioKeys } from "./item-parts";
import { listenRowKind, optionTone, sideBySide, statementLabel, tfPromptShown, type OptionTone } from "./listening-rows";

/*
 * One question of a Teil listening page as a compact row (prototype 2026-12-14, `.lq`; user 2026-12-14: "make it a
 * no-brainer"). The statement or question stem is the thing to read, in semibold; beside it a small state mark and
 * Mark; the options on the end side (true/false side by side, a/b/c stacked or side by side when short), under the
 * stem when the row is narrow. The row is white; only the options carry the state: yellow while the question is open,
 * the picked one blue with a check. Never right or wrong.
 *
 * True/false and one-answer choice questions are drawn here; any other kind (matching, short text, a choice with
 * pictures or several answers) keeps its own view (`fallback`) inside the same white card, under the same small head.
 */

const TONE: Record<OptionTone, string> = { open: OPTION_OPEN, on: OPTION_DONE, idle: OPTION_IDLE };

export type ListenMark = { flagged: boolean; busy: boolean; onToggle: () => void };

/** Grid of a row: stem | state and Mark | options; from lg (true/false) or 1241px (choice) the options sit on the end side. */
const ROW_TF = "grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_230px] min-[1241px]:grid-cols-[minmax(0,1fr)_auto_290px]";
const ROW_CHOICE = "grid-cols-[minmax(0,1fr)_auto] min-[1241px]:grid-cols-[minmax(0,1fr)_auto_450px]";
const OPTS_TF = "col-span-full lg:col-span-1";
const OPTS_CHOICE = "col-span-full min-[1241px]:col-span-1";

export function ListeningQuestion({
  item,
  number,
  label,
  labelId,
  headingRef,
  answer,
  onChange,
  disabled,
  done,
  mark,
  fallback,
}: {
  item: CandidateItem;
  /** The question's number in the section. */
  number: number;
  /** "Question 3": said to a screen reader; the row shows the number. */
  label: string;
  labelId: string;
  headingRef?: Ref<HTMLHeadingElement>;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  /** Fully answered. */
  done: boolean;
  /** The Mark toggle on a navigable section; null without one. */
  mark: ListenMark | null;
  /** The question's own view, for a kind the row does not draw. */
  fallback: ReactNode;
}) {
  const uid = useId();
  const kind = listenRowKind(item);
  const heading = (
    <h2 id={labelId} ref={headingRef} tabIndex={-1} className="sr-only">
      {label}
    </h2>
  );

  if (kind === "tf" && item.content.kind === "TFNG") {
    const content = item.content;
    const values = tfngChoices({ twoWay: content.twoWay, wording: content.wording });
    const count = content.statements.length;
    return (
      <div className={cn(ANSWER_CARD, "divide-y divide-ex-line")} data-listen-row="tf">
        {heading}
        {tfPromptShown(item) ? (
          <p lang="de" className="px-4 pt-2.5 pb-1 text-[16px] font-semibold text-ex-soft">
            {item.prompt}
          </p>
        ) : null}
        {content.statements.map((s, n) => {
          const picked = answer.tfng?.[s.id];
          const textId = `${uid}-s${n}`;
          return (
            <div key={s.id} className={cn("grid items-center gap-x-3.5 gap-y-2 px-4 py-2.5 [@media(max-height:760px)]:py-2", ROW_TF)} data-statement={s.id}>
              <Stem id={textId} label={statementLabel(number, n, count)} text={s.text} />
              <Aside done={!!picked} mark={n === 0 ? mark : null} />
              <div role="radiogroup" aria-labelledby={textId} className={cn("grid grid-flow-col auto-cols-fr gap-2", OPTS_TF)}>
                {values.map(([v, text], i) => {
                  const on = picked === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      lang="de"
                      tabIndex={on || (!picked && i === 0) ? 0 : -1}
                      disabled={disabled}
                      onKeyDown={radioKeys}
                      onClick={() => onChange({ tfng: { ...(answer.tfng ?? {}), [s.id]: v } })}
                      data-demo-option={`${s.id}:${v}`}
                      data-tone={optionTone(on, !!picked)}
                      className={cn(
                        "flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-[12px] border px-3 py-1 text-center font-exam-head text-[17px] font-semibold leading-tight disabled:cursor-not-allowed",
                        TONE[optionTone(on, !!picked)],
                      )}
                    >
                      {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                      {text}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (kind === "choice" && item.content.kind === "CHOICE") {
    const options = item.content.options;
    const picked = answer.choiceIds?.[0];
    const answered = !!picked;
    const textId = `${uid}-stem`;
    const side = sideBySide(options.map((o) => o.text));
    return (
      <div className={cn(ANSWER_CARD, "grid items-center gap-x-3.5 gap-y-2 px-4 py-2.5 [@media(max-height:760px)]:py-2", ROW_CHOICE)} data-listen-row="choice">
        {heading}
        <Stem id={textId} label={String(number)} text={item.prompt} />
        <Aside done={done} mark={mark} />
        <div role="radiogroup" aria-labelledby={textId} lang="de" className={cn(side ? "grid grid-flow-col auto-cols-fr gap-2 max-sm:grid-flow-row" : "flex flex-col gap-1.5", OPTS_CHOICE)}>
          {options.map((o, i) => {
            const on = picked === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (!answered && i === 0) ? 0 : -1}
                disabled={disabled}
                onKeyDown={radioKeys}
                onClick={() => onChange({ choiceIds: [o.id] })}
                data-demo-option={o.id}
                data-tone={optionTone(on, answered)}
                className={cn(
                  "flex min-h-[44px] w-full min-w-0 items-center gap-2.5 rounded-[12px] border px-3.5 py-1.5 text-start text-[17px] leading-[1.3] disabled:cursor-not-allowed",
                  TONE[optionTone(on, answered)],
                )}
              >
                <span aria-hidden className="shrink-0 font-exam-head text-[15px] font-semibold text-ex-soft">
                  {String.fromCharCode(97 + i)}
                </span>
                <span className="min-w-0 flex-1">{o.text}</span>
                {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Any other kind: its own view in the white card, under a small head with the number, the state mark and Mark.
  return (
    <div className={cn(ANSWER_CARD, "px-4 py-3 [@media(max-height:760px)]:py-2")} data-listen-row="other">
      {heading}
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span aria-hidden className="tnum font-exam-head text-[18px] font-semibold text-ex-ink">
          {number}.
        </span>
        <Aside done={done} mark={mark} />
      </div>
      {fallback}
    </div>
  );
}

/** "3. Die Sprecherin trainiert ...": the thing to read, semibold and at least the body size. */
function Stem({ id, label, text }: { id: string; label: string; text: string }) {
  return (
    <p id={id} lang="de" className="min-w-0 whitespace-pre-line text-[18px] font-semibold leading-[1.35] text-ex-ink">
      <span className="tnum me-1.5 font-exam-head">{label}.</span>
      {text}
    </p>
  );
}

/** The small state mark ("Empty" in dark yellow, a blue check once answered) and the Mark toggle. */
function Aside({ done, mark }: { done: boolean; mark: ListenMark | null }) {
  const shell = useT("examShell");
  const nav = useT("examNav");
  const cw = useT("cheatWarning");
  return (
    <div className="flex items-center justify-end gap-2">
      <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-[14px] font-semibold", done ? "text-[#07505f]" : "text-[#5c4800]")} data-role="question-state">
        {done ? (
          <>
            <Check aria-hidden className="size-4" strokeWidth={3} />
            <span className="sr-only">{shell("cardAnswered")}</span>
          </>
        ) : (
          shell("cardEmpty")
        )}
      </span>
      {mark ? (
        <button
          type="button"
          aria-pressed={mark.flagged}
          disabled={mark.busy}
          onClick={mark.onToggle}
          title={mark.flagged ? cw("flagSetHelp") : undefined}
          data-demo-mark=""
          className={cn(
            "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full border-[1.5px] border-ex-ink px-2.5 font-exam-head text-[13px] font-semibold disabled:cursor-not-allowed",
            mark.flagged ? "bg-ex-ink text-white" : "bg-white text-ex-ink hover:bg-ex-bg",
          )}
        >
          <Bookmark aria-hidden className={cn("size-3.5", mark.flagged && "fill-white")} strokeWidth={2} />
          {mark.flagged ? cw("flagSet") : nav("flag")}
        </button>
      ) : null}
    </div>
  );
}
