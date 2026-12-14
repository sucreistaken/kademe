"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, Check } from "lucide-react";
import { useLocale } from "next-intl";
import { placeCardImages, passageBlocks } from "@/lib/exam/passage-blocks";
import type { CandidateImage } from "@/lib/exam/safe";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { ANSWER_CARD, CARD_SHADOW, CLICK_LIFT, CUE, OPTION_DONE, OPTION_IDLE, passageSize, statePill } from "./exam-look";
import { LetterDisc } from "./MatchPicker";
import { currentRow, nextEmptyRow, useMatchUi } from "./match-ui";
import { adTitle, printedLetter, readingMatch, withMatch } from "./match-targets";
import type { PassageMatch } from "./PassageBody";
import { StimulusImages } from "./StimulusImages";
import { ADS_GRID_COLUMNS } from "./reading-width";

/**
 * Situations to adverts on a Teil reading page (B1 Lesen 2, the 2026-12-14 prototype "Okuma: durum, ilan"). Colour
 * rule (user 2026-12-14): every card is white, only small pills carry the state. On the start side the situation being
 * answered as a white card, its pill "Empty" (yellow) or "Answer: ad C" (blue), with "fits nobody" where the Teil has
 * it; the situations by number are the top bar's item card row, so there is no second number grid here. On the end
 * side one line names what to click ("Click the ad that fits situation 2"), then the adverts as a grid of white cards
 * (three across from about 1280px, the prototype's `.adg`) that lift with an ink rim on hover: a click gives that
 * advert to the current situation and moves on to the next empty one; a click on the situation's own advert takes it
 * back. An advert carries a blue "Situation N" tag for every situation that holds it, and an ink rim when the current
 * one does. Nothing is dragged; every row keeps one choice and an advert may still be
 * picked for two situations, as before (the answer shape is unchanged). The current situation is the open row the page
 * shares with the item card row in the top bar (MatchCardRow).
 *
 * Only the advert grid scrolls (the page never does), with the "More below" cue until its end is in view.
 */
