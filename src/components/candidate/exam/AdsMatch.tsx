"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, Check, X } from "lucide-react";
import { useLocale } from "next-intl";
import { placeCardImages, passageBlocks } from "@/lib/exam/passage-blocks";
import type { CandidateImage } from "@/lib/exam/safe";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { CARD_SHADOW, CLICK_LIFT, CUE, CURRENT_RING, passageSize, slotTone } from "./exam-look";
import { LetterDisc } from "./MatchPicker";
import { currentRow, useMatchUi } from "./match-ui";
import { adTitle, printedLetter, readingMatch } from "./match-targets";
import { clearSituation, noneWording, pickForSituation, slotMark } from "./ads-worksheet";
import type { PassageMatch } from "./PassageBody";
import { StimulusImages } from "./StimulusImages";
import { ADS_GRID_COLUMNS } from "./reading-width";

/**
 * Situations to adverts on a Teil reading page (B1 Lesen 2), drawn as a worksheet the student reads at a glance (UX
 * review 2026-12-14, after "I could not even understand what happens"). Colour rule (user 2026-12-15): every situation
 * row is a question box, yellow while open and blue once answered; the picked answer is an ink pill with white text.
 * There is no worked example on this page (user 2026-12-15); the adverts keep their official letters.
 *
 * Start side (about 40 %): ALL situations as rows, each with its number, its full sentence and an answer slot at
 * the end: a white "?" pill while empty, the chosen advert's letter (or "-" for "no ad fits") in an ink pill once
 * answered, with a small "x" that clears it. The current row has a 2px ink ring and, under its sentence, "no ad fits"
 * as a small outlined button (never a field). A click on a row makes it current.
 *
 * End side (about 60 %): one line naming what to click ("Click the ad that fits situation 2"), then the adverts as a
 * grid of white cards that lift with an ink rim on hover. A click answers the current row; the next row WITHOUT an
 * answer becomes current, flashes yellow-soft for 600ms (motion-safe) and scrolls into view; when every other row is
 * filled the current one stays and nothing jumps (pickForSituation). A click on a situation's card in the top bar
 * (MatchCardRow) scrolls that row into view and waves it (.exam-wave, 500 ms). A click on the current row's own advert takes it
 * back. An advert carries a small ink tag per situation number that holds it (on a line under its title, so the title
 * never re-wraps), and an ink ring when the current row does. Every row keeps one choice and an advert may still be picked for two situations (the answer shape is unchanged).
 * The current row is the open row the page shares with the item card row in the top bar (MatchCardRow).
 *
 * The page never scrolls: the situation list and the advert grid each scroll inside, the grid with the "More below" cue.
 * Each side is one white panel on the cream ground (user 2026-12-15: "ikisi de beyaz doldurulmuş hissi versin"), so
 * the page reads as two filled sheets rather than loose cards.
 */
