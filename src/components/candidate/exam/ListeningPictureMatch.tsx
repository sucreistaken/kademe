"use client";

import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { slotTone } from "./exam-look";
import { ExamImage } from "./ExamImage";
import { radioKeys } from "./item-parts";
import { targetViews, withMatch } from "./match-targets";
import { letterStates, personName, pictureExample, pictureHolders, pictureTiles } from "./listening-picture-match";

/*
 * Picture matching on a Teil listening page (A2 Hören "Gespräch", user 2026-12-14: "I don't understand what to do",
 * then: pictures and people side by side, everything on one screen without any scrolling). On a computer the main
 * column holds two halves: the pictures on the start side as an even grid of equal tiles (three across, the example's
 * picture dimmed with "Beispiel: Konstantin" under its letter, a picture someone chose wears that person's number in a
 * small blue tag), the people on the end side as compact rows ("1. Nora", the state word, the letters as small square
 * buttons; yellow while open, blue once answered, never right or wrong). The picture grid takes the height of the rows
 * (it has none of its own), so the tiles shrink or grow with them and nothing scrolls. Below lg the two stack, the
 * pictures first. No dropdown, no number heading: the rows carry the state.
 */

/** A letter button: a small white square, ink-filled once picked. */
const LETTER =
  "relative flex size-[32px] shrink-0 items-center justify-center rounded-[9px] border font-exam-head text-[16px] font-semibold leading-none disabled:cursor-not-allowed";
const LETTER_FREE = "border-[#bfb490] bg-white text-ex-ink hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)]";
/** A letter another person chose: still clickable, tinted blue with that person's number, so "each letter once" shows. */
const LETTER_TAKEN = "border-ex-done-line bg-[#e8f6fa] text-ex-soft hover:border-ex-ink";
/** The picked letter: the answered blue with ink text, like every picked option (OPTION_ON). */
const LETTER_PICKED = "border-ex-done-line bg-ex-done text-ex-ink";

