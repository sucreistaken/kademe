"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { ABOVE_FOOTER, FOOTER_SPACE_VAR, footerButtonState, footerSpace, NOTICE_SPACE_VAR, noticeSpace, type FooterAction } from "@/components/visual/footer-action";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { TeilChip } from "./exam-shell";

/** The prototype's `.go` (yellow, ink text) and `.sec` (outlined ink) pills. */
export const GO = "bg-ex-yellow text-ex-ink hover:bg-[#ffe04f]";
export const SEC = "border-[1.5px] border-ex-ink bg-white text-ex-ink hover:bg-ex-bg";
export const PILL =
  "inline-flex h-10 min-w-0 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 font-exam-head text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-default disabled:border-transparent disabled:bg-[#e6e2d8] disabled:text-[#59626a]";

function ActionPill({ action, look }: { action: FooterAction & { kind: "button" }; look: "go" | "sec" }) {
  const state = footerButtonState(action);
  // A waiting button is truly disabled (grey, its reason next to it). A working one stays focusable and filled
  // (aria-disabled), so the focus is still on it when the work ends or fails; a click then does nothing.
  return (
    <button
      type="button"
      id={action.id}
      data-slot="button"
      className={cn(
        PILL,
        look === "go" ? GO : SEC,
        "max-w-[280px] aria-disabled:cursor-wait",
        action.tone === "marked" && "bg-ex-ink text-white hover:bg-ex-ink",
        action.tone === "nudge" && "ring-4 ring-ex-yellow/45 ring-offset-1 ring-offset-white",
      )}
      disabled={state.mode === "waiting"}
      aria-disabled={state.mode === "busy" || undefined}
      aria-describedby={state.describedBy}
      aria-pressed={action.tone === "marked" ? true : undefined}
      aria-label={action.ariaLabel}
      title={action.ariaLabel ?? state.label}
      onClick={state.mode === "ready" ? action.onClick : undefined}
    >
      {state.mode === "busy" ? <Spinner aria-hidden="true" className="size-4" role={undefined} aria-label={undefined} /> : action.icon}
      <span className="truncate">{state.label}</span>
    </button>
  );
}

/**
 * One chip per Teil of the section (prototype `.tab`): its name and "answered/total", a white chip whose small count is yellow while a question of it is
 * not fully answered, blue once all are; the Teil on screen has the ink edge. A click goes to the Teil's first question.
 * Below lg only the current chip keeps its name.
 */