export function AdsMatch({
  match,
  stimulus,
  textSize,
  stacked,
}: {
  match: PassageMatch;
  stimulus: { title: string; text: string; images?: CandidateImage[] };
  textSize: number;
  stacked: boolean;
}) {
  const t = useT("exam");
  const s = useT("examShell");
  const ti = useT("examItems");
  const a = useT("examCues");
  const uiLocale = useLocale();
  const ui = useMatchUi();
  const scroller = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 30);
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [textSize]);

  const { item, answer, onChange, disabled } = match;
  const model = readingMatch(item);
  if (item.content.kind !== "MATCHING" || !model?.grid) return null;
  const rows = item.content.left;
  const rowIds = rows.map((r) => r.id);
  const matches = answer.matches ?? {};
  const now = currentRow(rowIds, matches, ui.openRow) ?? rowIds[0];
  const at = rowIds.indexOf(now);
  const situation = rows[at];
  const chosen = model.views.find((v) => v.id === matches[now]);
  const { pieces, none } = model.grid;
  const blocks = passageBlocks(stimulus.text, stimulus.title);
  const placed = placeCardImages(blocks, stimulus.images);

  /** A click on a choice: give it to the current situation (or take it back), then move on to the next empty one. */
  const pick = (targetId: string) => {
    if (disabled) return;
    const next = matches[now] === targetId ? null : targetId;
    const after = withMatch(matches, now, next);
    onChange({ matches: after });
    if (next !== null) ui.setOpenRow(nextEmptyRow(rowIds, after, now));
  };
  /** The situations (by number) other than the current one that hold an advert. */
  const holders = (targetId: string) => rows.flatMap((r, n) => (r.id !== now && matches[r.id] === targetId ? [n + 1] : []));

  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 gap-x-6 gap-y-3",
        stacked ? "grid-cols-1 grid-rows-[auto_minmax(0,1fr)]" : "grid-cols-[minmax(0,320px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]",
      )}
      style={{ "--text-passage": passageSize(textSize) } as CSSProperties}
      data-role="ads-match"
    >
      {/* The situation being answered: a white card whose small pill carries the state (colour rule, user 2026-12-14).
          The situations by number are the item card row's in the top bar, so the page has no second number grid. */}
      <section aria-label={t("questionsPaneLabel")} className={cn("reading-scroll flex min-h-0 flex-col gap-3 overflow-y-auto p-[3px]", stacked && "max-h-[46dvh]")}>
        <div className={cn(ANSWER_CARD, "rounded-[28px_28px_28px_0] px-6 pb-5 pt-4")} data-role="situation-card" data-row={now}>
          <div className="flex items-center justify-between gap-3 text-[15px]">
            <span className="tnum font-exam-head font-semibold text-ex-ink">{s("situationOf", { n: at + 1, total: rows.length })}</span>
            <span className={statePill(!!chosen)} data-role="situation-state">
              {chosen ? (
                <>
                  <Check aria-hidden className="size-3.5" strokeWidth={3} />
                  {chosen.id === none?.id || chosen.badge === "0" ? a("answerNone", { label: chosen.label }) : a("answerAd", { letter: chosen.badge })}
                </>
              ) : (
                s("cardEmpty")
              )}
            </span>
          </div>
          <p aria-live="polite" lang="de" className="mb-4 mt-2 font-exam-head font-medium leading-[1.35] text-ex-ink" style={{ fontSize: "calc(var(--text-passage) * 1.3)" }}>
            {situation?.text}
          </p>
          {none ? (
            <button
              type="button"
              aria-pressed={matches[now] === none.id}
              disabled={disabled}
              onClick={() => pick(none.id)}
              data-ad-choice={none.id}
              className={cn(
                "flex min-h-[42px] w-full items-center gap-2.5 rounded-[12px] border px-4 py-[7px] text-start text-[16px] leading-[1.35] disabled:cursor-not-allowed",
                matches[now] === none.id ? OPTION_DONE : OPTION_IDLE,
              )}
            >
              <span lang="de" className="min-w-0 flex-1">
                {none.label}
              </span>
              {matches[now] === none.id ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
            </button>
          ) : null}
        </div>
      </section>

      {/* The adverts: the one thing that scrolls, named in one line over it ("Click the ad that fits situation 2"). */}
      <section aria-label={t("textPaneLabel")} className="flex min-h-0 flex-col gap-2">
        <p aria-live="polite" className="flex-none font-exam-head text-[16px] font-semibold text-ex-ink" data-role="ads-hint">
          {a("adClickHint", { n: at + 1 })}
        </p>
        <div className="relative min-h-0 flex-1">
        <div ref={scroller} tabIndex={0} className="reading-scroll absolute inset-0 overflow-y-auto p-[3px] pb-14 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal" data-role="text-scroll">
          <div lang="de" className="@container flex flex-col gap-3 text-passage text-ex-ink">
            <StimulusImages sequence={item.sequence} images={placed.above} />
            {pieces
              .filter((p) => p.kind !== "ad")
              .map((p, i) =>
                p.kind === "text" ? (
                  <p key={`t${i}`} className="whitespace-pre-line leading-[1.5]">
                    {p.lines.join("\n")}
                  </p>
                ) : p.kind === "example" ? (
                  // The worked example as one compact line (lead 2026-12-14): it must not push the adverts down.
                  <p
                    key={`e${i}`}
                    title={[p.block.title, ...p.block.lines].filter(Boolean).join(" ")}
                    className="flex min-w-0 items-center gap-2 rounded-full border border-dashed border-[#8c815f] px-3 py-1 text-[14px] leading-[1.35] text-ex-soft"
                    data-role="passage-example"
                  >
                    <span className="shrink-0 rounded-full bg-ex-line px-2 py-px text-[12px] font-semibold uppercase tracking-[0.06em] text-ex-ink">Beispiel</span>
                    <span className="min-w-0 truncate">
                      {p.block.title ? <span className="font-semibold">{p.block.title} </span> : null}
                      {p.block.lines.join(" ")}
                    </span>
                  </p>
                ) : null,
              )}
            {/* Title about 16px and body about 14px at the default text size (prototype `.adg`); each row as tall as its own longest advert, so six adverts fit at 1366x650. */}
            <div
              role="group"
              aria-label={ti("matchTargets")}
              className={ADS_GRID_COLUMNS}
              style={{ fontSize: "calc(var(--text-passage) * 0.82)" }}
              data-role="ad-grid"
            >
              {pieces.map((p) => {
                if (p.kind !== "ad") return null;
                const { title, lines } = adTitle(p.card);
                const images = placed.inBlock.get(p.at);
                // A title that starts with the advert's own letter ("A) Computerkurs") already shows it: no second letter.
                const marker = p.card.marker ?? "";
                const ownLetter = !!title && !!marker && printedLetter(title)?.toLowerCase() === marker.toLowerCase();
                const body = (
                  <>
                    <span className="flex items-center gap-2.5">
                      {ownLetter ? null : <LetterDisc badge={marker} tone={p.target?.disc ?? null} small />}
                      {title ? <b className="min-w-0 flex-1 font-exam-head text-[1.14em] font-semibold leading-[1.3]">{title}</b> : null}
                    </span>
                    {lines.length ? <span className="mt-1 block whitespace-pre-line leading-[1.4]">{lines.join("\n")}</span> : null}
                    {images?.length ? <StimulusImages sequence={item.sequence} images={images} className="mt-2" /> : null}
                  </>
                );
                if (!p.target) {
                  // An advert no situation can take (the worked example's): shown, not pickable.
                  return (
                    <div key={p.at} className="flex flex-col rounded-[16px] border border-dashed border-[#c9bf9c] bg-transparent px-[18px] py-[13px] text-ex-soft" data-role="ad-card" aria-disabled="true">
                      {body}
                    </div>
                  );
                }
                const on = matches[now] === p.target.id;
                // Every situation that holds this advert, the current one first: each a small blue tag on the card.
                const tags = [...(on ? [at + 1] : []), ...holders(p.target.id)];
                return (
                  <button
                    key={p.at}
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    onClick={() => pick(p.target!.id)}
                    data-ad-choice={p.target.id}
                    data-role="ad-card"
                    className={cn(
                      // White like every card (colour rule, user 2026-12-14); the one the current situation holds has an ink
                      // rim, and the blue tags say which situations hold it.
                      "relative flex flex-col items-stretch rounded-[16px] border bg-white px-[18px] py-[13px] text-start text-ex-ink disabled:cursor-not-allowed disabled:hover:translate-y-0",
                      CARD_SHADOW,
                      on ? "border-ex-ink shadow-[0_0_0_2px_var(--color-ex-ink)]" : cn("border-[#bfb490]", CLICK_LIFT),
                    )}
                  >
                    {tags.length ? (
                      <span lang={uiLocale} className="mb-2 flex flex-wrap gap-1.5" data-role="ad-tags">
                        {tags.map((n) => (
                          <span key={n} className={statePill(true)}>
                            {n === at + 1 && on ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : null}
                            {s("situationCard", { n })}
                          </span>
                        ))}
                      </span>
                    ) : null}
                    {body}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-20 items-end justify-center bg-gradient-to-b from-transparent via-ex-bg/85 to-ex-bg pb-2.5 transition-opacity duration-200",
            atEnd && "opacity-0",
          )}
          data-role="scroll-hint"
        >
          <span className={cn(CUE, CARD_SHADOW)}>
            <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
            {t("scrollAnswers")}
          </span>
        </div>
        </div>
      </section>
    </div>
  );
}