export function ListeningPictureMatch({
  item,
  answer,
  onChange,
  disabled,
  flagged,
  state,
}: {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  flagged: boolean;
  /** The state word of a row (ListeningQuestion's `State`). */
  state: (done: boolean, flagged: boolean) => ReactNode;
}) {
  const uid = useId();
  const ti = useT("examItems");
  if (item.content.kind !== "MATCHING") return null;
  const rows = item.content.left;
  const rowOrder = rows.map((l) => l.id);
  const matches = answer.matches ?? {};
  const views = targetViews(item.content.right);
  const tiles = pictureTiles(views, pictureExample(item.part?.instruction ?? ""));
  const holders = pictureHolders(matches, rowOrder);

  return (
    <div className="grid gap-3 lg:h-[max(260px,calc(100dvh-280px))] lg:grid-cols-[minmax(0,min(48%,560px))_minmax(0,1fr)] lg:gap-4" data-listen-row="picture">
      {/* The pictures: on a computer they fill the rows' height (absolute, so they add none of their own). */}
      <div className="relative min-h-0">
        <ul
          aria-label={ti("matchTargets")}
          dir="ltr"
          className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-5 lg:absolute lg:inset-0 lg:grid-cols-3 lg:auto-rows-[minmax(0,1fr)]"
          data-role="picture-strip"
        >
          {tiles.map((t) => {
            const badge = t.kind === "target" ? t.view.badge : t.badge;
            const taken = t.kind === "target" ? (holders.get(t.view.id) ?? []) : [];
            return (
              <li
                key={t.kind === "target" ? t.view.id : `example-${t.badge}`}
                className={cn(
                  "relative flex min-h-0 items-center justify-center overflow-hidden rounded-[10px] border bg-white p-1 max-lg:aspect-[3/2]",
                  taken.length ? "border-ex-done-line" : "border-ex-line",
                  t.example !== null && "opacity-55",
                )}
                data-picture={badge}
                data-example={t.example !== null ? "" : undefined}
              >
                {t.kind === "target" && t.view.image ? (
                  <ExamImage sequence={item.sequence} image={t.view.image} fill rounded="rounded-[6px]" className="bg-white" />
                ) : null}
                <span
                  aria-hidden
                  className="absolute start-1 top-1 flex size-6 items-center justify-center rounded-full border border-ex-line bg-white font-exam-head text-[13px] font-semibold text-ex-ink shadow-sm"
                >
                  {badge}
                </span>
                {taken.length ? (
                  <span className="tnum absolute end-1 top-1 rounded-full bg-ex-done-line px-1.5 py-px text-[12px] font-semibold text-ex-ink" data-role="picture-tag">
                    <span aria-hidden>{taken.join(", ")}</span>
                    <span className="sr-only">{ti("matchUsedAt", { n: taken.join(", ") })}</span>
                  </span>
                ) : null}
                {t.example !== null ? (
                  <span
                    lang="de"
                    className={cn(
                      "absolute inset-x-1 rounded-[6px] bg-white/90 px-1 text-center text-[12px] font-semibold leading-tight text-ex-soft",
                      // No picture to show (the bank leaves the example's out): the caption stands in the middle of the tile.
                      t.kind === "example" ? "top-1/2 -translate-y-1/2" : "bottom-1 truncate",
                    )}
                  >
                    Beispiel: {t.example}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {/* The people: one compact row each, the letters beside the name when they fit, under it when not. */}
      <div className="flex flex-col gap-1.5 lg:h-full lg:justify-center">
        {rows.map((l, n) => {
          const picked = matches[l.id];
          const textId = `${uid}-p${n}`;
          const letters = letterStates(views, matches, l.id, rowOrder);
          return (
            <div
              key={l.id}
              className={cn("flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] border px-3 py-[5px] lg:max-h-[64px] lg:flex-1", slotTone(!!picked))}
              data-match-row={l.id}
              data-state={picked ? "done" : "empty"}
            >
              <p id={textId} lang="de" className="min-w-0 flex-[1_0_auto] text-[16px] font-semibold leading-tight text-ex-ink">
                <span className="tnum">{n + 1}.</span> {personName(l.text)}
              </p>
              {state(!!picked, flagged && n === 0)}
              <div role="radiogroup" aria-labelledby={textId} dir="ltr" className="flex flex-wrap gap-[3px]">
                {letters.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={s.on}
                    title={s.label}
                    lang="de"
                    tabIndex={s.on || (!picked && i === 0) ? 0 : -1}
                    disabled={disabled}
                    onKeyDown={radioKeys}
                    // Several people may share a picture, as in every listening matching: a pick never clears another row.
                    onClick={() => onChange({ matches: withMatch(matches, l.id, s.on ? null : s.id) })}
                    data-demo-option={`${l.id}:${s.id}`}
                    data-picked={s.on ? "" : undefined}
                    data-taken={s.takenBy.length ? s.takenBy.join(",") : undefined}
                    className={cn(LETTER, s.on ? LETTER_PICKED : s.takenBy.length ? LETTER_TAKEN : LETTER_FREE)}
                  >
                    {s.badge}
                    {s.on ? (
                      <span aria-hidden className="absolute -end-1 -top-1 flex size-3.5 items-center justify-center rounded-full bg-white text-ex-ink shadow-sm">
                        <Check className="size-2.5" strokeWidth={4} />
                      </span>
                    ) : null}
                    {s.takenBy.length && !s.on ? (
                      <>
                        <span aria-hidden className="tnum absolute -bottom-1 -end-1 rounded-full bg-ex-done-line px-1 text-[10px] leading-[14px] text-ex-ink">
                          {s.takenBy.join(",")}
                        </span>
                        <span className="sr-only">{ti("matchUsedAt", { n: s.takenBy.join(", ") })}</span>
                      </>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
