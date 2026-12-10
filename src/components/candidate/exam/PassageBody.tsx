"use client";

import { Fragment, useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { AD_TONE_CLASSES, adTone } from "@/lib/exam/ad-tone";
import { gapRowNumber, linkPassage } from "@/lib/exam/insertion-gaps";
import { passageBlocks, placeCardImages, type PassageBlock } from "@/lib/exam/passage-blocks";
import type { CandidateImage, CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { InsertionSlot } from "./InsertionSlot";
import { LetterDisc, MatchPicker } from "./MatchPicker";
import { useMatchUi } from "./match-ui";
import { cardLabel, cardTitles, pickerChoices, rowCards, targetViews, withMatch, type PickerChoice, type TargetView } from "./match-targets";
import { StimulusImages } from "./StimulusImages";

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
 * `picker`: the choice of a matching row that names this card, drawn at its bottom (`rowCards`).
 */
function AdCard({ card, index, sequence, images, renderImage, picker }: { card: Card; index: number; sequence?: number; images?: CandidateImage[]; renderImage?: RenderImage; picker?: ReactNode }) {
  const tone = AD_TONE_CLASSES[adTone(card.marker, index)];
  const plainTitle = card.heading.startsWith("###") ? card.title : (card.title ?? card.heading);
  return (
    <section className={cn("min-w-0 rounded-[22px] border-2 p-5 text-ink break-words", tone.card)} data-role="passage-card">
      {card.marker ? (
        <div className="flex items-center gap-3">
          <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full border-2 bg-surface text-label text-ink", tone.disc)}>
            {card.marker}
          </span>
          {card.title ? <h3 className="min-w-0 flex-1 text-[17px] font-black leading-[1.3] text-ink">{card.title}</h3> : null}
        </div>
      ) : plainTitle ? (
        <h3 className="text-[17px] font-black leading-[1.3] text-ink">{plainTitle}</h3>
      ) : null}
      {card.lines.map((line, j) => (
        <p key={j} className={card.marker || plainTitle || j > 0 ? "mt-2" : undefined}>
          {line}
        </p>
      ))}
      <CardImages sequence={sequence} images={images} renderImage={renderImage} />
      {picker}
    </section>
  );
}

/**
 * The choice of a matching row at the bottom of the card it names (owner 2026-12-10 desktop review: the candidate
 * answers "Text 3" where they read text 3, not five screens further down). The row's own words label it ("Text 3", in
 * German: exam content); the list is the item's one list (MatchPicker), the answer stays keyed by the row's id.
 */
function CardPicker({
  rowId,
  label,
  chosen,
  choices,
  disabled,
  onPick,
}: {
  rowId: string;
  label: string;
  chosen: TargetView | undefined;
  choices: readonly PickerChoice[];
  disabled?: boolean;
  onPick: (targetId: string | null) => void;
}) {
  const ti = useT("examItems");
  const ui = useMatchUi();
  const uid = useId();
  const open = ui.openRow === rowId && !disabled;
  return (
    <div data-notes-skip="" data-card-picker={rowId} dir="ltr" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t-2 border-dashed border-ink/15 pt-3">
      <span id={`${uid}-label`} lang="de" className="text-label text-ink">
        {label}
      </span>
      <MatchPicker
        wide
        rowId={rowId}
        choices={choices}
        clearLabel={chosen ? ti("matchClear") : null}
        listLabel={`${label}: ${ti("matchTargets")}`}
        disabled={disabled}
        onPick={onPick}
        triggerId={`${uid}-pick`}
        triggerLabelledBy={`${uid}-label ${uid}-pick`}
        triggerAttrs={{ "data-match-trigger": rowId }}
        keepOpenFor="[data-insert-list]"
        triggerClassName={cn(
          "flex h-11 min-w-0 max-w-[34rem] flex-1 basis-[16rem] items-center gap-3 rounded-[10px] border bg-surface px-3 text-start text-[15px] transition-colors hover:border-accent disabled:cursor-not-allowed",
          open ? "border-accent bg-accent-soft text-ink" : chosen ? "border-ink-2 text-ink" : "border-line-strong text-ink-2",
        )}
        triggerChildren={
          <>
            {chosen ? (
              <>
                <LetterDisc badge={chosen.badge} tone={chosen.disc} />
                <span lang="de" className="min-w-0 flex-1 truncate font-semibold">
                  {chosen.label}
                </span>
              </>
            ) : (
              <span className="min-w-0 flex-1">{ti("matchPlaceholder")}</span>
            )}
            <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3" strokeWidth={2.5} />
          </>
        }
      />
    </div>
  );
}

/**
 * The worked example ("Beispiel"): a muted card on the page ground with a dashed edge and the word "Beispiel" (German,
 * it is exam content), so it never reads as a question to answer. Its solution is a line inside it.
 */
function ExampleCard({ block, sequence, images, renderImage }: { block: Example; sequence?: number; images?: CandidateImage[]; renderImage?: RenderImage }) {
  return (
    <section className="rounded-[22px] border-2 border-dashed border-line-strong bg-canvas p-5 text-ink-2 break-words" data-role="passage-example">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded-full bg-line px-2.5 py-0.5 text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink-2">Beispiel</span>
        {block.title ? <h3 className="min-w-0 text-[17px] font-bold leading-[1.3] text-ink-2">{block.title}</h3> : null}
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
 * the bottom of its own card; the item's column then holds the targets as a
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
}: {
  text: string;
  title: string;
  match?: PassageMatch;
  images?: CandidateImage[];
  sequence?: number;
  renderImage?: RenderImage;
}) {
  const ti = useT("examItems");
  const blocks = passageBlocks(text, title);
  const inBlock = placeCardImages(blocks, images).inBlock;
  const cards = blocks.filter((b): b is Card => b.kind === "card");
  const twoColumns = cards.length > 0 && cards.every((c) => wordCount(c) <= SHORT_CARD_WORDS) && inBlock.size === 0;

  const content = match?.item.content.kind === "MATCHING" ? match.item.content : null;
  const link = content ? linkPassage(blocks, content.left) : null;
  /** The rows that are cards of this text, by their card's block index (only when the text has no gaps of the item). */
  const cardRows = content && !link ? rowCards(blocks, content.left) : null;
  const rowAt = new Map([...(cardRows ?? [])].map(([rowId, at]) => [at, rowId]));
  const views = content && (link || cardRows) ? targetViews(content.right, cardTitles(text, title)) : [];
  const matches = match?.answer.matches ?? {};
  const rowOrder = content?.left.map((l) => l.id) ?? [];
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
  /** The choice of the row whose card is block `at`, or nothing. Shared targets as in the row list (MatchingView). */
  const cardPicker = (at: number) => {
    const rowId = rowAt.get(at);
    const row = rowId !== undefined ? content?.left.find((l) => l.id === rowId) : undefined;
    if (!match || !content || !cardRows || !row) return undefined;
    const exclusive = content.left.every((l) => gapRowNumber(l.text) !== null);
    const nameOf = (id: string) => {
      const i = cardRows.get(id);
      return cardLabel(i !== undefined ? blocks[i] : undefined, content.left.find((l) => l.id === id)?.text ?? "");
    };
    return (
      <CardPicker
        rowId={row.id}
        label={row.text.trim()}
        chosen={views.find((v) => v.id === matches[row.id])}
        choices={pickerChoices(views, matches, row.id, rowOrder, (usedBy) => ti("matchUsedAt", { n: usedBy.map(nameOf).join(", ") }))}
        disabled={match.disabled}
        onPick={(targetId) => match.onChange({ matches: withMatch(matches, row.id, targetId, exclusive) })}
      />
    );
  };

  const out: React.ReactNode[] = [];
  let run: Array<{ card: Card; index: number; at: number }> = [];
  const flush = (key: number) => {
    if (run.length === 0) return;
    out.push(
      <div key={`cards-${key}`} className={cn("grid gap-4", twoColumns && "@min-[38rem]:grid-cols-2")}>
        {run.map((r) => (
          <AdCard key={r.index} card={r.card} index={r.index} sequence={sequence} images={inBlock.get(r.at)} renderImage={renderImage} picker={cardPicker(r.at)} />
        ))}
      </div>,
    );
    run = [];
  };
  blocks.forEach((b, i) => {
    if (b.kind === "card") {
      run.push({ card: b, index: cards.indexOf(b), at: i });
      return;
    }
    flush(i);
    if (b.kind === "example") {
      out.push(<ExampleCard key={i} block={b} sequence={sequence} images={inBlock.get(i)} renderImage={renderImage} />);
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
    <div lang="de" className="@container mt-3 flex flex-col gap-4 text-passage text-ink">
      {out}
    </div>
  );
}
