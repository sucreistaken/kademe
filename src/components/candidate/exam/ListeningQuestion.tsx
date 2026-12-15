"use client";

import { createContext, useContext, useId, type ReactNode, type Ref } from "react";
import { AudioLines, Bookmark, Check } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateImage, CandidateItem } from "@/lib/exam/safe";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import type { ItemAnswer } from "@/lib/exam/types";
import { OPTION_ON, slotTone } from "./exam-look";
import { ExamImage, pictureCaption } from "./ExamImage";
import { radioKeys } from "./item-parts";
import { targetViews, withMatch } from "./match-targets";
import { listenRowKind, pictureWell, sideBySide, speakerPromptShown, statementLabel, tfPromptShown } from "./listening-rows";
import { ListeningPictureMatch } from "./ListeningPictureMatch";
import { ListeningSpeakers } from "./ListeningSpeakers";

/*
 * One question of a Teil listening page as plain rows (prototype 2026-12-14 `.box.lq`; user 2026-12-14: "very simple,
 * like the prototype"). Every statement or question is one box: the box itself carries the state (yellow while open,
 * blue once answered: answered or not, never right or wrong), the statement in semibold on the start side, a small
 * "Empty" word (a check once answered), and the options as plain white buttons. The picked one is filled with ink and
 * carries a check (OPTION_ON).
 *
 *  - True/false: one row per statement, Richtig | Falsch side by side in a narrow end column.
 *  - One-answer choice: the question on top, its options one under the other below it.
 *  - One-answer choice of pictures (A1 and A2 Hören): the pictures side by side as white cards, every picture in a well
 *    of one shape (`pictureWell`, shown whole and centred) and its letter and words under it, so the labels of the
 *    question stand on one line (owner 2026-12-15: "seçenekler resimler arasında farklı bloklarda olabiliyor"). The
 *    picked card has a 2px ink edge and its letter as an ink disc; the picture stays as it is.
 *  - "Who says what" matching: one row per statement with every person (target) as a button, by its own words (and its
 *    letter when the bank prints one). Up to four short names sit in the end column like a choice; more or longer ones
 *    wrap under the statement. No dropdown.
 *  - People to statements (more targets than rows, most of them whole statements: B2 Hören 1, C1 Hören 1): the people
 *    as slots and the statements once as one list (ListeningSpeakers), in one box.
 *  - Picture matching (pictures to people): the pictures and the people side by side, the letters as small buttons in
 *    each person's row (ListeningPictureMatch).
 *  - Any other kind (several answers, short text, notes with gaps) keeps its own view (`fallback`) in a box under a
 *    small head; its writing fields are white in it.
 *
 * Now playing (owner 2026-12-15: "burası sanki ses geliyormuş gibi daha farklı renk olabilir kırmızı gibi"): while the
 * recording of a question's text sounds (ListeningNowContext, never in the reading time, a pause or after the end) its
 * boxes wear a 2px red edge over their yellow or blue fill, and the first box of that text a small red "Läuft" chip with
 * a sound mark at its top end. Red only ever says "this is being heard", never right or wrong.
 */

/**
 * The questions whose recording sounds now (ListeningFocusPage), and the one whose first box carries the "Läuft" chip
 * (the first question of the text heard). Empty outside a listening page.
 */
export type ListeningNow = { playing: ReadonlySet<number>; chipAt: number | null };
export const ListeningNowContext = createContext<ListeningNow>({ playing: new Set<number>(), chipAt: null });

/** The red edge of a box being heard: 2px of the brand red (the recording dot's), the box's own fill kept inside. */
export const PLAYING_FRAME = "border-red shadow-[0_0_0_1px_var(--color-red)]";

