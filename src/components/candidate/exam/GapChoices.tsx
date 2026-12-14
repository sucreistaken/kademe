"use client";

import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { CURRENT_RING, OPTION_IDLE, OPTION_ON, gapPill, slotTone } from "./exam-look";
import { radioKeys } from "./item-parts";

/**
 * The gaps of a sentence (or a short text) that are answered from a few words, outside the multiple-choice cloze page
 * (non-Teil grammar items such as "Jede Änderung dieses Vertrags bedarf ___ Schriftform."). They used to be drop-downs;
 * the same rule as the cloze answer sheet applies now (user 2026-12-14: "with a dropdown the student does not understand
 * what to do"): the gap in the text is a numbered pill (yellow while empty, blue with its word, ink ring while current)
 * and under the text one short line says what to do, then each such gap's words as buttons, always in view.
 */

/**
 * A filled gap with a light "×" on its corner that takes the word out again (user 2026-12-15: "hepsinde hafif bir çarpı
 * olsun"). The "×" is a button of its own beside the gap's button (a button never holds another), set on the gap's
 * corner so the text never moves. Not drawn while the gap is empty or the inputs are off.
 */
export function GapClearWrap({ filled, disabled, label, onClear, children }: { filled: boolean; disabled?: boolean; label: string; onClear?: () => void; children: ReactNode }) {
  if (!onClear || !filled || disabled) return <>{children}</>;
  return (
    <span className="relative inline-flex align-baseline">
      {children}
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={onClear}
        data-gap-clear=""
        className="absolute -end-1 -top-2 z-10 inline-flex size-[18px] items-center justify-center rounded-full border border-ex-line bg-white text-ex-soft shadow-[0_1px_2px_#1d23291f] hover:border-ex-ink hover:text-ex-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ex-teal"
      >
        <X aria-hidden className="size-3" strokeWidth={3} />
      </button>
    </span>
  );
}

/** The gap in the running text: a pill with its number, or its number and the chosen word. A click makes it current. */
export function ChoiceGapPill({
  number,
  value,
  current,
  label,
  emptyLabel,
  disabled,
  onClick,
  onClear,
  clearLabel = "",
}: {
  number: number;
  value: string;
  current: boolean;
  /** "Gap 2": the gap's name for a screen reader. */
  label: string;
  emptyLabel: string;
  disabled?: boolean;
  onClick: () => void;
  /** Takes the word out of the gap (the "×" on a filled gap). */
  onClear?: () => void;
  clearLabel?: string;
}) {
  return (
    <GapClearWrap filled={!!value.trim()} disabled={disabled} label={clearLabel} onClear={onClear}>
    <button
      type="button"
      lang="de"
      disabled={disabled}
      aria-label={`${label}: ${value || emptyLabel}`}
      aria-current={current ? "true" : undefined}
      data-choice-gap={number}
      onClick={onClick}
      className={gapPill(!!value.trim(), current)}
    >
      <span aria-hidden className="tnum text-[0.8em] font-normal text-ex-soft">
        {number}
      </span>
      {value ? <span lang="de">{value}</span> : null}
    </button>
    </GapClearWrap>
  );
}

export type ChoiceGapRow = { id: string; number: number; label: string; choices: readonly string[] };

/**
 * Under the text: the line that names the task, then one row of word buttons per gap. A single gap is one plain row of
 * words; several gaps each get their number badge (yellow empty, blue answered) and the current one the ink ring.
 */
export function ChoiceGapSheet({
  idPrefix,
  rows,
  values,
  current,
  disabled,
  onPick,
  onCurrent,
}: {
  /** Unique per item (useId), so the rows' label ids never clash on a page of several questions. */
  idPrefix: string;
  rows: readonly ChoiceGapRow[];
  values: Readonly<Record<string, string>> | undefined;
  /** The gap being answered now (activeGap); only drawn as such when there are several. */
  current: string | null;
  disabled?: boolean;
  onPick: (gapId: string, word: string) => void;
  onCurrent: (gapId: string) => void;
}) {
  const t = useT("exam");
  if (rows.length === 0) return null;
  const several = rows.length > 1;
  return (
    <div className="mt-4" data-role="gap-choices">
      <p className="mb-2 text-[14px] text-ex-soft" data-role="gap-choices-cue">
        {t(several ? "clozeSheetCue" : "gapChoiceCue")}
      </p>
      <ol className="flex flex-col gap-1.5">
        {rows.map((row) => {
          const chosen = values?.[row.id] ?? "";
          const filled = !!chosen.trim();
          const isCurrent = several && row.id === current;
          const labelId = `${idPrefix}-choice-${row.id}`;
          return (
            <li
              key={row.id}
              data-gap-choice-row={row.id}
              aria-current={isCurrent ? "step" : undefined}
              className={cn("flex items-start gap-3 rounded-[12px]", several && "px-2 py-1.5", isCurrent && CURRENT_RING)}
            >
              {several ? (
                <span
                  id={labelId}
                  className={cn("tnum mt-[5px] flex size-8 shrink-0 items-center justify-center rounded-full border font-exam-head text-[15px] font-semibold text-ex-ink", slotTone(filled))}
                >
                  <span className="sr-only">{row.label}</span>
                  <span aria-hidden>{row.number}</span>
                </span>
              ) : (
                <span id={labelId} className="sr-only">
                  {row.label}
                </span>
              )}
              <div
                role="radiogroup"
                aria-labelledby={labelId}
                lang="de"
                className="flex min-w-0 flex-1 flex-wrap gap-2"
                onFocus={() => (several && !isCurrent ? onCurrent(row.id) : undefined)}
              >
                {row.choices.map((word, i) => {
                  const on = word === chosen;
                  return (
                    <button
                      key={word}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      data-demo-option={word}
                      disabled={disabled}
                      tabIndex={on || (!filled && i === 0) ? 0 : -1}
                      onKeyDown={radioKeys}
                      onClick={() => onPick(row.id, word)}
                      className={cn(
                        "inline-flex min-h-[42px] min-w-[6rem] items-center gap-2 rounded-[12px] border px-4 py-1 text-start text-[16px] leading-[1.25] transition-[border-color,box-shadow,transform] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-not-allowed",
                        on ? OPTION_ON : OPTION_IDLE,
                      )}
                    >
                      <span lang="de" className="min-w-0 flex-1">
                        {word}
                      </span>
                      {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
