"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLocale } from "next-intl";
import { AD_TONE_CLASSES, adTone } from "@/lib/exam/ad-tone";
import { linkPassage } from "@/lib/exam/insertion-gaps";
import { passageBlocks, placeCardImages, type PassageBlock } from "@/lib/exam/passage-blocks";
import type { CandidateImage, CandidateItem } from "@/lib/exam/safe";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import type { ItemAnswer, TfngValue } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { CARD_SHADOW, OPTION_IDLE, OPTION_ON, slotTone } from "./exam-look";
import { InsertionSlot } from "./InsertionSlot";
import { radioKeys } from "./item-parts";
import { focusStart, LetterDisc, listKeys, Options, RADIX_PANEL } from "./MatchPicker";
import { currentRow, pickForCard, useMatchUi } from "./match-ui";
import { useScreenLang } from "./exam-language";
import { cardScrollTop, cardTitles, pickerChoices, cardLabel, rowCards, targetViews, withMatch, type PickerChoice, type TargetView } from "./match-targets";
import { LETTER_CARD_COLUMNS } from "./reading-width";
import { exampleSolution, statementCards } from "./statement-cards";
import { StimulusImages } from "./StimulusImages";
import { waveWhenSettled } from "./exam-wave";

type Card = Extract<PassageBlock, { kind: "card" }>;
type Example = Extract<PassageBlock, { kind: "example" }>;

const SHORT_CARD_WORDS = 60;
const wordCount = (card: Card) => card.lines.join(" ").split(/\s+/).filter(Boolean).length;

/** How a caller outside the exam (the panel) draws a picture: its own signed URL instead of the candidate's image route. */
export type RenderImage = (image: CandidateImage) => ReactNode;

/** The pictures drawn inside a card, after its lines; left out of the text the note marks count in. */
function CardImages({ sequence, images, renderImage }: { sequence: number | undefined; images: CandidateImage[] | undefined; renderImage?: RenderImage }) {
  if (!images?.length) return null;
  if (renderImage) {
    return (
      <div data-notes-skip="" data-role="stimulus-images" className="mt-3 flex flex-col gap-3">
        {images.map((im) => (
          <Fragment key={im.slot}>{renderImage(im)}</Fragment>
        ))}
      </div>
    );
  }
  if (sequence === undefined) return null;
  return (
    <div data-notes-skip="">
      <StimulusImages sequence={sequence} images={images} className="mt-3" />
    </div>
  );
}

/**
 * One advert or notice part: a tinted card. The letter sits in a white disc on
 * the same header line as the title, and the title takes the rest of the
 * card's width, so it reads in one or two lines. A `### <title>` card has no
 * letter: its title alone heads it (the `###` is never shown).
 * `picker`: the choice of a matching row that names this card, drawn at its head (`rowCards`).
 */
