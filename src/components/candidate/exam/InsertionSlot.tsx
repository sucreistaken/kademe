"use client";

import { ChevronDown } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { CURRENT_RING, slotTone } from "./exam-look";
import { LetterDisc, MatchPicker } from "./MatchPicker";
import { useMatchUi } from "./match-ui";
import type { PickerChoice, TargetView } from "./match-targets";

/**
 * One gap of a text-insertion item, drawn in the reading text where its
 * marker stood: a small slot with the gap's number. Empty it is yellow with a
 * blank; filled it is blue and shows the sentence's letter and the start of the sentence.
 * Clicking it opens the list of sentences (MatchPicker).
 */
export function InsertionSlot({
  rowId,
  number,
  chosen,
  choices,
  disabled,
  onPick,
}: {
  rowId: string;
  number: number;
  chosen: TargetView | undefined;
  choices: readonly PickerChoice[];
  disabled?: boolean;
  onPick: (targetId: string | null) => void;
}) {
  const ti = useT("examItems");
  const ui = useMatchUi();
  const open = ui.openRow === rowId && !disabled;
  const gap = ti("gapLabel", { n: number });
  return (
    <MatchPicker
      rowId={rowId}
      choices={choices}
      clearLabel={chosen ? ti("matchClear") : null}
      listLabel={`${gap}: ${ti("matchTargets")}`}
      disabled={disabled}
      onPick={onPick}
      triggerLabel={`${gap}, ${chosen ? ti("clozeChosen", { word: chosen.badge }) : ti("gapEmpty")}`}
      triggerAttrs={{ "data-match-trigger": rowId }}
      // The 2026-12-14 look: a numbered pill in the line, yellow while empty, blue with its sentence, ringed while open.
      triggerClassName={cn(
        "mx-0.5 inline-flex h-8 max-w-full items-center gap-1.5 rounded-[10px] border px-2.5 align-middle text-[15px] font-semibold leading-none text-ex-ink transition-shadow disabled:cursor-not-allowed",
        slotTone(!!chosen),
        open ? CURRENT_RING : "hover:shadow-[0_0_0_2px_var(--color-ex-ink)]",
      )}
      triggerChildren={
        <>
          <span aria-hidden className="tnum text-[13px] text-ex-soft">
            {number}
          </span>
          {chosen ? (
            <>
              {chosen.ownLetter ? null : <LetterDisc badge={chosen.badge} tone={chosen.disc} small />}
              <span lang="de" className="min-w-0 max-w-[13rem] truncate font-semibold">
                {chosen.label}
              </span>
            </>
          ) : (
            <span aria-hidden className="w-12" />
          )}
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-ex-soft" strokeWidth={2.5} />
        </>
      }
      keepOpenFor="[data-insert-list]"
    />
  );
}