export function TeilChips({ chips, disabled, onJump }: { chips: TeilChip[]; disabled: boolean; onJump: (sequence: number) => void }) {
  const s = useT("examShell");
  return (
    <nav aria-label={s("partsLabel")} className="min-w-0">
      <ol className="flex items-center justify-center gap-2 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {chips.map((c) => {
          const done = c.total > 0 && c.answered === c.total;
          return (
            <li key={c.part} className="shrink-0">
              <button
                type="button"
                disabled={disabled}
                aria-current={c.current ? "step" : undefined}
                aria-label={s("chipLabel", { part: c.label, answered: c.answered, total: c.total })}
                title={s("chipLabel", { part: c.label, answered: c.answered, total: c.total })}
                onClick={() => onJump(c.first)}
                data-teil-chip={c.part}
                className={cn(
                  "inline-flex h-[34px] items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[15px] text-ex-ink hover:border-ex-ink disabled:cursor-not-allowed",
                  "border-ex-line bg-white",
                  c.current && "border-ex-ink font-semibold shadow-[0_0_0_1px_var(--color-ex-ink)]",
                )}
              >
                <span lang="de" className={cn(!c.current && "hidden lg:inline")}>
                  {c.label}
                </span>
                <span
                  aria-hidden
                  data-teil-count={done ? "done" : "open"}
                  className={cn("tnum inline-flex items-center gap-1 rounded-full px-2 text-[13px] font-semibold", done ? "bg-ex-done" : "bg-ex-empty")}
                >
                  {done ? <Check className="size-3" strokeWidth={3.5} /> : null}
                  {c.answered}/{c.total}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The exam's bottom bar (2026-12-14 redesign, prototype `.bottom`): white with a top edge, h-16 (64px times the exam scale). Back as an outlined
 * pill on the start side, then `lead` (the single question's Mark, or Skip in a one-way section); the middle holds
 * the Teil chips (or the number strip, or the question counter); on the end side what is saved, then the outlined
 * secondary and the yellow primary that names where it goes. Fixed to the window like the step footer it replaces
 * in the exam, it writes its measured room into --step-footer-space (and a notice's into --step-notice-space), so the
 * pages that fill the window under the top bar keep reading the same variables.
 */
export function ExamBottomBar({
  back,
  lead,
  middle,
  saved,
  secondary,
  primary,
  reason,
  notice,
  status,
  spacer = true,
}: {
  /**
   * false on a page that fills the window itself (a Teil reading or listening page, the writing page): its height
   * already ends at the bar, so the in-flow spacer would only push the document 24px past the window.
   */
  spacer?: boolean;
  back?: { label: string; onClick?: () => void; disabled?: boolean } | null;
  lead?: ReactNode;
  middle?: ReactNode;
  /** The visible "Saved" note beside the buttons. */
  saved?: string | null;
  secondary?: FooterAction | null;
  primary?: FooterAction | null;
  /** A short line beside the buttons (why the button waits, or a hint); the waiting reason wins. */
  reason?: string | null;
  /** Warnings drawn over the page just above the bar; they add no height to it. */
  notice?: ReactNode;
  /** What a screen reader hears politely (Saving / Saved); never drawn. */
  status?: string | null;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = bar.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const write = () => root.style.setProperty(FOOTER_SPACE_VAR, footerSpace(node.getBoundingClientRect().height));
    write();
    const observer = new ResizeObserver(write);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty(FOOTER_SPACE_VAR);
    };
  }, []);
  const [noticeNode, setNoticeNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!noticeNode || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const write = () => root.style.setProperty(NOTICE_SPACE_VAR, noticeSpace(noticeNode.getBoundingClientRect().height));
    write();
    const observer = new ResizeObserver(write);
    observer.observe(noticeNode);
    return () => {
      observer.disconnect();
      root.style.removeProperty(NOTICE_SPACE_VAR);
    };
  }, [noticeNode]);

  const buttons = [secondary, primary].flatMap((a) => (a && a.kind === "button" ? [{ id: a.id, ...footerButtonState(a) }] : []));
  const waiting = buttons.find((b) => b.reason);
  const working = buttons.find((b) => b.mode === "busy")?.label ?? null;
  const line = waiting?.reason ?? reason ?? null;
  return (
    <>
      {spacer ? <div aria-hidden="true" data-exam-footer-spacer="" style={{ height: notice ? ABOVE_FOOTER : `var(${FOOTER_SPACE_VAR}, 112px)` }} /> : null}
      <div ref={bar} data-step-footer data-exam-bottom-bar="" className="fixed inset-x-0 bottom-0 z-30">
        {notice ? (
          <div ref={setNoticeNode} data-step-footer-notice className="pointer-events-none absolute inset-x-0 bottom-full">
            <div className="mx-auto flex max-w-[1280px] flex-col items-center gap-2 px-4 pb-3 sm:px-7 [&>*]:pointer-events-auto">{notice}</div>
          </div>
        ) : null}
        <div className="flex h-16 items-center gap-3 border-t border-[#e4e0d6] bg-white px-4 text-[16px] text-ex-ink sm:gap-4 sm:px-6 min-[1600px]:px-8">
          {back ? (
            <button type="button" disabled={back.disabled} onClick={back.onClick} className={cn(PILL, SEC, "px-4")}>
              <ChevronLeft className="size-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden />
              {back.label}
            </button>
          ) : null}
          {lead}
          <div className="flex min-w-0 flex-1 justify-center">{middle}</div>
          {line ? (
            <p id={waiting ? `${waiting.id}-why` : undefined} className="hidden max-w-[280px] truncate text-[14px] text-ex-soft md:block" title={line}>
              {line}
            </p>
          ) : saved ? (
            <span className="hidden whitespace-nowrap text-[15px] text-ex-teal md:inline">{saved}</span>
          ) : null}
          {secondary && secondary.kind === "button" ? <ActionPill action={secondary} look="sec" /> : null}
          {primary && primary.kind === "button" ? <ActionPill action={primary} look="go" /> : null}
        </div>
        <div aria-live="polite" className="sr-only">
          {status ? <p>{status}</p> : null}
          {working ? <p>{working}</p> : null}
        </div>
      </div>
    </>
  );
}
