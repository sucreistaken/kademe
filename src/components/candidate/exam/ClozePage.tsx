"use client";

import { useEffect, useState, type ReactNode } from "react";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";
import { fillHeight } from "./split-layout";

const TOP_BAR_ATTR = "data-exam-top-bar";

/**
 * A multiple-choice cloze on its own page (user 2026-12-14: "with a dropdown the student does not understand what to
 * do"). Like the Teil reading page the page itself never scrolls: it fills the window between the bars (fillHeight), the
 * part's header stays put and the cloze below it (ClozeItem: the letter and its answer sheet) scrolls inside its panes.
 * A word bank uses the same page (WordBankItem: its letter, its box of words and, when it has one, its reading text).
 */
export function ClozePage({ header, answerId, children }: { header: ReactNode; answerId: string; children: ReactNode }) {
  const [topBar, setTopBar] = useState(EXAM_TOP_BAR_FALLBACK);

  // The page never scrolls: the window's own scroll is off while the cloze shows.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      html.style.overflow = before;
    };
  }, []);

  // The top bar's height (its proctor notices come and go).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(`[${TOP_BAR_ATTR}]`);
    if (!bar) return;
    const read = () => setTopBar(bar.getBoundingClientRect().height);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, []);

  return (
    <div data-role="cloze-page" className="flex min-h-[360px] w-full flex-col px-4 pt-4 sm:px-6 min-[1600px]:px-8" style={{ height: fillHeight(topBar) }}>
      <div className="flex-none">{header}</div>
      <div id={answerId} className="flex min-h-0 flex-1 flex-col pb-3">
        {children}
      </div>
    </div>
  );
}