const PANEL = cn("rounded-[20px] bg-white", CARD_SHADOW);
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
  const list = useRef<HTMLOListElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  // The row that just became current after a pick: it flashes and is scrolled into view; `n` restarts the flash.
  const [flash, setFlash] = useState<{ row: string; n: number } | null>(null);
  // The row reached from a card in the top bar: it waves (.exam-wave) for half a second once it is in view.
  const [wave, setWave] = useState<string | null>(null);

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

  useEffect(() => {
    if (!flash) return;
    // Scroll only the situation list (never the page) so the new current row is in view.
    const box = list.current;
    const row = box ? [...box.children].find((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.row === flash.row) : undefined;
    if (box && row) {
      const top = row.offsetTop;
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTo({ top: Math.max(0, top - 8), behavior: reduce ? "auto" : "smooth" });
      }
    }
    const id = window.setTimeout(() => setFlash(null), 600);
    return () => window.clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    // The card row lives outside this page: listen for a click on one of its situation cards (data-match-card).
    let frame = 0;
    let off = 0;
    let settle = 0;
    let cleanup = () => {};
    const onClick = (e: MouseEvent) => {
      const card = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-match-card]") : null;
      const rowId = card?.dataset.matchCard;
      const box = list.current;
      if (!rowId || !box) return;
      const row = [...box.children].find((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.row === rowId);
      if (!row) return;
      cleanup();
      window.clearTimeout(off);
      window.cancelAnimationFrame(frame);
      // Drop the class first so a second click on the same card replays the wave.
      setWave(null);
      const start = () => {
        setWave(rowId);
        off = window.setTimeout(() => setWave(null), 500);
      };
      frame = window.requestAnimationFrame(() => {
        const top = row.offsetTop;
        const inView = top >= box.scrollTop && top + row.offsetHeight <= box.scrollTop + box.clientHeight;
        if (inView) return start();
        const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        let began = false;
        const go = () => {
          if (began) return;
          began = true;
          box.removeEventListener("scrollend", go);
          window.clearTimeout(settle);
          start();
        };
        box.addEventListener("scrollend", go);
        settle = window.setTimeout(go, reduce ? 0 : 400);
        cleanup = () => {
          box.removeEventListener("scrollend", go);
          window.clearTimeout(settle);
        };
        box.scrollTo({ top: Math.max(0, top - 8), behavior: reduce ? "auto" : "smooth" });
      });
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(off);
      cleanup();
    };
  }, []);

  const { item, answer, onChange, disabled } = match;
  const model = readingMatch(item);
  if (item.content.kind !== "MATCHING" || !model?.grid) return null;
  const rows = item.content.left;
  const rowIds = rows.map((r) => r.id);
  const matches = answer.matches ?? {};
  const now = currentRow(rowIds, matches, ui.openRow) ?? rowIds[0];
  const at = rowIds.indexOf(now);
  const { pieces, none } = model.grid;
  const blocks = passageBlocks(stimulus.text, stimulus.title);
  const placed = placeCardImages(blocks, stimulus.images);

  /** A click on a choice: answer the current situation (or take it back), then move on to the next empty one. */
  const pick = (targetId: string) => {
    if (disabled) return;
    const after = pickForSituation(matches, rowIds, now, targetId);
    onChange({ matches: after.matches });
    const next = after.next;
    if (next !== null) {
      ui.setOpenRow(next);
      setFlash((f) => ({ row: next, n: (f?.n ?? 0) + 1 }));
    }
  };
  /** The "x" on a filled slot: empty that situation and make it current. */
  const clear = (rowId: string) => {
    if (disabled) return;
    onChange({ matches: clearSituation(matches, rowId) });
    ui.setOpenRow(rowId);
  };
  /** The situations (by number) that hold an advert. */
  const holders = (targetId: string) => rows.flatMap((r, n) => (matches[r.id] === targetId ? [n + 1] : []));

  return (
    <div
      className={cn(
        // The bottom gap keeps the white panels off the bottom bar.
        "grid min-h-0 flex-1 gap-x-6 gap-y-3 pb-3",
        stacked ? "grid-cols-1 grid-rows-[minmax(0,auto)_minmax(0,1fr)]" : "grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
      )}
      style={{ "--text-passage": passageSize(textSize) } as CSSProperties}
      data-role="ads-match"
    >
      {/* Every situation as a white row with its answer slot: the student sees at a glance what is answered. */}
      <section aria-label={t("questionsPaneLabel")} className={cn(PANEL, "flex min-h-0 flex-col p-2.5", stacked && "max-h-[46dvh]")}>
        <ol
          ref={list}
          aria-label={s("allSituations")}
          className="reading-scroll relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-[3px]"
          data-role="situation-list"
        >
          {rows.map((row, i) => {
            const current = row.id === now;
            const held = matches[row.id];
            const chosen = model.views.find((v) => v.id === held);
            const filled = !!chosen;
            const noneHeld = !!none && held === none.id;
            return (
              <li
                key={row.id}
                data-row={row.id}
                data-role="situation-row"
                aria-current={current ? "step" : undefined}
                className={cn(
                  // The row is the question's box: yellow while open, blue once answered; the current one has the ink ring.
                  "flex-none rounded-[14px] border px-3.5 py-2.5",
                  CARD_SHADOW,
                  slotTone(filled),
                  current && cn("border-ex-ink", CURRENT_RING),
                  flash?.row === row.id && "motion-safe:animate-[ads-row-flash_600ms_ease-out]",
                  wave === row.id && "exam-wave",
                )}
              >
                <div className="flex items-start gap-3">
                  {/* The number and the sentence: a click makes the row current. */}
                  <button
                    type="button"
                    onClick={() => ui.setOpenRow(row.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 rounded-[8px] text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
                    data-role="situation-pick"
                  >
                    <span className="tnum mt-px flex size-7 shrink-0 items-center justify-center rounded-full bg-ex-line font-exam-head text-[14px] font-semibold text-ex-ink">
                      <span className="sr-only">{s("situationCard", { n: i + 1 })}</span>
                      <span aria-hidden>{i + 1}</span>
                    </span>
                    <span lang="de" className="min-w-0 flex-1 leading-[1.35] text-ex-ink" style={{ fontSize: "calc(var(--text-passage) * 0.95)" }}>
                      {row.text}
                    </span>
                  </button>
                  {/* The answer slot: a white "?" pill while empty, the letter (or "-") in an ink pill once answered. */}
                  <span
                    className={cn(
                      "flex h-11 min-w-12 shrink-0 items-center justify-center gap-0.5 rounded-full border-2 font-exam-head text-[22px] font-bold leading-none",
                      filled ? "border-ex-ink bg-ex-ink ps-3 pe-1 text-white" : "border-dashed border-ex-soft bg-white px-3 text-ex-ink",
                    )}
                    data-role="situation-slot"
                    data-state={filled ? "DONE" : "EMPTY"}
                  >
                    {filled ? (
                      <>
                        <span>{slotMark(chosen, none?.id, held)}</span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => clear(row.id)}
                          aria-label={a("clearAnswer", { n: i + 1 })}
                          title={a("clearAnswer", { n: i + 1 })}
                          className="flex size-6 items-center justify-center rounded-full text-white/80 hover:bg-white/20 hover:text-white disabled:cursor-not-allowed"
                          data-role="slot-clear"
                        >
                          <X aria-hidden className="size-3.5" strokeWidth={3} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span aria-hidden>?</span>
                        <span className="sr-only">{s("cardEmpty")}</span>
                      </>
                    )}
                  </span>
                </div>
                {/* "No ad fits": a small secondary button under the current sentence, never a field. */}
                {current && none ? (
                  <button
                    type="button"
                    aria-pressed={noneHeld}
                    disabled={disabled}
                    onClick={() => pick(none.id)}
                    data-ad-choice={none.id}
                    data-role="no-ad"
                    className={cn(
                      "ms-[2.375rem] mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[14px] font-semibold leading-[1.5] disabled:cursor-not-allowed",
                      noneHeld ? "border-ex-ink bg-ex-ink text-white" : "border-[#bfb490] bg-white text-ex-soft hover:border-ex-ink hover:text-ex-ink",
                    )}
                  >
                    {noneHeld ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : null}
                    <span lang="de">{noneWording(none.label)}</span>
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {/* The adverts: named in one line over them ("Click the ad that fits situation 2"); the grid scrolls inside. */}
      <section aria-label={t("textPaneLabel")} className={cn(PANEL, "flex min-h-0 flex-col gap-2 overflow-hidden pt-3")}>
        <p aria-live="polite" className="flex-none px-4 font-exam-head text-[16px] font-semibold text-ex-ink" data-role="ads-hint">
          {a("adClickHint", { n: at + 1 })}
        </p>
        <div className="relative min-h-0 flex-1">
          <div ref={scroller} tabIndex={0} className="reading-scroll absolute inset-0 overflow-y-auto px-3 pt-[3px] pb-14 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal" data-role="text-scroll">
            <div lang="de" className="@container flex flex-col gap-3 text-passage text-ex-ink">
              <StimulusImages sequence={item.sequence} images={placed.above} />
              {pieces
                .filter((p) => p.kind === "text")
                .map((p, i) =>
                  p.kind === "text" ? (
                    <p key={`t${i}`} className="whitespace-pre-line leading-[1.5]">
                      {p.lines.join("\n")}
                    </p>
                  ) : null,
                )}
              {/* Title about 16px and body about 14px at the default text size (prototype `.adg`); each row as tall as its own longest advert. */}
              <div role="group" aria-label={ti("matchTargets")} className={ADS_GRID_COLUMNS} style={{ fontSize: "calc(var(--text-passage) * 0.82)" }} data-role="ad-grid">
                {pieces.map((p) => {
                  if (p.kind !== "ad") return null;
                  const { title, lines } = adTitle(p.card);
                  const images = placed.inBlock.get(p.at);
                  // A title that starts with the advert's own letter ("A) Computerkurs") already shows it: no second letter.
                  const marker = p.card.marker ?? "";
                  const ownLetter = !!title && !!marker && printedLetter(title)?.toLowerCase() === marker.toLowerCase();
                  const tags = p.target ? holders(p.target.id) : [];
                  // The worked example's own advert (no situation can take it) is not drawn: no example on this page.
                  if (!p.target) return null;
                  const body = (
                    <>
                      {/* The title keeps the full width: the letter disc and the title share the first line, always. */}
                      <span className="flex min-w-0 items-start gap-2.5">
                        {ownLetter ? null : <LetterDisc badge={marker} tone={p.target.disc ?? null} small />}
                        {title ? <b className="min-w-0 flex-1 break-words hyphens-auto font-exam-head text-[1.14em] font-semibold leading-[1.3]">{title}</b> : <span className="flex-1" />}
                      </span>
                      {/* Which situations hold this advert: small ink number pills on their own line under the title. */}
                      {tags.length ? (
                        <span lang={uiLocale} className="mt-1.5 flex flex-wrap gap-1" data-role="ad-tags">
                          {tags.map((n) => (
                            <span
                              key={n}
                              title={s("situationCard", { n })}
                              className="tnum flex h-6 min-w-6 items-center justify-center rounded-full bg-ex-ink px-1.5 font-exam-head text-[13px] font-bold text-white"
                              data-role="ad-tag"
                            >
                              <span className="sr-only">{s("situationCard", { n })}</span>
                              <span aria-hidden>{n}</span>
                            </span>
                          ))}
                        </span>
                      ) : null}
                      {lines.length ? <span className="mt-1 block min-w-0 whitespace-pre-line break-words hyphens-auto leading-[1.4]">{lines.join("\n")}</span> : null}
                      {images?.length ? <StimulusImages sequence={item.sequence} images={images} className="mt-2" /> : null}
                    </>
                  );
                  const on = matches[now] === p.target.id;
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
                        // White like every card (colour rule, user 2026-12-14); the one the current situation holds has a
                        // 2px ink ring, the ink number tags say which situations hold it.
                        "relative flex min-w-0 flex-col items-stretch rounded-[16px] border bg-white px-[18px] py-[13px] text-start text-ex-ink disabled:cursor-not-allowed disabled:hover:translate-y-0",
                        CARD_SHADOW,
                        on ? cn("border-ex-ink", CURRENT_RING) : cn("border-[#bfb490]", CLICK_LIFT),
                      )}
                    >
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
              "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-20 items-end justify-center bg-gradient-to-b from-transparent via-white/85 to-white pb-2.5 transition-opacity duration-200",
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