/** A row: stem | state word | options. The options sit in an end column on wide screens, under the stem otherwise. */
const ROW = "relative grid items-center gap-x-3.5 gap-y-2 rounded-[14px] border px-4 py-[9px] leading-[1.35] [@media(max-height:760px)]:py-[7px]";
const ROW_TF = "grid-cols-[minmax(0,1fr)_auto] py-3 lg:grid-cols-[minmax(0,1fr)_auto_230px] min-[1241px]:grid-cols-[minmax(0,1fr)_auto_290px]";
const ROW_SIDE = "grid-cols-[minmax(0,1fr)_auto] min-[1241px]:grid-cols-[minmax(0,1fr)_auto_450px]";
const ROW_UNDER = "grid-cols-[minmax(0,1fr)_auto]";
const OPTS_TF = "col-span-full lg:col-span-1";
const OPTS_SIDE = "col-span-full min-[1241px]:col-span-1";

/** A plain option button (`.op`): white with a warm border, ink with a check once picked (OPTION_ON). */
const OPTION = "flex min-h-[38px] min-w-0 items-center gap-2.5 rounded-[12px] border px-4 py-[5px] text-start leading-[1.35] disabled:cursor-not-allowed";
const OPTION_FREE = "border-[#bfb490] bg-white text-ex-ink hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)]";
const OPTION_PICKED = OPTION_ON;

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
  flagged,
  hidePrompt,
  heldElsewhere,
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
  /** Marked for review (the Mark toggle is in the bottom bar); the row shows a small bookmark. */
  flagged: boolean;
  /** The question before it on the page has the same prompt: it is not said again. */
  hidePrompt?: boolean;
  /** People to statements: who holds each statement in the part's other questions (heldInOthers). */
  heldElsewhere?: ReadonlyMap<string, readonly string[]>;
  /** The question's own view, for a kind the rows do not draw. */
  fallback: ReactNode;
}) {
  const uid = useId();
  const kind = listenRowKind(item);
  const now = useContext(ListeningNowContext);
  const playing = now.playing.has(item.sequence);
  /** The "Läuft" chip on the question's first box: the first question of the text heard. */
  const chip = playing && now.chipAt === item.sequence ? <NowPlaying /> : null;
  /** What every box of the question says about the recording: its red edge, and a mark for the tests and the wave. */
  const heard = playing ? PLAYING_FRAME : null;
  const heardAttr = playing ? "" : undefined;
  const heading = (
    <h2 id={labelId} ref={headingRef} tabIndex={-1} className="sr-only">
      {label}
    </h2>
  );
  const promptLine =
    !hidePrompt && tfPromptShown(item) ? (
      <p lang="de" className="px-1 text-[16px] text-ex-soft">
        {item.prompt}
      </p>
    ) : null;

  if (kind === "tf" && item.content.kind === "TFNG") {
    const content = item.content;
    const values = tfngChoices({ twoWay: content.twoWay, wording: content.wording });
    const count = content.statements.length;
    return (
      <div className="flex flex-col gap-2" data-listen-row="tf">
        {heading}
        {promptLine}
        {content.statements.map((s, n) => {
          const picked = answer.tfng?.[s.id];
          const textId = `${uid}-s${n}`;
          return (
            <div
              key={s.id}
              className={cn(ROW, ROW_TF, slotTone(!!picked), heard)}
              data-statement={s.id}
              data-state={picked ? "done" : "empty"}
              data-question-box=""
              data-playing={heardAttr}
            >
              {n === 0 ? chip : null}
              <Stem id={textId} label={statementLabel(number, n, count)} text={s.text} />
              <State done={!!picked} flagged={flagged && n === 0} />
              <div role="radiogroup" aria-labelledby={textId} className={cn("grid grid-flow-col auto-cols-fr gap-2", OPTS_TF)}>
                {values.map(([v, text], i) => (
                  <Option
                    key={v}
                    on={picked === v}
                    focusable={picked === v || (!picked && i === 0)}
                    disabled={disabled}
                    onPick={() => onChange({ tfng: { ...(answer.tfng ?? {}), [s.id]: v } })}
                    demo={`${s.id}:${v}`}
                    text={text}
                  />
                ))}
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
    const textId = `${uid}-stem`;
    // The question on top and its options one under the other below it, never beside it (user 2026-12-15).
    return (
      <div
        className={cn(ROW, ROW_UNDER, slotTone(!!picked), heard)}
        data-listen-row="choice"
        data-state={picked ? "done" : "empty"}
        data-question-box=""
        data-playing={heardAttr}
      >
        {chip}
        {heading}
        <Stem id={textId} label={String(number)} text={item.prompt} />
        <State done={done} flagged={flagged} />
        <div role="radiogroup" aria-labelledby={textId} className="col-span-full flex flex-col gap-1.5" data-role="choice-options">
          {options.map((o, i) => (
            <Option
              key={o.id}
              on={picked === o.id}
              focusable={picked === o.id || (!picked && i === 0)}
              disabled={disabled}
              onPick={() => onChange({ choiceIds: [o.id] })}
              demo={o.id}
              text={o.text}
            />
          ))}
        </div>
      </div>
    );
  }

  if (kind === "pictures" && item.content.kind === "CHOICE") {
    const options = item.content.options;
    const picked = answer.choiceIds?.[0];
    const textId = `${uid}-stem`;
    const well = pictureWell(options.map((o) => o.image));
    // The question on top, the pictures side by side under it, three across (two on a phone).
    return (
      <div
        className={cn(ROW, ROW_UNDER, slotTone(!!picked), heard)}
        data-listen-row="pictures"
        data-state={picked ? "done" : "empty"}
        data-question-box=""
        data-playing={heardAttr}
      >
        {chip}
        {heading}
        <Stem id={textId} label={String(number)} text={item.prompt} />
        <State done={done} flagged={flagged} />
        <div
          role="radiogroup"
          aria-labelledby={textId}
          dir="ltr"
          className={cn("col-span-full grid max-w-[720px] gap-2.5", options.length === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}
          data-role="picture-options"
        >
          {options.map((o, i) => (
            <PictureOption
              key={o.id}
              sequence={item.sequence}
              letter={String.fromCharCode(65 + i)}
              text={o.text}
              image={o.image}
              well={well}
              on={picked === o.id}
              focusable={picked === o.id || (!picked && i === 0)}
              disabled={disabled}
              onPick={() => onChange({ choiceIds: [o.id] })}
              demo={o.id}
            />
          ))}
        </div>
      </div>
    );
  }

  if (kind === "match" && item.content.kind === "MATCHING") {
    const rows = item.content.left;
    const views = targetViews(item.content.right);
    const matches = answer.matches ?? {};
    const side = sideBySide(views.map((v) => v.label));
    return (
      <div className="flex flex-col gap-2" data-listen-row="match">
        {heading}
        {promptLine}
        {rows.map((l, n) => {
          const picked = matches[l.id];
          const textId = `${uid}-m${n}`;
          return (
            <div
              key={l.id}
              className={cn(ROW, side ? ROW_SIDE : ROW_UNDER, slotTone(!!picked), heard)}
              data-match-row={l.id}
              data-state={picked ? "done" : "empty"}
              data-question-box=""
              data-playing={heardAttr}
            >
              {n === 0 ? chip : null}
              <Stem id={textId} label={statementLabel(number, n, rows.length)} text={l.text} />
              <State done={!!picked} flagged={flagged && n === 0} />
              <div
                role="radiogroup"
                aria-labelledby={textId}
                className={side ? cn("grid grid-flow-col auto-cols-fr gap-2 max-sm:grid-flow-row", OPTS_SIDE) : "col-span-full flex flex-wrap gap-2"}
              >
                {views.map((v, i) => (
                  <Option
                    key={v.id}
                    on={picked === v.id}
                    focusable={picked === v.id || (!picked && i === 0)}
                    disabled={disabled}
                    // Several statements may go to the same person: picking never takes a target from another row.
                    onPick={() => onChange({ matches: withMatch(matches, l.id, v.id) })}
                    demo={`${l.id}:${v.id}`}
                    text={v.label}
                    grow={side}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (kind === "speakers") {
    // People to statements: the people as slots, the statements once (ListeningSpeakers), in one box that is yellow
    // until every person has a statement. The box's colour runs under the slots that stick at the top while it scrolls.
    return (
      <div
        className={cn("relative flex flex-col rounded-[14px] border px-4 pb-3", slotTone(done), heard)}
        data-state={done ? "done" : "empty"}
        data-question-box=""
        data-playing={heardAttr}
      >
        {chip}
        {heading}
        <ListeningSpeakers
          item={item}
          answer={answer}
          onChange={onChange}
          disabled={disabled}
          flagged={flagged}
          heldElsewhere={heldElsewhere}
          prompt={
            !hidePrompt && speakerPromptShown(item) ? (
              <p lang="de" className="px-1 text-[16px] text-ex-soft">
                {item.prompt}
              </p>
            ) : null
          }
        />
      </div>
    );
  }

  if (kind === "picture") {
    // Pictures to people: the pictures and the people side by side, a row of letters per person (ListeningPictureMatch).
    // Its rows are the question's boxes (they carry the state and wave); while its recording sounds the whole question
    // has the red edge around it, so the current row keeps its own ink ring.
    return (
      <div className={cn("relative flex flex-col gap-2 rounded-[12px]", playing && "shadow-[0_0_0_2px_var(--color-red)]")} data-playing={heardAttr}>
        {chip}
        {heading}
        {/* The page's instruction line already says what to do here; the item's own prompt would repeat it. */}
        <ListeningPictureMatch item={item} answer={answer} onChange={onChange} disabled={disabled} flagged={flagged} />
      </div>
    );
  }

  // Any other kind: its own view in a box (yellow while open, blue once answered), under a small head with the number
  // and the state word. The box says the state, so its writing fields are plain white in it.
  return (
    <div
      className={cn("relative rounded-[14px] border px-4 py-3 [@media(max-height:760px)]:py-2", slotTone(done), "[&_input]:bg-white [&_textarea]:bg-white", heard)}
      data-listen-row="other"
      data-state={done ? "done" : "empty"}
      data-question-box=""
      data-playing={heardAttr}
    >
      {chip}
      {heading}
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span aria-hidden className="tnum font-exam-head text-[17px] font-semibold text-ex-ink">
          {number}.
        </span>
        <State done={done} flagged={flagged} />
      </div>
      {fallback}
    </div>
  );
}

/**
 * "Läuft" with a sound mark: a small red chip on the top edge of the first box of the text heard, at its end. White on
 * the brand's darker red (red-lip), so the small word reads at AA; the box's edge is the brand red itself.
 */
function NowPlaying() {
  const t = useT("listeningPart");
  return (
    <span
      className="pointer-events-none absolute end-3 top-0 z-[1] inline-flex h-[22px] -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-red-lip px-2.5 font-exam-head text-[13px] font-semibold leading-none text-white shadow-[0_1px_3px_#1d23291f]"
      data-role="now-playing"
    >
      <AudioLines aria-hidden className="size-3.5 shrink-0 motion-safe:animate-pulse" strokeWidth={2.5} />
      {t("playingChip")}
    </span>
  );
}

/**
 * One picture of a choice of pictures: a white card, the picture whole and centred in the question's one well shape
 * (`well`), and under it the letter as a small disc and the option's own words (none for "Bild A"). Picked: a 2px ink
 * edge, the letter as an ink disc with a white letter and a check after the words; the picture is not covered.
 */
function PictureOption({
  sequence,
  letter,
  text,
  image,
  well,
  on,
  focusable,
  disabled,
  onPick,
  demo,
}: {
  sequence: number;
  letter: string;
  text: string;
  image?: CandidateImage;
  /** The CSS aspect-ratio all the question's wells share (pictureWell). */
  well: string;
  on: boolean;
  focusable: boolean;
  disabled?: boolean;
  onPick: () => void;
  demo: string;
}) {
  const caption = image ? pictureCaption(text) : text;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={`${letter}: ${image?.alt || caption || text}`}
      lang="de"
      tabIndex={focusable ? 0 : -1}
      disabled={disabled}
      onKeyDown={radioKeys}
      onClick={onPick}
      data-demo-option={demo}
      data-picked={on ? "" : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-[14px] border bg-white p-2 text-start text-ex-ink transition-shadow disabled:cursor-not-allowed",
        on ? "border-ex-ink shadow-[0_0_0_1px_var(--color-ex-ink)]" : "border-[#bfb490] hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)]",
      )}
    >
      <span className="relative block w-full overflow-hidden rounded-[10px] bg-white" style={{ aspectRatio: well }} data-role="picture-well">
        {image ? <ExamImage sequence={sequence} image={image} fill rounded="rounded-[10px]" className="absolute inset-0 bg-white" /> : null}
      </span>
      <span className="flex min-w-0 items-start gap-2 px-0.5" data-role="picture-label">
        <span
          aria-hidden
          className={cn(
            "flex size-[26px] shrink-0 items-center justify-center rounded-full border font-exam-head text-[14px] font-semibold leading-none",
            on ? "border-ex-ink bg-ex-ink text-white" : "border-[#bfb490] bg-white text-ex-ink",
          )}
          data-role="picture-letter"
        >
          {letter}
        </span>
        {caption ? <span className="min-w-0 flex-1 pt-0.5 text-[16px] leading-[1.35]">{caption}</span> : <span className="flex-1" />}
        {on ? <Check aria-hidden className="mt-1 size-4 shrink-0" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

/** "3. Die Sprecherin trainiert ...": the thing to read, semibold. */
function Stem({ id, label, text }: { id: string; label: string; text: string }) {
  return (
    <p id={id} lang="de" className="min-w-0 whitespace-pre-line text-[17px] font-semibold text-ex-ink">
      <span className="tnum">{label}.</span> {text}
    </p>
  );
}

/** The small state word (`.st`): "Empty" in dark yellow, a check in dark blue once answered; a bookmark when marked. */
function State({ done, flagged }: { done: boolean; flagged: boolean }) {
  const shell = useT("examShell");
  const cw = useT("cheatWarning");
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[14px] font-semibold", done ? "text-[#07505f]" : "text-[#5c4800]")} data-role="question-state">
      {flagged ? (
        <>
          <Bookmark aria-hidden className="size-3.5 fill-ex-ink text-ex-ink" strokeWidth={2} data-role="question-marked" />
          <span className="sr-only">{cw("flagSet")}</span>
        </>
      ) : null}
      {done ? (
        <>
          <Check aria-hidden className="size-4" strokeWidth={3} />
          <span className="sr-only">{shell("cardAnswered")}</span>
        </>
      ) : (
        shell("cardEmpty")
      )}
    </span>
  );
}

function Option({
  on,
  focusable,
  disabled,
  onPick,
  demo,
  text,
  grow = true,
}: {
  on: boolean;
  focusable: boolean;
  disabled?: boolean;
  onPick: () => void;
  demo: string;
  text: string;
  /** Fills its grid cell (false: as wide as its words, in a wrapping line). */
  grow?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      lang="de"
      tabIndex={focusable ? 0 : -1}
      disabled={disabled}
      onKeyDown={radioKeys}
      onClick={onPick}
      data-demo-option={demo}
      data-picked={on ? "" : undefined}
      className={cn(OPTION, grow && "w-full", on ? OPTION_PICKED : OPTION_FREE)}
    >
      <span className="min-w-0 flex-1">{text}</span>
      {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
    </button>
  );
}
