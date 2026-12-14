"use client";

import { useEffect, useReducer, useRef, useState, type RefObject } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { ABOVE_FOOTER, FOOTER_SPACE_VAR } from "@/components/visual/footer-action";
import { backButton, backReduce, textOutOfView, workingText, type Span } from "./back-to-text";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";

/** The exam's sticky top bar until it is measured: the dark bar at the exam scale and its 1px border (the item cards under it add to it). */
const TOP_BAR = EXAM_TOP_BAR_FALLBACK;

const spanOf = (el: Element): Span => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom };
};

/** The stretch of the window the page shows: below the top bar, above the bottom bar (its measured room). */
function viewSpan(): Span {
  const footer = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(FOOTER_SPACE_VAR)) || 112;
  const bar = document.querySelector<HTMLElement>("[data-exam-top-bar]");
  return { top: bar ? bar.getBoundingClientRect().bottom : TOP_BAR, bottom: window.innerHeight - footer };
}

const anchorIn = (root: HTMLElement | null, key: string) =>
  root ? ([...root.querySelectorAll<HTMLElement>("[data-back-anchor]")].find((el) => el.dataset.backAnchor === key) ?? null) : null;

const behavior = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

type Out = { text: string; task: boolean } | null;

/**
 * The floating "back" button of a page in one scroll (back-to-text.ts has the rules): in the start corner just above the
 * bottom bar (the camera picture has the end corner), outlined, never the screen's filled button. "Back to the text"
 * brings the top of the text of the question the candidate works on into view; then it reads "Back to the question"
 * and returns to the exact place they left, focus staying on it. Hidden whenever it is not needed. `view`: the screen
 * it belongs to; a new one starts over. `root`: the page's content (a tutorial demo drawn over it is not the page).
 */
export function BackToText({ view, root }: { view: string; root: RefObject<HTMLElement | null> }) {
  const t = useT("exam");
  const [state, dispatch] = useReducer(backReduce, { mode: "auto" });
  const [out, setOut] = useState<Out>(null);
  /** The question last touched (its element id), and whether the text went to was a writing or speaking task. */
  const touched = useRef<string | null>(null);
  const [wentToTask, setWentToTask] = useState(false);

  useEffect(() => {
    dispatch({ type: "reset" });
    touched.current = null;
  }, [view]);

  useEffect(() => {
    const touch = (e: Event) => {
      const q = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-back-for]") : null;
      if (q?.id && root.current?.contains(q)) touched.current = q.id;
    };
    document.addEventListener("focusin", touch);
    document.addEventListener("pointerdown", touch);
    return () => {
      document.removeEventListener("focusin", touch);
      document.removeEventListener("pointerdown", touch);
    };
  }, [root]);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const page = root.current;
      const v = viewSpan();
      const questions = [...(page?.querySelectorAll<HTMLElement>("[data-back-for]") ?? [])].map((el) => ({ id: el.id, text: el.dataset.backFor ?? "", box: spanOf(el) }));
      const key = workingText(questions, touched.current, v);
      const anchor = key !== null ? anchorIn(page, key) : null;
      const next: Out = key !== null && anchor && textOutOfView(spanOf(anchor), v) ? { text: key, task: anchor.dataset.backKind === "task" } : null;
      setOut((prev) => (prev?.text === next?.text && prev?.task === next?.task ? prev : next));
      dispatch({ type: "scrolled", y: window.scrollY });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // The page can change height without a scroll (a picture loads, an answer grows): measure again then too.
    const grow = typeof ResizeObserver === "undefined" || !root.current ? null : new ResizeObserver(schedule);
    if (grow && root.current) grow.observe(root.current);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      grow?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [view, root]);

  const shown = backButton(state, out !== null);
  if (!shown) return null;
  const toText = shown === "text";
  const label = toText ? (out?.task ? t("backToTask") : t("backToText")) : wentToTask ? t("backToAnswer") : t("backToQuestion");

  function go() {
    if (toText) {
      const anchor = out ? anchorIn(root.current, out.text) : null;
      if (!anchor || !out) return;
      setWentToTask(out.task);
      dispatch({ type: "toText", y: window.scrollY, text: out.text });
      anchor.scrollIntoView({ block: "start", behavior: behavior() });
    } else if (state.mode === "return") {
      window.scrollTo({ top: state.y, behavior: behavior() });
      dispatch({ type: "returned" });
    }
  }

  return (
    <button
      type="button"
      onClick={go}
      data-role="back-to-text"
      style={{ bottom: `calc(${ABOVE_FOOTER} + 4px)` }}
      className="fixed start-4 z-30 inline-flex h-10 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border-[1.5px] border-ex-ink bg-white px-[19px] font-exam-head text-[15px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f] transition-colors hover:bg-ex-bg"
    >
      {toText ? <ArrowUp aria-hidden className="size-4 shrink-0" strokeWidth={2.5} /> : <ArrowDown aria-hidden className="size-4 shrink-0" strokeWidth={2.5} />}
      <span className="truncate">{label}</span>
    </button>
  );
}
