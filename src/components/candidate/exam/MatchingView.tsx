"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { gapRowNumber, linkPassage } from "@/lib/exam/insertion-gaps";
import { passageBlocks } from "@/lib/exam/passage-blocks";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { ANSWER_CARD, CURRENT_RING, OPTION_DONE, OPTION_IDLE, OPTION_ON, OPTION_USED, slotTone } from "./exam-look";
import { radioKeys } from "./item-parts";
import { ExamImage } from "./ExamImage";
import { LetterDisc, MatchPicker } from "./MatchPicker";
import { currentRow, MatchUiProvider, nextEmptyRow, useHasMatchUi, useMatchUi } from "./match-ui";
import { cardLabel, cardNumbers, cardTitles, pickerChoices, rowCards, targetViews, withMatch } from "./match-targets";
import { playWave } from "./exam-wave";

/**
 * Matching, the ways it is answered. Nothing is dragged; every row gets one choice.
 *
 *  - Text insertion whose gaps are found in the reading text: the gaps are
 *    buttons in the text (PassageBody, in the reading pane) that open the one
 *    list (MatchPicker), and this column holds only the lettered sentences, as
 *    a reference that shows where each one has gone.
 *  - Rows that are the cards of the reading text ("Text 1" ... "Text 5" to
 *    headings A ... J, `rowCards`): each card is headed by a slot (yellow empty,
 *    blue chosen) and this column holds the headings as rows to click, for the
 *    text whose slot was clicked or the first without a heading (2026-12-14
 *    prototype "Which heading fits?"); a heading another text holds is dashed
 *    and names it, the pick is answered blue with an ink check.
 *  - Every other matching item (and an insertion whose gaps cannot be found):
 *    each row is a numbered white statement with one "Choose" button that opens
 *    the list; the button and the number are yellow until chosen, blue after.
 *
 * Rows hold the aliased target ids the server sent; a cleared row is removed,
 * never stored as "".
 */

/** How the item is answered, said in the exam's language under the prompt. */
const INSERT_INSTRUCTION = "Klicken Sie auf eine Lücke im Text und wählen Sie den passenden Satz. Jeden Satz können Sie nur einmal verwenden.";
const INSERT_ROWS_INSTRUCTION = "Wählen Sie für jede Lücke den passenden Satz. Jeden Satz können Sie nur einmal verwenden.";
const PICTURE_INSTRUCTION = "Wählen Sie für jede Nummer das passende Bild.";
export const MATCH_INSTRUCTION = "Wählen Sie für jede Nummer die passende Antwort.";

export function matchInstruction(kind: { linked: boolean; gapRows: boolean; pictures: boolean }): string {
  if (kind.linked) return INSERT_INSTRUCTION;
  if (kind.gapRows) return INSERT_ROWS_INSTRUCTION;
  return kind.pictures ? PICTURE_INSTRUCTION : MATCH_INSTRUCTION;
}

/** Targets short enough to stand as buttons on every row: at most this many, each label at most this long. */
const INLINE_MAX_TARGETS = 8;
const INLINE_MAX_LABEL = 24;

/**
 * Whether a matching item's rows are answered with a button per target (names, a few words: "Anna", "Anzeige B")
 * instead of a list each row opens (user 2026-12-14: no drop-down where the options can be shown as buttons). Long
 * sentences and pictures keep the list: as buttons on every row they would fill the screen. So do targets that name the
 * numbered adverts of the text ("Anzeige 1" ... "Anzeige 6"): six buttons under every situation read as clutter, one
 * list per situation is calmer (user 2026-12-15: "dropdown olsa daha sade durur").
 */
export function inlineTargets(views: ReadonlyArray<{ label: string; image?: unknown; numbered?: boolean }>): boolean {
  return views.length > 0 && views.length <= INLINE_MAX_TARGETS && views.every((v) => !v.image && !v.numbered && v.label.trim().length <= INLINE_MAX_LABEL);
}

type MatchingViewProps = {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  hidePrompt?: boolean;
  /** The item's prompt, drawn by the caller. */
  prompt: ReactNode;
};

export function MatchingView(props: MatchingViewProps) {
  const shared = useHasMatchUi();
  // The reading pane shares the open list with this column through the exam's provider; any other page has none, so the item brings its own.
  return shared ? <MatchingBody {...props} /> : <MatchUiProvider><MatchingBody {...props} /></MatchUiProvider>;
}

