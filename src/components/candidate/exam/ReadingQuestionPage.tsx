"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { ANSWER_CARD, CARD_SHADOW, CUE, passageSize, slotTone } from "./exam-look";
import { ClozePage } from "./ClozePage";
import type { TextSize } from "./question-pages";

/**
 * One question with its reading text outside a Teil part (the pool's level check and placement, the course tests): the
 * same frame as the Teil reading page (approved 2026-12-11), so every exam reads alike (user 2026-12-14: "every screen
 * must be this understandable"). The page never scrolls: it fills the window between the bars (ClozePage), the text on
 * the start side and the question on the end side, each scrolling inside its own pane with the calm "more below" cue
 * at its foot until its end is in view. Below lg the text is on top and the question under it, both in view.
 *
 * `rows`: a question drawn as rows of its own (true/false statements, matching rows) stands on the ground; any other
 * question is one card, yellow while open and blue once answered (colour rule, user 2026-12-15).
 */
export function ReadingQuestionPage({
  header,
  answerId,
  text,
  question,
  rows,
  done = false,
  textSize,
}: {
  header: ReactNode;
  answerId: string;
  text: ReactNode;
  question: ReactNode;
  rows: boolean;
  /** The question is answered: its card is blue, else yellow (rows show the state per row). */
  done?: boolean;
  textSize: TextSize;
}) {
  return (
    <ClozePage header={header} answerId={answerId}>
      <div
        data-role="reading-question"
        // From lg the Teil reading page's columns (reading-width.ts READING_COLUMNS, about 55 % text and 45 % question).
        className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-6"
      >
        <ScrollPane role="text" style={{ "--text-passage": passageSize(textSize) } as CSSProperties}>
          {text}
        </ScrollPane>
        <ScrollPane role="question">
          <div className={rows ? "rounded-[14px] px-0.5" : cn(ANSWER_CARD, slotTone(done), "px-[18px] pb-4 pt-3")} data-wave-box="">
            {question}
          </div>
        </ScrollPane>
      </div>
    </ClozePage>
  );
}

/** A pane that scrolls inside itself, with the "more below" cue at its foot until its end is in view. */
export function ScrollPane({ role, style, children }: { role: "text" | "question"; style?: CSSProperties; children: ReactNode }) {
  const t = useT("exam");
  const ref = useRef<HTMLDivElement | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const read = () => setAtEnd(box.scrollTop + box.clientHeight >= box.scrollHeight - 30);
    read();
    box.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(box);
    if (box.firstElementChild) ro?.observe(box.firstElementChild);
    return () => {
      box.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, []);
  const label = t(role === "text" ? "textPaneLabel" : "questionsPaneLabel");
  return (
    <section aria-label={label} className="relative min-h-0" style={style}>
      <div
        ref={ref}
        // Keyboard users scroll the pane with the arrow keys once it has the focus.
        tabIndex={0}
        role="region"
        aria-label={label}
        data-role={role === "text" ? "text-scroll" : "question-scroll"}
        className="reading-scroll absolute inset-0 overflow-y-auto p-[3px] pb-14 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal"
      >
        {children}
      </div>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-20 items-end justify-center bg-gradient-to-b from-transparent via-ex-bg/85 to-ex-bg pb-2 transition-opacity duration-200",
          atEnd && "opacity-0",
        )}
        data-role={role === "text" ? "scroll-hint" : "list-scroll-hint"}
      >
        <span className={cn(CUE, CARD_SHADOW)}>
          <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
          {t(role === "text" ? "scrollText" : "scrollAnswers")}
        </span>
      </div>
    </section>
  );
}
