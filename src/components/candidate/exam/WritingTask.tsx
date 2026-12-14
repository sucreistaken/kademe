"use client";

import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, Check, ChevronDown } from "lucide-react";
import { useLocale } from "next-intl";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { writingLength, type WritingLength } from "@/lib/exam/writing-length";
import { checklistKey, readTicks, writingCard, writingTaskLayout, type WritingCard, type WritingLetter } from "@/lib/exam/writing-task";
import type { TaskView } from "@/lib/exam/task-prompt";
import { useT, type TypedT } from "@/i18n/candidate-client";
import { dirOf, isCandidateLocale } from "@/i18n/locale";
import { cn } from "@/lib/cn";
import { ImageSrcContext, TaskImages } from "./ExamImage";
import { NO_ASSIST, TASK_BACK_ANCHOR, taskBackFor } from "./item-parts";
import { imagesAboveText, PassageBody } from "./PassageBody";
import { partInstructionShown } from "./part-instruction";
import { READING_WIDE_MIN } from "./question-pages";
import { fillHeight } from "./split-layout";
import { StimulusImages } from "./StimulusImages";
import { CRITERIA } from "./TaskExpectations";
import { TaskPiece, TaskPromptCard, type UiText } from "./TaskPromptCard";
import { UmlautBar, insertAt } from "./umlaut-bar";
import { EXAM_TOP_BAR_FALLBACK, passageSize } from "./exam-look";

/*
 * A writing task, read top to bottom like a card (user 2026-12-14, "where is the topic written, I don't understand"):
 *   1. "Your task": one white card, the task sentence as its headline; the scene (the part's instruction, the prompt's
 *      own lines before the task), the rest of the task and the pictures under it in the same card. The text the task
 *      works from (an email to answer, an advert, a forum post) follows as a letter with its sender line.
 *   2. "Write about these 3 points:": the points as numbered rows, a box to tick at the end of each (nothing is checked
 *      or scored; the ticks stay in this tab only), then one small line: the German length rule and requirements, and
 *      how the ticks work. A lead-in like "Sagen Sie:" is said by that heading instead (writingCard).
 *   3. "How it is assessed", folded.
 * The box, with the umlaut keys and the word count, is the place to write.
 *
 * On the exam page (`fill`) from READING_WIDE_MIN (1000px) the page is two fixed panes, at most 1600px wide: the column
 * above on the start side, scrolling on its own, and only the box on the end side, filling its height, so the box is
 * always in view. Narrower, and anywhere else (a group page, the tutorial), it is one column in the page's scroll:
 * the same order (the text folded, one tap to open), then the box.
 */

/** The exam's top bar carries this attribute (ExamTopBar); the panes fill the window under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = EXAM_TOP_BAR_FALLBACK;
const LABEL = "text-overline uppercase text-ex-soft";

const wideQuery = `(min-width: ${READING_WIDE_MIN}px)`;
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(wideQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
/** Side by side from READING_WIDE_MIN; the server's markup assumes a computer, like the reading page. */
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(wideQuery).matches,
    () => true,
  );
}

/**
 * The counter under the answer: the length the task asks for, and whether the count is outside it (then it is
 * quiet). A minimum alone has no upper end; "circa N" and a task without a length have no bounds to be outside of.
 */
export function wordCounter(t: TypedT<"exam">, length: WritingLength, words: number): { target: string | null; outside: boolean } {
  switch (length.kind) {
    case "RANGE":
      return { target: t("wordsRange", { min: length.min, max: length.max }), outside: words < length.min || words > length.max };
    case "MIN":
      return { target: t("wordsMin", { min: length.min }), outside: words < length.min };
    case "ABOUT":
      return { target: t("wordsAbout", { n: length.about }), outside: false };
    case "NONE":
      return { target: null, outside: false };
  }
}

/** The count the bar under the box fills towards: the least the task asks for (none without a length). */
export function wordGoal(length: WritingLength): number | null {
  switch (length.kind) {
    case "RANGE":
    case "MIN":
      return length.min > 0 ? length.min : null;
    case "ABOUT":
      return length.about > 0 ? length.about : null;
    case "NONE":
      return null;
  }
}