function MatchingBody({ item, answer, onChange, disabled, hidePrompt, prompt }: MatchingViewProps) {
  const ti = useT("examItems");
  const uid = useId();
  const ui = useMatchUi();
  // A card of the top row opens a row's list (MatchCardRow): the row comes into view first, in its scrolling pane.
  const rowList = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!ui.openRow) return;
    const row = rowList.current?.querySelector<HTMLElement>(`[data-match-row="${CSS.escape(ui.openRow)}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [ui.openRow]);
  // A click on a row's card in the top row (`data-match-card`) waves that row for half a second (user 2026-12-15).
  useEffect(() => {
    let frame = 0;
    const onClick = (e: MouseEvent) => {
      const rowId = (e.target as Element | null)?.closest?.("[data-match-card]")?.getAttribute("data-match-card");
      if (!rowId) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const row = rowList.current?.querySelector<HTMLElement>(`[data-match-row="${CSS.escape(rowId)}"]`);
        // The listening page waves its rows itself (its `showRow`), after its own glide.
        if (row && !row.closest('[data-role="listening-part"]')) playWave(row);
      });
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      window.cancelAnimationFrame(frame);
    };
  }, []);
  if (item.content.kind !== "MATCHING") return null;
  const rows = item.content.left;
  const rowOrder = rows.map((l) => l.id);
  const matches = answer.matches ?? {};
  // The advert titles and the gap markers live in the reading text beside the item.
  const reading = item.stimulus?.kind === "READING" ? item.stimulus : null;
  const views = targetViews(
    item.content.right,
    reading ? cardTitles(reading.text, reading.title) : undefined,
    reading ? cardNumbers(reading.text, reading.title) : undefined,
  );
  /** Short targets ("Anzeige 3"): the list's button need not be as wide as a sentence. */
  const shortList = views.length > 0 && views.every((v) => v.numbered);
  const blocks = reading ? passageBlocks(reading.text, reading.title) : null;
  const link = blocks ? linkPassage(blocks, rows) : null;
  // The rows are the cards of the text ("Text 1" ... "Text 5"): their choices are drawn in the cards (PassageBody).
  const cards = blocks && !link ? rowCards(blocks, rows) : null;
  const gallery = views.filter((v) => v.image);
  const gapRows = link !== null || rows.every((l) => gapRowNumber(l.text) !== null);
  // Text insertion uses each sentence once, so a sentence picked for a second gap leaves the first; other matching may share a target.
  const setRow = (rowId: string, targetId: string | null) => onChange({ matches: withMatch(matches, rowId, targetId, gapRows) });
  // A row is named by its gap number in an insertion item, by its card's number when its choice is in the card, else by its place in the list.
  const rowNumber = (rowId: string): string | number => {
    const at = cards?.get(rowId);
    if (blocks && at !== undefined) return cardLabel(blocks[at], rows.find((l) => l.id === rowId)?.text ?? "");
    return link?.numbers.get(rowId) ?? (gapRows ? gapRowNumber(rows.find((l) => l.id === rowId)?.text ?? "") : null) ?? rowOrder.indexOf(rowId) + 1;
  };
  const usedKey = gapRows && !cards ? "insertUsedIn" : "matchUsedAt";
  const hintFor = (usedBy: string[]) => ti(usedKey, { n: usedBy.map(rowNumber).join(", ") });
  const instruction = matchInstruction({ linked: link !== null, gapRows, pictures: gallery.length > 0 });
  /** The targets as a reference beside the text: the choices are made in the text (its gaps, or its cards). */
  const inText = link !== null || cards !== null;
  /** Rows answered with buttons instead of a list to open: a few short targets without pictures (inlineTargets). */
  const inlineRows = !gapRows && inlineTargets(views);

  // A click on a sentence of the list goes to the gap whose list is open, like a click inside that list.
  const place = (targetId: string) => {
    if (disabled || !ui.openRow || !rowOrder.includes(ui.openRow)) return;
    setRow(ui.openRow, targetId);
    ui.closeRow(ui.openRow);
  };

  /** Headings to texts: the text the list answers now (its slot clicked, else the first without a heading). */
  const cardIds = cards ? rowOrder.filter((id) => cards.has(id)) : [];
  const cardNow = cards ? currentRow(cardIds, matches, ui.openRow) : null;
  /** A card row by its own words ("Text 2", German exam content), as its slot in the text says it. */
  const rowText = (rowId: string) => rows.find((l) => l.id === rowId)?.text.trim() ?? String(rowNumber(rowId));
  /** One heading per text: a click picks it for the current text (again: takes it back), then the next empty text is current. */
  const pickForCard = (targetId: string) => {
    if (disabled || !cardNow) return;
    const next = matches[cardNow] === targetId ? null : targetId;
    const after = withMatch(matches, cardNow, next, gapRows);
    onChange({ matches: after });
    if (next !== null) ui.setOpenRow(nextEmptyRow(cardIds, after, cardNow));
  };

  return (
    <div>
      {hidePrompt ? null : prompt}
      {/* On a page of several items with the same prompt, the note is said once too. */}
      {/* Headings to texts say it in their list's title ("Which one fits Text 1?"): no note, the room goes to the list. */}
      {hidePrompt || cards ? null : (
        <p lang="de" className="mt-3 text-[15px] text-ex-soft">
          {instruction}
        </p>
      )}
      {gallery.length > 0 ? (
        <div className="mt-4 grid max-w-[720px] grid-cols-2 gap-3 sm:grid-cols-3">
          {gallery.map((v) => (
            <figure key={v.id} lang="de" className="m-0 min-w-0">
              <div className="relative">
                <ExamImage sequence={item.sequence} image={v.image!} />
                <span className="absolute start-2 top-2 flex size-8 items-center justify-center rounded-full bg-white text-[15px] font-semibold text-ink shadow-sm">{v.badge}</span>
              </div>
              {v.caption ? <figcaption className="mt-1.5 text-[14px] text-ink-2">{v.caption}</figcaption> : null}
            </figure>
          ))}
        </div>
      ) : null}
      {cards && cardNow ? (
        // Headings to texts (2026-12-14 look): the list answers one text at a time, the one whose slot was clicked, else
        // the first without a heading. A heading another text holds is dashed and says which; the pick is answered blue with an ink check.
        <div className={hidePrompt ? undefined : "mt-3"} data-insert-list="" data-card-rows="">
          <h3 id={`${uid}-for`} className="font-exam-head text-[1.15em] font-semibold text-ex-ink">
            {ti("cardRowsTitle", { label: rowText(cardNow) })}
          </h3>
          <ol role="group" aria-labelledby={`${uid}-for`} dir="ltr" data-card-list="" className="mt-2.5 flex flex-col gap-2">
            {views.map((v) => {
              const holders = rows.filter((l) => l.id !== cardNow && matches[l.id] === v.id).map((l) => l.id);
              const on = matches[cardNow] === v.id;
              const where = holders.map(rowText).join(", ");
              return (
                <li key={v.id} data-insert-sentence={v.id}>
                  {/* A long heading wraps (user 2026-12-15: "tam metni görmüyor"): it is read whole, never cut. */}
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    title={v.label}
                    data-demo-option={`${cardNow}:${v.id}`}
                    onClick={() => pickForCard(v.id)}
                    className={cn(
                      "flex min-h-[42px] w-full items-center gap-2.5 rounded-[12px] border px-3 py-1.5 text-start text-[16px] leading-[1.35] transition-colors disabled:cursor-not-allowed",
                      on ? OPTION_DONE : holders.length ? OPTION_USED : OPTION_IDLE,
                    )}
                  >
                    {v.ownLetter ? null : <LetterDisc badge={v.badge} tone={v.disc} small />}
                    <span lang="de" className="min-w-0 flex-1">
                      {v.label}
                    </span>
                    {holders.length && !on ? (
                      <span className="tnum shrink-0 text-[14px]">
                        <span aria-hidden>{`(${where})`}</span>
                        <span className="sr-only">{ti("matchUsedAt", { n: where })}</span>
                      </span>
                    ) : null}
                    {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : inText ? (
        // Text insertion: the sentences as a reference, where each one has gone; a click places it in the gap whose list is open.
        <ol aria-label={ti("matchTargets")} data-insert-list="" dir="ltr" className="mt-4 flex flex-col gap-2">
          {views.map((v) => {
            const holders = rows.filter((l) => matches[l.id] === v.id).map((l) => l.id);
            const used = holders.length > 0;
            const where = holders.map(rowNumber).join(", ");
            return (
              <li
                key={v.id}
                data-insert-sentence={v.id}
                onClick={() => place(v.id)}
                className={cn(
                  "flex items-start gap-3 rounded-[12px] border px-3.5 py-2.5 text-[16px] leading-[1.45]",
                  used ? "border-dashed border-[#8c815f] bg-transparent text-ex-soft" : "border-[#bfb490] bg-white text-ex-ink",
                  ui.openRow && !disabled && "cursor-pointer hover:border-ex-ink",
                )}
              >
                {v.ownLetter ? null : <LetterDisc badge={v.badge} tone={v.disc} />}
                <span lang="de" className="min-w-0 flex-1 pt-0.5">
                  {v.label}
                </span>
                {used ? (
                  <span className="tnum mt-0.5 shrink-0 rounded-full bg-ex-done px-2 py-0.5 text-[13px] font-semibold text-ex-ink">
                    <span aria-hidden>{`→ ${where}`}</span>
                    <span className="sr-only">{ti(usedKey, { n: where })}</span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <ol ref={rowList} className="mt-4 flex flex-col gap-3">
          {rows.map((l, n) => {
            const chosen = views.find((v) => v.id === matches[l.id]);
            const textId = `${uid}-row${n}`;
            const buttonId = `${uid}-pick${n}`;
            const open = ui.openRow === l.id && !disabled;
            return (
              <li
                key={l.id}
                data-match-row={l.id}
                dir="ltr"
                // The row is the question's own box (user 2026-12-15): yellow while it has no choice, blue once it has one
                // (answered, never right or wrong); the chosen target is ink with white text, the open row ink-ringed.
                className={cn(ANSWER_CARD, slotTone(!!chosen), "grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 px-4 py-3.5")}
              >
                <span aria-hidden className="tnum mt-0.5 flex size-7 items-center justify-center rounded-full border border-ex-ink/30 bg-white font-exam-head text-[14px] font-semibold text-ex-ink">
                  {n + 1}
                </span>
                <p id={textId} lang="de" className="text-[16px] leading-[1.5] text-ex-ink">
                  {l.text}
                </p>
                {inlineRows ? (
                  // Short targets (names, a few words): every target as a button on the row, no list to open (user
                  // 2026-12-14: no drop-down where the options can be shown as buttons). The pick is ink with a check.
                  <div role="radiogroup" aria-labelledby={textId} className="col-start-2 flex flex-wrap gap-2" data-match-choices={l.id}>
                    {views.map((v, i) => {
                      const on = matches[l.id] === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          tabIndex={on || (!chosen && i === 0) ? 0 : -1}
                          disabled={disabled}
                          onKeyDown={radioKeys}
                          onClick={() => setRow(l.id, v.id)}
                          data-demo-option={`${l.id}:${v.id}`}
                          className={cn(
                            "inline-flex min-h-[42px] items-center gap-2 rounded-[12px] border px-3 py-1 text-start text-[16px] leading-[1.25] transition-[border-color,box-shadow,transform] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-not-allowed",
                            on ? OPTION_ON : OPTION_IDLE,
                          )}
                        >
                          {v.ownLetter ? null : <LetterDisc badge={v.badge} tone={v.disc} small />}
                          <span lang="de">{v.label}</span>
                          {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                <div className="col-start-2">
                  <MatchPicker
                    wide
                    rowId={l.id}
                    choices={pickerChoices(views, matches, l.id, rowOrder, hintFor)}
                    clearLabel={chosen ? ti("matchClear") : null}
                    listLabel={`${n + 1}: ${ti("matchTargets")}`}
                    disabled={disabled}
                    onPick={(targetId) => setRow(l.id, targetId)}
                    triggerId={buttonId}
                    triggerLabelledBy={`${textId} ${buttonId}`}
                    triggerAttrs={{ "data-match-trigger": l.id }}
                    triggerClassName={cn(
                      "flex h-11 w-full items-center gap-3 rounded-[12px] border px-3 text-start text-[16px] transition-colors disabled:cursor-not-allowed",
                      shortList ? "max-w-[16rem]" : "max-w-[34rem]",
                      chosen ? OPTION_ON : OPTION_IDLE,
                      open && CURRENT_RING,
                    )}
                    triggerChildren={
                      <>
                        {chosen ? (
                          <>
                            {chosen.ownLetter ? null : <LetterDisc badge={chosen.badge} tone={chosen.disc} />}
                            <span lang="de" className="min-w-0 flex-1 truncate font-semibold">
                              {chosen.label}
                            </span>
                          </>
                        ) : (
                          <span className="min-w-0 flex-1 text-ex-soft">{ti("matchPlaceholder")}</span>
                        )}
                        <ChevronDown aria-hidden className={cn("size-4 shrink-0", chosen ? "text-white/75" : "text-ex-soft")} strokeWidth={2.5} />
                      </>
                    }
                  />
                </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
