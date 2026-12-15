"use client";

import { useId, type ReactNode } from "react";
import { Bookmark, Check } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { CURRENT_RING, OPTION_IDLE, OPTION_ON, OPTION_USED, slotTone } from "./exam-look";
import { GapClearWrap } from "./GapChoices";
import { pickStatement, speakerTitleKey, statementKey, statementParts } from "./listening-rows";
import { targetViews, withMatch } from "./match-targets";
import { currentRow, useMatchUi } from "./match-ui";

/*
 * People to statements on a Teil listening page (B2 Hören 1 "Welche Aussage (a bis j) passt zu welcher Person?"; owner
 * 2026-12-15: every person repeated all ten statements as pills, so each person read as a new question: "inanılmaz
 * soft, no-brainer olmalı"). Drawn like the reading page's headings to texts (MatchingView):
 *
 *  - The people of the question as small slots in one row, "Person 3 [?]": the box yellow with "?" while empty, blue
 *    with the chosen statement's letter once answered, a light x to clear it, an ink ring on the person the list answers
 *    now. A click makes that person current; to begin with it is the first person without an answer.
 *  - One line that says what to do: "Was sagt Person 3?".
 *  - The statements once, one under the other: each a full-width white button with its letter and its whole text. A
 *    click gives it to the current person, then the next person of the question without one becomes current. The
 *    current person's pick is answered blue with a check. A statement another person holds, in this question or in
 *    another question of the part (`heldElsewhere`), is dashed and names them, "(Person 1)", and stays pickable: the
 *    answer is one statement per person, as before.
 *
 * The current person is the open row the page shares (MatchUiProvider), so the part's card row in the top bar (a part
 * of one such question, C1 Hören 1) and the slots agree. The slots and the line stay at the top of the question card
 * while the statements scroll under them.
 */