function AdCard({
  card,
  index,
  sequence,
  images,
  renderImage,
  picker,
  examLook = false,
  chosenFor = null,
  verdict,
  answered,
}: {
  card: Card;
  index: number;
  sequence?: number;
  images?: CandidateImage[];
  renderImage?: RenderImage;
  picker?: ReactNode;
  /** The exam's 2026-12-14 look: a white card on the cream ground (the panel keeps the tinted cards). */
  examLook?: boolean;
  /** "Chosen for no. 2": the rows that hold this advert, in the interface language (exam look only). */
  chosenFor?: { text: string; lang?: string } | null;
  /** The true/false statement answered in this card's head (statement-cards.ts): the title shares the head with it. */
  verdict?: VerdictView;
  /** The card is a matching row's own box (its heading is picked in its head): yellow while open, blue once it has a heading. */
  answered?: boolean;
}) {
  const tone = AD_TONE_CLASSES[adTone(card.marker, index)];
  const plainTitle = card.heading.startsWith("###") ? card.title : (card.title ?? card.heading);
  const titleClass = examLook ? "font-exam-head text-[1.06em] font-semibold leading-[1.3] text-ex-ink" : "text-[17px] font-black leading-[1.3] text-ink";
  if (verdict) {
    return (
      <section
        // The card is the statement's own box: yellow until its verdict is given, blue once it is (user 2026-12-15).
        className={cn("min-w-0 overflow-hidden break-words rounded-[18px] border p-5 text-ex-ink", slotTone(!!verdict.picked), CARD_SHADOW)}
        data-role="passage-card"
        data-statement-card={verdict.id}
      >
        <VerdictHead title={plainTitle ?? card.heading} verdict={verdict} />
        {card.lines.map((line, j) => (
          <p key={j} className={j > 0 ? "mt-2" : undefined}>
            {line}
          </p>
        ))}
        <CardImages sequence={sequence} images={images} renderImage={renderImage} />
      </section>
    );
  }
  return (
    <section
      className={cn(
        "min-w-0 break-words",
        examLook
          ? // One text card look (UX review 2026-12-14): white, a 1px warm rim and the soft card shadow, on the cream ground.
            cn(
              "overflow-hidden rounded-[18px] border p-5 text-ex-ink",
              CARD_SHADOW,
              // A text that is a matching row's own box (headings to texts) is yellow until it has a heading, blue after.
              answered === undefined ? "border-ex-line bg-white" : slotTone(answered),
              chosenFor && "border-dashed border-[#8c815f]",
            )
          : cn("rounded-[22px] border-2 p-5 text-ink", tone.card),
      )}
      data-role="passage-card"
    >
      {/* The row's slot heads its card (lead review 2026-12-14): the pick is seen without scrolling to the card's end. */}
      {picker}
      {picker && !card.title ? null : card.marker ? (
        <div className="flex items-center gap-3">
          <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full border-2 bg-surface text-label text-ink", tone.disc)}>
            {card.marker}
          </span>
          {card.title ? <h3 className={cn("min-w-0 flex-1", titleClass)}>{card.title}</h3> : null}
        </div>
      ) : plainTitle ? (
        <h3 className={titleClass}>{plainTitle}</h3>
      ) : null}
      {card.lines.map((line, j) => (
        <p key={j} className={(card.marker && !picker) || plainTitle || j > 0 ? "mt-2" : undefined}>
          {line}
        </p>
      ))}
      <CardImages sequence={sequence} images={images} renderImage={renderImage} />
      {chosenFor ? (
        <p lang={chosenFor.lang} data-notes-skip="" data-role="ad-chosen" className="mt-3 flex items-center gap-1.5 text-[15px] font-semibold text-ex-soft">
          <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />
          {chosenFor.text}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The choice of a matching row at the head of the card it names (owner 2026-12-10 desktop review: the candidate
 * answers "Text 3" where they read text 3, not five screens further down). The head reads "Text 1" and, right after
 * it, a select-looking field (white, ink rim on focus, chevron) that shows "Choose a heading" or the chosen heading;
 * the head is yellow while empty and blue once it holds a heading. The field opens the heading list as a dropdown
 * under it (same options and rules as the list beside the text: a heading another text holds is dashed and named, a
 * pick sets this text and makes the next empty text current). Both read the same answer. The row's own words label it
 * ("Text 3", German: exam content); the answer stays keyed by the row's id.
 */
function CardSlot({
  rowId,
  label,
  chosen,
  current,
  disabled,
  choices,
  onPick,
}: {
  rowId: string;
  label: string;
  chosen: TargetView | undefined;
  current: boolean;
  disabled?: boolean;
  choices: readonly PickerChoice[];
  onPick: (targetId: string | null) => void;
}) {
  const ti = useT("examItems");
  const ui = useMatchUi();
  const screenLang = useScreenLang().lang;
  const uid = useId();
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement | null>(null);
  const change = (next: boolean) => {
    setOpen(next);
    // The list beside the text follows the text whose field is open.
    if (next) ui.setOpenRow(rowId);
  };
  return (
    <div
      data-notes-skip=""
      data-card-picker={rowId}
      dir="ltr"
      className={cn(
        // The card around it is the text's box (yellow while it has no heading, blue after); the field is the picked
        // option, ink with white text once it holds a heading (user 2026-12-15), an ink ring on the text being matched.
        "-mx-5 -mt-5 mb-3 flex min-h-[56px] items-center gap-3 rounded-t-[17px] border-b border-ex-line px-5 py-2 text-[16px] font-semibold text-ex-ink",
      )}
    >
      <span id={`${uid}-label`} lang="de" className="shrink-0">
        {label}
      </span>
      <Popover open={open && !disabled} onOpenChange={change}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={`${uid}-pick`}
            aria-labelledby={`${uid}-label ${uid}-pick`}
            aria-haspopup="listbox"
            aria-expanded={open && !disabled}
            disabled={disabled}
            data-match-trigger={rowId}
            onKeyDown={(e) => {
              if (disabled || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
              e.preventDefault();
              change(true);
            }}
            className={cn(
              "flex min-h-[40px] min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-3 py-1.5 text-start text-[16px] font-normal hover:border-ex-ink focus-visible:border-ex-ink disabled:cursor-not-allowed",
              chosen ? OPTION_ON : "border-[#bfb490] bg-white text-ex-ink",
              current && "border-ex-ink shadow-[0_0_0_1px_var(--color-ex-ink)]",
            )}
          >
            {chosen ? (
              <>
                {chosen.ownLetter ? null : <LetterDisc badge={chosen.badge} tone={chosen.disc} small />}
                <span lang="de" className="min-w-0 flex-1 truncate font-semibold">
                  {chosen.label}
                </span>
              </>
            ) : (
              <span className="min-w-0 flex-1 truncate text-ex-soft">{ti("cardPickPlaceholder")}</span>
            )}
            <ChevronDown aria-hidden className={cn("size-4 shrink-0", chosen ? "text-white/75" : "text-ex-soft")} strokeWidth={2.5} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          ref={list}
          role="listbox"
          aria-label={`${label}: ${ti("matchTargets")}`}
          // A portal: the screen's language (German on a question screen) for the clear option; <html> has the student's.
          lang={screenLang}
          dir="ltr"
          translate="no"
          align="start"
          sideOffset={6}
          collisionPadding={{ top: 72, bottom: 84, left: 12, right: 12 }}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            focusStart(list.current);
          }}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              setOpen(false);
              return;
            }
            listKeys(e);
          }}
          className={cn(RADIX_PANEL, "w-(--radix-popover-trigger-width) min-w-[18rem]")}
        >
          <Options
            rowId={rowId}
            choices={choices}
            clearLabel={chosen ? ti("matchClear") : null}
            onPick={(targetId) => {
              setOpen(false);
              onPick(targetId);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** A true/false statement answered in the head of the card it names, or the worked example's solution shown there. */
type VerdictView = {
  /** The statement's id; "example" for the worked example. */
  id: string;
  choices: Array<[TfngValue, string]>;
  picked: TfngValue | undefined;
  /** Absent for the worked example: its solution is shown on the same buttons, which cannot be pressed. */
  onPick?: (value: TfngValue) => void;
  disabled?: boolean;
};

/**
 * The head of a card whose statement is answered there (user 2026-12-14, "answer where you read"): the card's title on
 * the start side, "Your answer" and the true/false words on the end side (under the title when the card is narrow).
 * The head stays white like the card; only the buttons carry the state: yellow while the statement is open, the picked
 * word ink-filled with a check (never right or wrong). The worked example shows its solution the same way, its buttons
 * disabled, after the word "Beispiel".
 */
function VerdictHead({ title, verdict, example = false }: { title: string; verdict: VerdictView; example?: boolean }) {
  const ti = useT("examItems");
  const uiLocale = useLocale();
  const uid = useId();
  const shownOnly = !verdict.onPick;
  return (
    <div
      className={cn(
        "-mx-5 -mt-5 mb-3 flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-2.5",
        example ? "border-dashed border-[#8c815f]" : "rounded-t-[17px] border-ex-line",
      )}
      data-role="verdict-head"
    >
      <div className="flex min-w-[10rem] flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        {example ? (
          <span className="rounded-full bg-ex-line px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-ex-ink">
            Beispiel
          </span>
        ) : null}
        <h3 id={`${uid}-title`} className="min-w-0 font-exam-head text-[1.06em] font-semibold leading-[1.3] text-ex-ink">
          {title}
        </h3>
      </div>
      <div data-notes-skip="" className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span id={`${uid}-cue`} lang={uiLocale} className="text-[14px] text-ex-soft">
          {ti("cardAnswerCue")}
        </span>
        <div role="radiogroup" aria-labelledby={`${uid}-title ${uid}-cue`} className="flex flex-wrap gap-1.5" data-verdict={verdict.id}>
          {verdict.choices.map(([v, label], i) => {
            const on = verdict.picked === v;
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={on}
                lang="de"
                tabIndex={shownOnly ? -1 : on || (!verdict.picked && i === 0) ? 0 : -1}
                disabled={shownOnly || verdict.disabled}
                onKeyDown={radioKeys}
                onClick={() => verdict.onPick?.(v)}
                data-demo-option={shownOnly ? undefined : `${verdict.id}:${v}`}
                className={cn(
                  "flex min-h-[38px] min-w-[3.25rem] items-center justify-center gap-1.5 rounded-[10px] border px-3 py-1 text-center font-exam-head text-[15px] font-semibold leading-tight",
                  shownOnly
                    ? on
                      ? OPTION_ON
                      : "border-[#bfb490] bg-white text-ex-soft"
                    : cn("disabled:cursor-not-allowed", on ? OPTION_ON : OPTION_IDLE),
                )}
              >
                {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * The worked example ("Beispiel"): a muted card on the page ground with a dashed edge and the word "Beispiel" (German,
 * it is exam content), so it never reads as a question to answer. Its solution is a line inside it.
 */
function ExampleCard({
  block,
  sequence,
  images,
  renderImage,
  examLook = false,
  solution,
}: {
  block: Example;
  sequence?: number;
  images?: CandidateImage[];
  renderImage?: RenderImage;
  examLook?: boolean;
  /**
   * When the statements are answered in their cards: the example's solution on the same buttons (disabled), in the
   * head like theirs; its "Lösung: ..." line (`line`) is then not said again under the text.
   */
  solution?: { view: VerdictView; line: number };
}) {
  if (solution) {
    return (
      <section className="min-w-0 break-words rounded-[18px] border border-dashed border-[#8c815f] p-5 text-ex-soft" data-role="passage-example" data-statement-card="example">
        <VerdictHead title={block.title ?? ""} verdict={solution.view} example />
        {block.lines.map((line, j) =>
          j === solution.line ? null : (
            <p key={j} className={j > 0 ? "mt-2" : undefined}>
              {line}
            </p>
          ),
        )}
        <CardImages sequence={sequence} images={images} renderImage={renderImage} />
      </section>
    );
  }
  return (
    <section
      className={cn(
        "break-words border-dashed p-5",
        // The exam look: no fill on the cream ground, the prototype's dashed warm edge (as a used option).
        examLook ? "rounded-[16px] border border-[#8c815f] text-ex-soft" : "rounded-[22px] border-2 border-line-strong bg-canvas text-ink-2",
      )}
      data-role="passage-example"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[13px] uppercase tracking-[0.06em]",
            examLook ? "bg-ex-line font-semibold text-ex-ink" : "bg-line font-extrabold text-ink-2",
          )}
        >
          Beispiel
        </span>
        {block.title ? <h3 className={cn("min-w-0 text-[17px] leading-[1.3]", examLook ? "font-exam-head font-semibold text-ex-ink" : "font-bold text-ink-2")}>{block.title}</h3> : null}
      </div>
      {block.lines.map((line, j) => (
        <p key={j} className="mt-2">
          {line}
        </p>
      ))}
      <CardImages sequence={sequence} images={images} renderImage={renderImage} />
    </section>
  );
}

/** The pictures of a text that stay above it: every one not placed in a card by its `card` (`placeCardImages`). */
export function imagesAboveText(text: string, title: string, images: CandidateImage[] | undefined): CandidateImage[] | undefined {
  if (!images?.length) return images;
  return placeCardImages(passageBlocks(text, title), images).above;
}

/** The matching item whose rows are the passage's gaps (text insertion): its gaps are drawn in the text as buttons. */
export type PassageMatch = {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
};

/**
 * The text of a reading passage: prose as paragraphs, numbered parts (Kurs 1,
 * Anzeige A) as tinted cards. With `match`, and when every gap of the item is
 * found in the text, each gap marker ("(1) ________") becomes a button that
 * opens the list of sentences. When instead the item's rows are the cards of
 * the text ("Text 1" ... "Text 5", `rowCards`), each row's choice is drawn at
 * the head of its own card; the item's column then holds the targets as a
 * reference list (MatchingView).
 *
 * The cards sit in one column unless the text has room for two short ones: the
 * container query looks at the passage's own width (about 650px in the text
 * column of a computer screen, so two adverts of up to 60 words sit side by side).
 *
 * `images` with `sequence`: the text's pictures; those whose `card` names a
 * card's heading line are drawn inside that card, after its lines. The others
 * are the caller's to draw above the text (`imagesAboveText`). `renderImage` draws a card's picture instead of the
 * candidate's image component (the panel, which has signed URLs and no exam sequence).
 */
export function PassageBody({
  text,
  title,
  match,
  images,
  sequence,
  renderImage,
  examLook = false,
  unheaded = false,
  verdict,
}: {
  text: string;
  title: string;
  match?: PassageMatch;
  images?: CandidateImage[];
  sequence?: number;
  renderImage?: RenderImage;
  /** The exam's 2026-12-14 look (white advert cards, slots at their foot); the panel's preview leaves it out. */
  examLook?: boolean;
  /** Nothing heads the text (no title shown): it starts at the top, with no gap under a heading. */
  unheaded?: boolean;
  /**
   * The true/false item asked about this text. When each of its statements names one card of the text
   * (statementCards), each statement is answered in the head of its card and the worked example shows its solution the
   * same way; otherwise this changes nothing and the statements stay with the questions.
   */
  verdict?: PassageMatch;
}) {
  const ti = useT("examItems");
  const ui = useMatchUi();
  // The interface language of the words drawn inside the German text ("Chosen for no. 2").
  const uiLocale = useLocale();
  const blocks = passageBlocks(text, title);
  const inBlock = placeCardImages(blocks, images).inBlock;
  const cards = blocks.filter((b): b is Card => b.kind === "card");
  const twoColumns = cards.length > 0 && cards.every((c) => wordCount(c) <= SHORT_CARD_WORDS) && inBlock.size === 0;

  const tf = verdict?.item.content.kind === "TFNG" ? verdict.item.content : null;
  const statementAt = tf ? statementCards(blocks, tf.statements) : null;
  const tfChoices = tf ? tfngChoices({ twoWay: tf.twoWay, wording: tf.wording }) : [];
  /** The statement answered in the card that is block `at`, as its head's view. */
  const verdictAt = (at: number): VerdictView | undefined => {
    if (!verdict || !statementAt) return undefined;
    const id = [...statementAt].find(([, i]) => i === at)?.[0];
    if (id === undefined) return undefined;
    const answers = verdict.answer.tfng ?? {};
    return {
      id,
      choices: tfChoices,
      picked: answers[id],
      disabled: verdict.disabled,
      onPick: (v) => verdict.onChange({ tfng: { ...(verdict.answer.tfng ?? {}), [id]: v } }),
    };
  };
  const solutionOf = (b: Example): { view: VerdictView; line: number } | undefined => {
    if (!tf || !statementAt) return undefined;
    const found = exampleSolution(b.lines, tf.wording);
    return found ? { view: { id: "example", choices: tfChoices, picked: found.value }, line: found.line } : undefined;
  };

  const content = match?.item.content.kind === "MATCHING" ? match.item.content : null;
  const link = content ? linkPassage(blocks, content.left) : null;
  /** The rows that are cards of this text, by their card's block index (only when the text has no gaps of the item). */
  const cardRows = content && !link ? rowCards(blocks, content.left) : null;
  const rowAt = new Map([...(cardRows ?? [])].map(([rowId, at]) => [at, rowId]));
  const views = content ? targetViews(content.right, cardTitles(text, title)) : [];
  const matches = match?.answer.matches ?? {};
  const rowOrder = content?.left.map((l) => l.id) ?? [];
  /** The card row the list beside the text answers now (headings to texts). */
  const cardRowNow = cardRows ? currentRow([...cardRows.keys()], matches, ui.openRow) : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const lastRow = useRef<string | null | undefined>(undefined);
  // A new current text (picked in the item card row, or the next empty one after a pick) comes into view in the text
  // pane, its slot at the top. Only the pane scrolls (never scrollIntoView: that would move the page as well).
  /** Glides the text pane to a row's card when it is not in view; returns the card and whether a glide started. */
  const bringCard = (rowId: string): { card: HTMLElement; scroller: HTMLElement; moves: boolean } | null => {
    const slot = rootRef.current?.querySelector<HTMLElement>(`[data-card-picker="${CSS.escape(rowId)}"]`);
    const scroller = slot?.closest<HTMLElement>('[data-role="text-scroll"]');
    if (!slot || !scroller) return null;
    const card = slot.closest<HTMLElement>('[data-role="passage-card"]') ?? slot;
    const toolbar = scroller.querySelector<HTMLElement>('[data-role="pane-toolbar"]')?.offsetHeight ?? 0;
    const top = cardScrollTop({
      cardTop: card.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
      scrollTop: scroller.scrollTop,
      viewHeight: scroller.clientHeight,
      topClear: toolbar + 12,
    });
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (top === null || Math.abs(top - scroller.scrollTop) <= 2) return { card, scroller, moves: false };
    scroller.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    return { card, scroller, moves: smooth };
  };
  useEffect(() => {
    const was = lastRow.current;
    lastRow.current = cardRowNow;
    if (was === undefined || was === cardRowNow || !cardRowNow) return;
    bringCard(cardRowNow);
  }, [cardRowNow]);
  // A click on a text's card in the top row (MatchCardRow renders `data-match-card`): the text card glides into view
  // and waves for half a second (user 2026-12-15), also when it is the current one already.
  const cardIds = cardRows ? [...cardRows.keys()].join(" ") : "";
  useEffect(() => {
    if (!cardIds) return;
    const ids = new Set(cardIds.split(" "));
    let cancel: () => void = () => undefined;
    let frame = 0;
    const onClick = (e: MouseEvent) => {
      const rowId = (e.target as Element | null)?.closest?.("[data-match-card]")?.getAttribute("data-match-card");
      if (!rowId || !ids.has(rowId)) return;
      window.cancelAnimationFrame(frame);
      // After the click's own render, so the current-row glide above has started.
      frame = window.requestAnimationFrame(() => {
        const got = bringCard(rowId);
        if (!got) return;
        cancel();
        cancel = waveWhenSettled(got.card, got.scroller, got.moves);
      });
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      window.cancelAnimationFrame(frame);
      cancel();
    };
  }, [cardIds]);
  /**
   * Other matching whose targets are the adverts of this text (persons to adverts): each advert card says which rows
   * chose it, the way the prototype's ad grid does ("Chosen for no. 2"). The rows are numbered as in the row list.
   */
  const chosenFor = (card: Card): { text: string; lang?: string } | null => {
    if (!examLook || !content || link || cardRows || !card.marker) return null;
    const view = views.find((v) => v.badge === card.marker);
    if (!view) return null;
    const numbers = content.left.flatMap((l, n) => (matches[l.id] === view.id ? [n + 1] : []));
    return numbers.length ? { text: ti("adChosenFor", { n: numbers.join(", ") }), lang: uiLocale } : null;
  };
  const slot = (rowId: string, number: number) => {
    if (!match || !link) return null;
    const choices = pickerChoices(views, matches, rowId, rowOrder, (usedBy) => ti("insertUsedIn", { n: usedBy.map((id) => link.numbers.get(id)).join(", ") }));
    return (
      <InsertionSlot
        key={rowId}
        rowId={rowId}
        number={number}
        chosen={views.find((v) => v.id === matches[rowId])}
        choices={choices}
        disabled={match.disabled}
        // Every sentence is used once: one picked for this gap leaves the gap that held it.
        onPick={(targetId) => match.onChange({ matches: withMatch(matches, rowId, targetId, true) })}
      />
    );
  };
  /** The slot of the row whose card is block `at`, or nothing. The choice itself is made in the list beside the text (MatchingView). */
  const cardPicker = (at: number) => {
    const rowId = rowAt.get(at);
    const row = rowId !== undefined ? content?.left.find((l) => l.id === rowId) : undefined;
    if (!match || !content || !cardRows || !row) return undefined;
    const cardIds = rowOrder.filter((id) => cardRows.has(id));
    const hint = (usedBy: string[]) => ti("matchUsedAt", { n: usedBy.map((id) => cardLabel(blocks[cardRows?.get(id) ?? -1], content.left.find((l) => l.id === id)?.text ?? "")).join(", ") });
    return (
      <CardSlot
        rowId={row.id}
        label={row.text.trim()}
        chosen={views.find((v) => v.id === matches[row.id])}
        current={row.id === cardRowNow}
        disabled={match.disabled}
        choices={pickerChoices(views, matches, row.id, rowOrder, hint)}
        onPick={(targetId) => {
          const done = pickForCard(matches, cardIds, row.id, targetId);
          match.onChange({ matches: done.matches });
          if (done.next !== null) ui.setOpenRow(done.next);
        }}
      />
    );
  };

  /** Whether the matching row whose card is block `at` has a heading; undefined for a card that is no row's box. */
  const answeredAt = (at: number): boolean | undefined => {
    const rowId = rowAt.get(at);
    return rowId !== undefined && match && content && cardRows ? !!matches[rowId] : undefined;
  };

  const out: React.ReactNode[] = [];
  let run: Array<{ card: Card; index: number; at: number } | { example: Example; solution: { view: VerdictView; line: number }; at: number }> = [];
  const flush = (key: number) => {
    if (run.length === 0) return;
    out.push(
      // Wide exam screens (user 2026-12-14, "use the room"): long text cards also stand two by two once the pane is
      // wide enough for two readable columns; short ads already do from 38rem. Letters answered in their heads have
      // the page's width (the question pane is slim then): two by two, three by three on a wide screen.
      // A card is as tall as its own text (UX review 2026-12-14): a short card beside a long one leaves no empty white.
      <div
        key={`cards-${key}`}
        className={cn(
          "grid gap-4",
          examLook && "items-start",
          statementAt ? LETTER_CARD_COLUMNS : twoColumns ? "@min-[38rem]:grid-cols-2" : examLook && "@min-[46rem]:grid-cols-2",
        )}
      >
        {run.map((r) =>
          "example" in r ? (
            <ExampleCard key={`example-${r.at}`} block={r.example} sequence={sequence} images={inBlock.get(r.at)} renderImage={renderImage} examLook solution={r.solution} />
          ) : (
            <AdCard
              key={r.index}
              card={r.card}
              index={r.index}
              sequence={sequence}
              images={inBlock.get(r.at)}
              renderImage={renderImage}
              picker={cardPicker(r.at)}
              answered={answeredAt(r.at)}
              examLook={examLook}
              chosenFor={chosenFor(r.card)}
              verdict={verdictAt(r.at)}
            />
          ),
        )}
      </div>,
    );
    run = [];
  };
  blocks.forEach((b, i) => {
    if (b.kind === "card") {
      run.push({ card: b, index: cards.indexOf(b), at: i });
      return;
    }
    // The worked example of letters answered in their heads stands in their grid, its solution shown the same way.
    const solution = b.kind === "example" ? solutionOf(b) : undefined;
    if (b.kind === "example" && solution) {
      run.push({ example: b, solution, at: i });
      return;
    }
    flush(i);
    if (b.kind === "example") {
      out.push(<ExampleCard key={i} block={b} sequence={sequence} images={inBlock.get(i)} renderImage={renderImage} examLook={examLook} />);
      return;
    }
    const pieces = link?.pieces[i];
    out.push(
      <p key={i} className="whitespace-pre-line">
        {pieces
          ? pieces.map((piece, k) => (piece.kind === "text" ? <Fragment key={k}>{piece.text}</Fragment> : <Fragment key={k}>{slot(piece.rowId, piece.number)}</Fragment>))
          : b.lines.join("\n")}
      </p>,
    );
  });
  flush(blocks.length);
  return (
    <div ref={rootRef} lang="de" className={cn("@container flex flex-col gap-4 text-passage text-ink", !unheaded && "mt-3")}>
      {out}
    </div>
  );
}
