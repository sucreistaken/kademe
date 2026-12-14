"use client";

import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, Check, ChevronDown, Info } from "lucide-react";
import { useLocale } from "next-intl";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { writingLength, type WritingLength } from "@/lib/exam/writing-length";
import { checklistKey, readTicks, writingTaskLayout, type WritingTaskLayout } from "@/lib/exam/writing-task";
import { useT, type TypedT } from "@/i18n/candidate-client";
import { dirOf, isCandidateLocale } from "@/i18n/locale";
import { cn } from "@/lib/cn";
import { ImageSrcContext, TaskImages } from "./ExamImage";
import { NO_ASSIST, TASK_BACK_ANCHOR, taskBackFor } from "./item-parts";
import { imagesAboveText, PassageBody } from "./PassageBody";
import { EX_DONE, EX_EMPTY } from "./media-look";
import { partInstructionShown } from "./part-instruction";
import { READING_WIDE_MIN } from "./question-pages";
import { WIDE } from "./split-layout";
import { StimulusImages } from "./StimulusImages";
import { CRITERIA } from "./TaskExpectations";
import { TaskPiece, TaskPromptCard, type UiText } from "./TaskPromptCard";
import { UmlautBar, insertAt } from "./umlaut-bar";

/*
 * A writing task (user 2026-12-11, "not clear at all, make it understandable"; laid out with Sally's critique):
 * the student answers four questions in this order, so the page does too.
 *   1. What is going on?        the scene (the part's instruction and the prompt's own) and the text to react to
 *   2. What do I write?         "Your task": the task lines, the one heavy text of the page
 *   3. What must be in it?      the points to cover as a checklist the student ticks by hand (nothing is checked or
 *                               scored; the ticks stay in this tab only)
 *   4. Where do I write?        the box, with the word count and the target under it
 * Requirements after the points (salutation, order, closing) are quieter notes; what the text is assessed on is
 * behind a small "How it is assessed" disclosure.
 *
 * On the exam page (`fill`) from READING_WIDE_MIN (1000px) the page is two fixed panes like a Teil reading page: the
 * scene and the text on the start side, scrolling on their own, the task and the box on the end side, so the box is
 * always in view. Narrower, and anywhere else (a group page, the tutorial), it is one column in the page's scroll:
 * scene, task, points, notes, the text (folded, one tap to open), box. A task with nothing to read beside it stays one
 * column at every width.
 */