export function ListeningSpeakers({
  item,
  answer,
  onChange,
  disabled,
  flagged,
  heldElsewhere,
  prompt,
}: {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  /** Marked for review: a small bookmark at the end of the slots. */
  flagged: boolean;
  /** Who holds a statement in the other questions of the part: `statementKey` of its words to the rows' words (heldInOthers). */
  heldElsewhere?: ReadonlyMap<string, readonly string[]>;
  /** The question's own prompt, when it says something the page does not (speakerPromptShown). */
  prompt?: ReactNode;
}) {
  const uid = useId();
  const ti = useT("examItems");
  const shell = useT("examShell");
  const cw = useT("cheatWarning");
  const ui = useMatchUi();
  if (item.content.kind !== "MATCHING") return null;
  const rows = item.content.left;
  const rowIds = rows.map((l) => l.id);
  const right = item.content.right;
  const matches = answer.matches ?? {};
  const views = targetViews(right);
  const parts = new Map(views.map((v) => [v.id, statementParts(v)]));
  const now = currentRow(rowIds, matches, ui.openRow);
  const nameOf = (rowId: string | null) => rows.find((l) => l.id === rowId)?.text.trim() ?? "";
  const keyOf = (targetId: string) => statementKey(right.find((r) => r.id === targetId)?.text ?? "");

  /** A statement for the current person (again: takes it back), then the next person without one is current. */
  const pick = (targetId: string) => {
    if (disabled || !now) return;
    const after = pickStatement(matches, rowIds, now, targetId);
    onChange({ matches: after.matches });
    ui.setOpenRow(after.current);
  };
  /** The x on a slot: the person loses the statement and is current, so the next click answers them again. */
  const clear = (rowId: string) => {
    if (disabled) return;
    onChange({ matches: withMatch(matches, rowId, null) });
    ui.setOpenRow(rowId);
  };

  return (
    <div className="flex flex-col gap-2 bg-inherit" data-listen-row="speakers">
      {prompt}
      {/* Stays at the top of the question card while the statements scroll under it: who is answered now, always in view.
          It takes the colour of the question's box (ListeningQuestion), so the box looks whole under it. */}
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-inherit pb-1 pt-2" data-role="speaker-head">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2.5" data-role="speaker-slots">
          {rows.map((l) => {
            const held = matches[l.id];
            const chosen = held ? parts.get(held) : undefined;
            const current = l.id === now;
            const name = l.text.trim();
            const state = chosen ? `${chosen.letter}: ${chosen.text}` : shell("cardEmpty");
            return (
              <GapClearWrap key={l.id} filled={!!held} disabled={disabled} label={`${name}: ${ti("matchClear")}`} onClear={() => clear(l.id)}>
                <button
                  type="button"
                  aria-label={`${name}, ${state}`}
                  title={chosen ? `${chosen.letter}: ${chosen.text}` : undefined}
                  aria-current={current ? "true" : undefined}
                  disabled={disabled}
                  onClick={() => ui.setOpenRow(l.id)}
                  data-match-row={l.id}
                  data-state={held ? "done" : "empty"}
                  data-current={current ? "" : undefined}
                  className={cn(
                    "inline-flex h-[40px] items-center gap-2 rounded-[12px] border bg-white pe-1.5 ps-3 text-[16px] font-semibold text-ex-ink transition-shadow disabled:cursor-not-allowed",
                    current ? cn("border-ex-ink", CURRENT_RING) : "border-ex-line hover:border-ex-ink",
                  )}
                >
                  <span lang="de">{name}</span>
                  <span
                    aria-hidden
                    className={cn("flex size-[28px] items-center justify-center rounded-[8px] border font-exam-head text-[16px] font-bold leading-none", slotTone(!!held))}
                    data-role="speaker-letter"
                  >
                    {chosen?.letter ?? "?"}
                  </span>
                </button>
              </GapClearWrap>
            );
          })}
          {flagged ? (
            <span className="ms-auto inline-flex items-center">
              <Bookmark aria-hidden className="size-3.5 fill-ex-ink text-ex-ink" strokeWidth={2} data-role="question-marked" />
              <span className="sr-only">{cw("flagSet")}</span>
            </span>
          ) : null}
        </div>
        <h3 id={`${uid}-for`} className="font-exam-head text-[1.15em] font-semibold text-ex-ink" data-role="speaker-title">
          {ti(speakerTitleKey(nameOf(now)), { label: nameOf(now) })}
        </h3>
      </div>
      <ol role="group" aria-labelledby={`${uid}-for`} dir="ltr" className="m-0 flex list-none flex-col gap-1.5 p-0" data-role="speaker-statements">
        {views.map((v) => {
          const { letter, text } = parts.get(v.id) ?? { letter: v.badge, text: v.label };
          const on = now !== null && matches[now] === v.id;
          const holders = [...rows.filter((l) => l.id !== now && matches[l.id] === v.id).map((l) => l.text.trim()), ...(heldElsewhere?.get(keyOf(v.id)) ?? [])].sort((a, b) =>
            a.localeCompare(b, "de", { numeric: true }),
          );
          const used = holders.length > 0 && !on;
          return (
            <li key={v.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() => pick(v.id)}
                data-demo-option={`${now ?? ""}:${v.id}`}
                data-statement-option={v.id}
                data-picked={on ? "" : undefined}
                data-held-by={used ? holders.join(", ") : undefined}
                className={cn(
                  "flex min-h-[40px] w-full items-center gap-2.5 rounded-[12px] border px-3 py-[5px] text-start text-[16px] leading-[1.35] transition-colors disabled:cursor-not-allowed",
                  on ? OPTION_ON : used ? OPTION_USED : OPTION_IDLE,
                )}
              >
                <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full border border-ex-line bg-white font-exam-head text-[15px] font-semibold text-ex-ink">
                  {letter}
                </span>
                <span lang="de" className="min-w-0 flex-1">
                  {text}
                </span>
                {used ? (
                  <span lang="de" className="tnum shrink-0 text-[14px]">
                    {`(${holders.join(", ")})`}
                  </span>
                ) : null}
                {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