export const countWords = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

/** The ticks of one checklist, kept in sessionStorage so a reload keeps them (only this tab; never sent). */
function useTicks(key: string | null, count: number): [number[], (i: number) => void] {
  const [ticks, setTicks] = useState<number[]>([]);
  useEffect(() => {
    if (!key) return;
    try {
      // sessionStorage is only there in the browser: read once, after the server's markup.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTicks(readTicks(window.sessionStorage.getItem(key), count));
    } catch {
      setTicks([]);
    }
  }, [key, count]);
  const toggle = (i: number) =>
    setTicks((prev) => {
      const next = prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i].sort((a, b) => a - b);
      try {
        if (key) window.sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage full or off: the ticks still work until the page is left.
      }
      return next;
    });
  return [ticks, toggle];
}

/**
 * "Write about these 3 points:": the points as numbered white rows, a box to tick at the end of each (ticked: the blue
 * of an answered slot). The heading is the interface; the points stay German. Under them one small line: the length
 * rule and the requirements in German, then how the ticks work.
 */
function Checklist({ items, rules, id, storageKey, disabled, ui }: { items: string[]; rules: string[]; id: string; storageKey: string | null; disabled?: boolean; ui: UiText }) {
  const w = useT("teilWriting");
  const [ticks, toggle] = useTicks(storageKey, items.length);
  const titleId = useId();
  return (
    <section id={id} aria-labelledby={titleId} className="flex flex-col" data-role="checklist">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={titleId} {...ui} className="font-exam-head text-[17px] font-semibold text-ex-ink">
          {w("checklistTitle", { n: items.length })}
        </h3>
        <span aria-hidden className="tnum shrink-0 text-[14px] font-semibold text-ex-soft">
          {ticks.length}/{items.length}
        </span>
      </div>
      <ol role="list" className="mt-2 flex flex-col gap-1.5">
        {items.map((item, i) => {
          const on = ticks.includes(i);
          return (
            <li key={i}>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-[14px] border bg-white py-2.5 pe-3.5 ps-3 shadow-[0_1px_3px_#1d23291f] transition-[box-shadow,transform] hover:-translate-y-px hover:border-ex-ink",
                  on ? "border-ex-done-line" : "border-ex-line",
                  disabled && "cursor-default hover:translate-y-0 hover:shadow-none",
                )}
                data-role="point"
              >
                <span aria-hidden className="tnum grid size-7 shrink-0 place-items-center rounded-full bg-ex-bg font-exam-head text-[14px] font-semibold text-ex-ink">
                  {i + 1}
                </span>
                <span lang="de" className="min-w-0 flex-1 text-[16px] leading-[1.5] text-ex-ink">
                  {item}
                </span>
                <input type="checkbox" className="peer sr-only" checked={on} disabled={disabled} onChange={() => toggle(i)} data-point={i} />
                <span
                  aria-hidden
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-[6px] border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ex-teal",
                    on ? "border-ex-done-line bg-ex-done text-ex-ink" : "border-ex-ink/45 bg-white",
                  )}
                  data-role="tick"
                >
                  {on ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
                </span>
              </label>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[14px] leading-[1.5] text-ex-soft" data-role="rules">
        {rules.length > 0 ? (
          <>
            <span lang="de">{rules.join(" ")}</span>{" "}
          </>
        ) : null}
        <span {...ui}>{w("checklistHint")}</span>
      </p>
    </section>
  );
}

/** The length rule and the requirements when there are no points to tick: the same small line, German only. */
function Rules({ rules }: { rules: string[] }) {
  if (rules.length === 0) return null;
  return (
    <p lang="de" className="text-[14px] leading-[1.5] text-ex-soft" data-role="rules">
      {rules.join(" ")}
    </p>
  );
}

/** Whatever else follows the points (a further list, a line of running text), small and grey. */
function After({ views, ui }: { views: TaskView[]; ui: UiText }) {
  if (views.length === 0) return null;
  return (
    <div lang="de" className="flex flex-col gap-2 text-ex-soft [&_[data-role=items]]:text-[15px] [&_[data-role=note]]:text-[15px] [&_[data-role=task]]:text-[15px] [&_[data-role=task]]:font-normal [&_[data-role=text]]:text-[15px]" data-role="notes">
      {views.map((v, i) => (
        <TaskPiece key={i} view={v} heading={null} ui={ui} />
      ))}
    </div>
  );
}

/** What the text is assessed on, folded behind one line: useful once, noise every time after. */
function Assessment() {
  const t = useT("examItems");
  return (
    <details className="group text-[15px] text-ex-soft" data-role="assessment">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-[8px] py-1 font-semibold text-ex-soft hover:text-ex-ink [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" strokeWidth={2.5} />
        {t("assessTitle")}
      </summary>
      <ul role="list" className="mt-1 list-disc ps-9 leading-[1.6] marker:text-ex-soft">
        {CRITERIA.WRITING.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The task card: "Your task", the task sentence as the headline, then the scene (the part's instruction, the topic, the
 * prompt's own material), the rest of the task and the pictures, all in one white card. Nothing is drawn for what is
 * not there.
 */
function TaskCard({ item, card, topic, taskId, ui }: { item: CandidateItem; card: WritingCard; topic: string | null; taskId: string; ui: UiText }) {
  const ti = useT("examItems");
  const images = item.content.kind === "WRITING" ? item.content.images : undefined;
  const hasScene = card.scene.length > 0 || card.material.length > 0 || !!topic;
  return (
    <section lang="de" className="rounded-[20px] bg-white px-6 py-5 text-[17px] text-ex-ink shadow-[0_1px_3px_#1d23291f] max-sm:px-4" data-role="task-card">
      <div id={taskId} lang="de" className="flex flex-col" data-role="your-task">
        <div {...ui} className={LABEL}>
          {ti("taskHeading")}
        </div>
        {card.headline.length > 0 ? (
          <div className="mt-1 flex flex-col gap-1 font-exam-head text-[1.35em] font-semibold leading-[1.35]" data-role="task">
            {card.headline.map((l, i) => (
              <p key={i}>
                {l.text}
                {l.example ? <span className="mt-1 block font-exam-body text-[0.75em] font-normal">{l.example}</span> : null}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      {hasScene ? (
        <div className="mt-3 flex flex-col gap-2.5 leading-[1.6] [&_[data-role=situation]]:p-0 [&_[data-role=situation]]:shadow-none" data-role="scene">
          {topic ? (
            <p>
              <span className={cn(LABEL, "me-2")}>Thema</span>
              <span className="font-semibold">{topic}</span>
            </p>
          ) : null}
          {card.scene.map((l, i) => (
            <p key={i} className="whitespace-pre-line" data-role="situation-line">
              {l}
            </p>
          ))}
          {card.material.map((v, i) => (
            <TaskPiece key={i} view={v} heading={null} ui={ui} />
          ))}
        </div>
      ) : null}
      {card.more.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2" data-role="task-more">
          {card.more.map((v, i) => (
            <TaskPiece key={i} view={v} heading={null} ui={ui} />
          ))}
        </div>
      ) : null}
      {images?.length ? (
        <figure className="mt-4 [&>div]:mb-0" data-role="task-images">
          <TaskImages sequence={item.sequence} images={images} />
        </figure>
      ) : null}
    </section>
  );
}

/**
 * The text the task works from (an email to answer, an advert, a forum post) as a letter: its sender line on top, the
 * text under it. Open on the exam page; folded in one column until the student opens it.
 */
function Source({ item, folded, letter }: { item: CandidateItem; folded: boolean; letter: WritingLetter | null }) {
  const te = useT("teilExam");
  const w = useT("teilWriting");
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const s = item.stimulus?.kind === "READING" ? item.stimulus : null;
  if (!s && !letter) return null;
  // The item's text and the letter the prompt carries (an email to answer): the letter's lines as written, a blank line
  // a paragraph gap, so the greeting, the body and the closing read as a letter and not one sentence per line. Its
  // address is the sender line when the item's text has no title.
  const title = s?.title.trim() ? s.title : (letter?.from ?? "");
  const body = (
    <>
      {s ? (
        <>
          <StimulusImages sequence={item.sequence} images={imagesAboveText(s.text, s.title, s.images)} className="mt-3" />
          <PassageBody text={s.text} title={s.title} images={s.images} sequence={item.sequence} examLook />
        </>
      ) : null}
      {letter ? (
        <div lang="de" className="mt-3 flex flex-col gap-2 text-passage font-normal text-ex-ink" data-role="letter">
          {letter.from && letter.from !== title ? <p className="font-semibold">{letter.from}</p> : null}
          {letter.lines.map((l, i) => (l ? <p key={i}>{l}</p> : <span key={i} aria-hidden className="block h-1" />))}
        </div>
      ) : null}
    </>
  );
  // A plain white card like the task card (user 2026-12-15: no line down its start edge).
  const frame = "rounded-[20px] bg-white shadow-[0_1px_3px_#1d23291f]";
  const sender = (
    <span className="min-w-0 flex-1">
      <span className={cn(LABEL, "block")}>{te("sourceText")}</span>
      {title.trim() ? (
        <span lang="de" className={cn("mt-0.5 block font-exam-head text-[17px] font-semibold text-ex-ink", folded && "truncate")} data-role="sender">
          {title}
        </span>
      ) : null}
    </span>
  );
  if (!folded) {
    return (
      <section aria-label={te("sourceText")} className={cn(frame, "px-6 py-4 max-sm:px-4")} data-role="task-source">
        <div className="flex border-b border-dashed border-ex-line pb-2.5">{sender}</div>
        {body}
      </section>
    );
  }
  return (
    <section aria-label={te("sourceText")} className={frame} data-role="task-source">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-[20px] px-5 py-3.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
      >
        {sender}
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-ex-ink bg-white px-3 py-1 font-exam-head text-[14px] font-semibold text-ex-ink">
          {open ? w("hideSource") : w("showSource")}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} strokeWidth={2.75} />
        </span>
      </button>
      <div id={bodyId} hidden={!open} className="border-t border-ex-line px-5 pb-5">
        {body}
      </div>
    </section>
  );
}

export type WritingTaskProps = {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  /** The exam page: two fixed panes from READING_WIDE_MIN (see the comment at the top). */
  fill?: boolean;
  /** The question heading ("Question 1 of 3"), drawn in the page's own place for it. */
  heading?: ReactNode;
  /** The text size of the material (the top bar's A A A), in px. */
  textSize?: number;
  /**
   * The strip over the panes with the part's name and the heading. Off when the part has this one question only: the
   * bottom bar's chip names the part, and the heading is for a screen reader (ExamRunner).
   */
  strip?: boolean;
};

export function WritingTask({ item, answer, onChange, disabled, fill = false, heading, textSize, strip = true }: WritingTaskProps) {
  const t = useT("exam");
  const w = useT("teilWriting");
  const uiLocale = useLocale();
  const ui: UiText = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const src = useContext(ImageSrcContext);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const taskId = useId();
  const pointsId = useId();
  const countId = useId();
  const wide = useWide();
  const content = item.content.kind === "WRITING" ? item.content : null;
  const layout = content ? writingTaskLayout(item.prompt, content.studentPoints) : null;
  const card = layout ? writingCard(layout, item.part?.instruction ?? null, item.prompt) : null;
  // On the exam page the task and its box always stand side by side on a computer (the box stays in view).
  const panes = fill && wide;

  if (!content) return null;
  const words = countWords(answer.text ?? "");
  const length = writingLength(content);
  const counter = wordCounter(t, length, words);
  const goal = wordGoal(length);
  const checklist = layout?.checklist ?? null;
  const storageKey = src && "token" in src ? checklistKey(src.token, src.position, item.sequence) : null;
  const sizeStyle = textSize ? ({ "--text-passage": passageSize(textSize) } as CSSProperties) : undefined;

  const fallbackScene = item.part && partInstructionShown(item.part, item.prompt) ? item.part.instruction.trim() : null;
  const task =
    layout && card ? (
      <TaskCard item={item} card={card} topic={layout.topic} taskId={taskId} ui={ui} />
    ) : (
      // A prompt this screen does not arrange (slides, a prompt card, a table): the general task card, as before.
      <div className="flex flex-col gap-3">
        {fallbackScene ? (
          <p lang="de" className="whitespace-pre-line text-[17px] leading-[1.6] text-ex-ink" data-role="situation">
            {fallbackScene}
          </p>
        ) : null}
        <div id={taskId}>
          <TaskPromptCard text={item.prompt} points={content.studentPoints} pointsId={pointsId} />
        </div>
      </div>
    );

  const box = (
    <div className={cn("flex min-w-0 flex-col", panes && "min-h-0 flex-1")} {...(panes ? {} : taskBackFor(item.sequence))}>
      <textarea
        ref={ref}
        lang="de"
        aria-labelledby={taskId}
        aria-describedby={checklist ? `${pointsId} ${countId}` : countId}
        value={answer.text ?? ""}
        disabled={disabled}
        placeholder={t("writingPlaceholder")}
        onChange={(e) => onChange({ text: e.target.value })}
        rows={panes ? undefined : 12}
        className={cn(
          // The writing box of the prototype: big, white, rounded with one square corner, the text a size up.
          "w-full rounded-[28px] rounded-ee-none border border-[#b9ab78] bg-white px-7 py-6 text-[19px] leading-[1.6] text-ex-ink focus:border-ex-ink focus:outline-none max-sm:px-4 max-sm:py-3 max-sm:text-[17px]",
          panes ? "min-h-0 flex-1 resize-none" : "resize-y",
        )}
        {...NO_ASSIST}
      />
      <div className="mt-2 flex flex-none flex-wrap items-center justify-between gap-3" data-demo="writing-tools">
        <UmlautBar onInsert={(ch) => onChange({ text: insertAt(ref.current, ch, answer.text ?? "") })} />
        <div className="flex items-center gap-3" data-role="word-meter">
          {goal ? (
            // How far the text is towards the least the task asks for; a guide only, nothing is checked.
            <i aria-hidden className="block h-2 w-[150px] overflow-hidden rounded-full bg-[#d9cfb3] max-sm:w-[90px]">
              <span className="block h-full rounded-full bg-ex-teal" style={{ width: `${Math.min(100, Math.round((words / goal) * 100))}%` }} />
            </i>
          ) : null}
          <span
            id={countId}
            aria-live="polite"
            className={cn("tnum text-[15px] font-semibold", counter.outside ? "text-ex-soft" : "text-ex-ink")}
            data-outside={counter.outside ? "" : undefined}
            data-role="word-count"
          >
            {t("words", { n: words })}
            {counter.target ? <span className="font-normal text-ex-soft"> · {counter.target}</span> : null}
          </span>
        </div>
      </div>
    </div>
  );

  // Top to bottom: the task card, the text it works from, the points with the small rule line, anything after them.
  const column = (folded: boolean) => (
    <>
      {task}
      <Source item={item} folded={folded} letter={layout?.letter ?? null} />
      {checklist ? (
        <Checklist items={checklist.items} rules={card?.rules ?? []} id={pointsId} storageKey={storageKey} disabled={disabled} ui={ui} />
      ) : (
        <Rules rules={card?.rules ?? []} />
      )}
      <After views={card?.after ?? []} ui={ui} />
    </>
  );

  if (!panes) {
    return (
      <div className={fill ? "mx-auto max-w-[760px] px-7 pb-24 pt-4" : undefined} style={sizeStyle} data-role="writing-task">
        {heading}
        {/* The task is the text the back button returns to; the box is the place it comes back to. */}
        <div className="flex flex-col gap-5" data-demo-task="" {...TASK_BACK_ANCHOR}>
          {item.part ? (
            <p lang="de" className={cn(LABEL, "-mb-2")} data-role="part-header">
              {item.part.label}
            </p>
          ) : null}
          {column(fill)}
        </div>
        <div className="mt-5 flex flex-col gap-4">
          {box}
          <Assessment />
        </div>
      </div>
    );
  }

  return <WritingPanes heading={heading} strip={strip} item={item} column={column(false)} box={box} sizeStyle={sizeStyle} paneLabels={{ material: w("materialPane"), task: w("taskPane") }} />;
}

/** The two fixed panes of the exam page (from READING_WIDE_MIN): material on the start side, task and box on the end side. */
function WritingPanes({
  heading,
  strip,
  item,
  column,
  box,
  sizeStyle,
  paneLabels,
}: {
  heading: ReactNode;
  strip: boolean;
  item: CandidateItem;
  column: ReactNode;
  box: ReactNode;
  sizeStyle?: CSSProperties;
  paneLabels: { material: string; task: string };
}) {
  const t = useT("exam");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [topBar, setTopBar] = useState(TOP_BAR_FALLBACK);
  const [atEnd, setAtEnd] = useState(true);

  // The page never scrolls: the window's own scroll is off while the panes show.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      html.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(`[${TOP_BAR_ATTR}]`);
    if (!bar) return;
    const read = () => setTopBar(bar.getBoundingClientRect().height);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, []);

  // "More text below" until the end of the material is in view.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const read = () => setAtEnd(scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 30);
    read();
    scroller.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(scroller);
    if (scroller.firstElementChild) ro?.observe(scroller.firstElementChild);
    return () => {
      scroller.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, []);

  const height = fillHeight(topBar);
  return (
    <div data-role="writing-page" className="flex min-h-[360px] bg-ex-bg font-exam-body text-ex-ink flex-col" style={{ height }}>
      {/* The part and the question: stay put over both panes. A part of one question has no strip (the bottom bar's chip
          names it); its heading stays for a screen reader. */}
      {strip ? (
        <div className="flex-none border-b border-ex-line">
          <div className="mx-auto flex w-full max-w-[1600px] items-center gap-3 px-4 py-2 sm:px-6 min-[1600px]:px-8 [&>h2]:mb-0" data-role="part-header">
            {item.part ? (
              <span lang="de" className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[13px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
                {item.part.label}
              </span>
            ) : null}
            {heading}
          </div>
        </div>
      ) : (
        heading
      )}
      {/* Two columns, never wider than 1600px: on a wide screen the box does not run across the whole window. */}
      <div className="mx-auto grid min-h-0 w-full max-w-[1600px] flex-1 grid-cols-[minmax(0,40fr)_minmax(0,60fr)] gap-6 px-4 sm:px-6 min-[1600px]:px-8 max-[1240px]:gap-4">
        {/* The task card, the text, the points: the start pane, scrolling on its own. */}
        <section aria-label={paneLabels.material} className="relative min-h-0" style={sizeStyle}>
          <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label={paneLabels.material}
            data-role="material-scroll"
            className="reading-scroll absolute inset-0 overflow-y-auto pb-12 pe-1 pt-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal"
          >
            <div className="mx-auto flex max-w-[720px] flex-col gap-4" data-demo-task="">
              {column}
              <Assessment />
            </div>
          </div>
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-20 items-end justify-center bg-gradient-to-b from-transparent via-ex-bg/85 to-ex-bg pb-3 transition-opacity duration-200",
              atEnd && "opacity-0",
            )}
            data-role="scroll-hint"
          >
            <span className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ex-ink bg-white px-4 py-1.5 text-[15px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
              <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
              {t("scrollText")}
            </span>
          </div>
        </section>
        {/* The box: the end pane. It takes the whole height, the umlaut keys and the word count under it: always in view. */}
        <section aria-label={paneLabels.task} className="flex min-h-0 flex-col px-1 pb-2 pt-5" data-role="task-pane">
          <div className="flex min-h-0 flex-1 flex-col" data-role="answer-dock">
            {box}
          </div>
        </section>
      </div>
    </div>
  );
}

/** The writing item as ItemView draws it (a group page, the tutorial): one column in the page's scroll. */
export function WritingItem(props: { item: CandidateItem; answer: ItemAnswer; onChange: (next: ItemAnswer) => void; disabled?: boolean }) {
  return <WritingTask {...props} />;
}