/** The exam's top bar carries this attribute (ExamTopBar); the panes fill the window under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = 57;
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

/** "Cover these 4 points": the points as boxes to tick by hand. The label is the interface; the points stay German. */
function Checklist({ items, ordered, id, storageKey, disabled, ui }: { items: string[]; ordered: boolean; id: string; storageKey: string | null; disabled?: boolean; ui: UiText }) {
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
      <ul role="list" className="mt-2 flex flex-col gap-2">
        {items.map((item, i) => {
          const on = ticks.includes(i);
          return (
            <li key={i}>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[14px] px-4 py-2.5 hover:shadow-[0_0_0_1px_var(--color-ex-ink)]",
                  on ? EX_DONE : EX_EMPTY,
                  disabled && "cursor-default hover:shadow-none",
                )}
              >
                <input type="checkbox" className="peer sr-only" checked={on} disabled={disabled} onChange={() => toggle(i)} data-point={i} />
                <span
                  aria-hidden
                  className={cn(
                    "mt-[3px] grid size-5 shrink-0 place-items-center rounded-[5px] border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ex-teal",
                    on ? "border-ex-ink bg-ex-ink text-white" : "border-ex-ink/60 bg-white",
                  )}
                >
                  {on ? <Check className="size-3" strokeWidth={3.5} /> : null}
                </span>
                <span lang="de" className="min-w-0 text-[16px] leading-[1.5] text-ex-ink">
                  {ordered ? <span className="tnum me-1.5 text-ex-soft">{i + 1}.</span> : null}
                  {item}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p {...ui} className="mt-2 text-[14px] text-ex-soft">
        {w("checklistHint")}
      </p>
    </section>
  );
}

/** The requirements after the points ("Vergessen Sie die Anrede nicht"), smaller and grey, each with a small mark. */
function Notes({ views, ui }: { views: WritingTaskLayout["after"]; ui: UiText }) {
  if (views.length === 0) return null;
  return (
    <div lang="de" className="flex gap-2.5 rounded-[14px] border border-ex-line bg-white/60 px-3.5 py-2.5 text-ex-soft [&_[data-role=note]]:text-[15px] [&_[data-role=text]]:text-[15px] [&_[data-role=task]]:text-[15px] [&_[data-role=task]]:font-normal [&_[data-role=items]]:text-[15px]" data-role="notes">
      <Info aria-hidden className="mt-1 size-4 shrink-0 text-ex-soft" strokeWidth={2.25} />
      <div className="flex min-w-0 flex-col gap-2">
        {views.map((v, i) => (
          <TaskPiece key={i} view={v} heading={null} ui={ui} />
        ))}
      </div>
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
      <ul role="list" className="mt-1 list-disc ps-9 leading-[1.6] marker:text-muted">
        {CRITERIA.WRITING.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
    </details>
  );
}

/** The scene: the part's instruction and the prompt's own lines before the task, with the topic over them. */
function Material({ item, situation, layout, ui }: { item: CandidateItem; situation: string | null; layout: WritingTaskLayout | null; ui: UiText }) {
  const images = item.content.kind === "WRITING" ? item.content.images : undefined;
  const topic = layout?.topic ?? null;
  const views = layout?.material ?? [];
  if (!situation && !topic && views.length === 0 && !images?.length) return null;
  return (
    <div lang="de" className="flex flex-col gap-3 text-ex-ink" data-role="material">
      <TaskImages sequence={item.sequence} images={images} />
      {topic ? (
        <div>
          <div className={LABEL}>Thema</div>
          <div className="mt-0.5 font-exam-head text-[24px] font-semibold leading-[1.3]">{topic}</div>
        </div>
      ) : null}
      {situation ? (
        <div className="whitespace-pre-line text-[18px] leading-[1.6]" data-role="situation">
          {situation}
        </div>
      ) : null}
      {views.map((v, i) => (
        <TaskPiece key={i} view={v} heading={null} ui={ui} />
      ))}
    </div>
  );
}

/** The text the task works from, as a card (open beside the task; folded in one column until the student opens it). */
function Source({ item, folded }: { item: CandidateItem; folded: boolean }) {
  const te = useT("teilExam");
  const w = useT("teilWriting");
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const s = item.stimulus;
  if (s?.kind !== "READING") return null;
  const body = (
    <>
      <StimulusImages sequence={item.sequence} images={imagesAboveText(s.text, s.title, s.images)} className="mt-3" />
      <PassageBody text={s.text} title={s.title} images={s.images} sequence={item.sequence} />
    </>
  );
  const title = s.title.trim() ? (
    <h3 lang="de" className="mt-1 font-exam-head text-[20px] font-semibold text-ex-ink">
      {s.title}
    </h3>
  ) : null;
  if (!folded) {
    return (
      <section aria-label={te("sourceText")} className="rounded-[20px] bg-white px-6 py-5 shadow-[0_1px_3px_#1d23291f]" data-role="task-source">
        <p className={LABEL}>{te("sourceText")}</p>
        {title}
        {body}
      </section>
    );
  }
  return (
    <section aria-label={te("sourceText")} className="rounded-[20px] bg-white shadow-[0_1px_3px_#1d23291f]" data-role="task-source">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-[20px] px-5 py-3.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
      >
        <span className="min-w-0 flex-1">
          <span className={cn(LABEL, "block")}>{te("sourceText")}</span>
          {s.title.trim() ? (
            <span lang="de" className="mt-0.5 block truncate text-[16px] font-bold text-ex-ink">
              {s.title}
            </span>
          ) : null}
        </span>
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
};

export function WritingTask({ item, answer, onChange, disabled, fill = false, heading, textSize }: WritingTaskProps) {
  const t = useT("exam");
  const ti = useT("examItems");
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
  const situation = item.part && partInstructionShown(item.part, item.prompt) ? item.part.instruction.trim() : null;
  const hasSource = item.stimulus?.kind === "READING";
  const hasMaterial = !!situation || !!layout?.topic || (layout?.material.length ?? 0) > 0 || hasSource || (content?.images?.length ?? 0) > 0;
  const panes = fill && wide && hasMaterial;

  if (!content) return null;
  const words = countWords(answer.text ?? "");
  const length = writingLength(content);
  const counter = wordCounter(t, length, words);
  const goal = wordGoal(length);
  const checklist = layout?.checklist ?? null;
  const storageKey = src && "token" in src ? checklistKey(src.token, src.position, item.sequence) : null;
  const sizeStyle = textSize ? ({ "--text-passage": `${textSize}px` } as CSSProperties) : undefined;

  const task = layout ? (
    <div id={taskId} lang="de" className="flex flex-col gap-1.5 text-ex-ink" data-role="your-task">
      {layout.task.map((v, i) => (
        <TaskPiece key={i} view={v} heading={i === 0 ? ti("taskHeading") : null} ui={ui} />
      ))}
    </div>
  ) : (
    // A prompt this screen does not arrange (slides, a prompt card, a table): the general task card, as before.
    <div id={taskId}>
      <TaskPromptCard text={item.prompt} points={content.studentPoints} pointsId={pointsId} />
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

  const doing = (
    <>
      {task}
      {checklist ? <Checklist items={checklist.items} ordered={checklist.ordered} id={pointsId} storageKey={storageKey} disabled={disabled} ui={ui} /> : null}
      {layout ? <Notes views={layout.after} ui={ui} /> : null}
    </>
  );

  const material = <Material item={item} situation={situation} layout={layout} ui={ui} />;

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
          {material}
          {doing}
          <Source item={item} folded={fill} />
        </div>
        <div className="mt-5 flex flex-col gap-4">
          {box}
          <Assessment />
        </div>
      </div>
    );
  }

  return <WritingPanes heading={heading} item={item} material={material} doing={doing} box={box} sizeStyle={sizeStyle} paneLabels={{ material: w("materialPane"), task: w("taskPane") }} />;
}

/** The two fixed panes of the exam page (from READING_WIDE_MIN): material on the start side, task and box on the end side. */
function WritingPanes({
  heading,
  item,
  material,
  doing,
  box,
  sizeStyle,
  paneLabels,
}: {
  heading: ReactNode;
  item: CandidateItem;
  material: ReactNode;
  doing: ReactNode;
  box: ReactNode;
  sizeStyle?: CSSProperties;
  paneLabels: { material: string; task: string };
}) {
  const t = useT("exam");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [topBar, setTopBar] = useState(TOP_BAR_FALLBACK);
  const [atEnd, setAtEnd] = useState(true);
  const taskRef = useRef<HTMLElement>(null);
  const [covered, setCovered] = useState(false);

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
    const read = () => setTopBar(Math.round(bar.getBoundingClientRect().height));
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

  // Whether part of the task is out of view behind the docked box (the task pane scrolls).
  useEffect(() => {
    const pane = taskRef.current;
    if (!pane) return;
    const read = () => setCovered(pane.scrollHeight - pane.clientHeight > 4);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(pane);
    for (const el of pane.children) ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const height = `calc(100dvh - ${topBar}px - var(--step-footer-space, 112px) + 24px)`;
  return (
    <div data-role="writing-page" className="flex min-h-[360px] bg-ex-bg font-exam-body text-ex-ink flex-col" style={{ height }}>
      {/* The part and the question: stay put over both panes. */}
      <div className="flex-none border-b border-ex-line">
        <div className={cn("mx-auto flex items-center gap-3 px-6 py-2 [&>h2]:mb-0", WIDE)} data-role="part-header">
          {item.part ? (
            <span lang="de" className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[13px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
              {item.part.label}
            </span>
          ) : null}
          {heading}
        </div>
      </div>
      <div className={cn("mx-auto grid min-h-0 w-full flex-1 grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-6 px-7 max-[1240px]:grid-cols-[minmax(0,360px)_minmax(0,1fr)] max-[1240px]:gap-4 max-[1240px]:px-4", WIDE)}>
        {/* The scene and the text: the start pane, scrolling on its own. */}
        <section aria-label={paneLabels.material} className="relative min-h-0" style={sizeStyle}>
          <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label={paneLabels.material}
            data-role="material-scroll"
            className="reading-scroll absolute inset-0 overflow-y-auto pb-12 pe-1 pt-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal"
          >
            <div className="mx-auto flex max-w-[720px] flex-col gap-5" data-demo-task="">
              {material}
              <Source item={item} folded={false} />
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
        {/*
          What to write and the box: the end pane. The box takes the room left; on a short window (1366x650) the task and
          its points do not leave it enough, so the box sticks to the pane's foot at its smallest height and the points
          scroll above it: the box is always in view. A shadow over it says there is more task above or below.
        */}
        <section ref={taskRef} aria-label={paneLabels.task} className="reading-scroll flex min-h-0 flex-col gap-4 overflow-y-auto px-1 pt-5" data-role="task-pane">
          {doing}
          <div
            className={cn(
              "sticky bottom-0 z-10 -mx-1 flex min-h-[13.5rem] flex-1 flex-col bg-ex-bg px-1 pb-2 pt-2 transition-shadow",
              covered && "border-t border-ex-line shadow-[0_-10px_18px_-14px_rgba(29,33,39,0.45)]",
            )}
            data-role="answer-dock"
          >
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
