import type { KeyboardEvent } from "react";

/** Pieces shared by the item renderers. */

export function Instruction({ text }: { text: string }) {
  return <p className="whitespace-pre-line border-s-[3px] border-brand ps-3 text-[16px] leading-[1.55] text-ink">{text}</p>;
}

/**
 * Arrow keys, Home and End move through one radio group and pick, the way
 * native radio buttons do. Only the picked radio (or the first) is a tab stop.
 */
export function radioKeys(e: KeyboardEvent<HTMLButtonElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key] ?? 0;
  if (!step && e.key !== "Home" && e.key !== "End") return;
  const group = e.currentTarget.closest('[role="radiogroup"]');
  const radios = [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)') ?? [])];
  const at = radios.indexOf(e.currentTarget);
  if (at < 0) return;
  e.preventDefault();
  const next =
    e.key === "Home" ? radios[0] : e.key === "End" ? radios[radios.length - 1] : radios[(at + step + radios.length) % radios.length];
  next.focus();
  next.click();
}

/**
 * Task screen (writing, speaking): one column on every width, the task first
 * and the answer controls under it, and nothing that scrolls on its own (owner
 * 2026-12-10: "one page, one scroll"; the two columns of before each scrolled
 * inside a window-high frame). The page's back button (BackToText) brings the
 * task back into view from the answer and returns: the task column is its text
 * (`TASK_BACK_ANCHOR`), the answer column the place it comes back to
 * (`taskBackFor`).
 */
export const TASK_SPLIT = "flex flex-col";
export const TASK_LEFT = "scroll-mt-20";
export const TASK_RIGHT = "mt-6 flex flex-col";

/** Marks a task column as the text of the page's back button (back-to-text.ts); the exam's own screens only. */
export const TASK_BACK_ANCHOR = { "data-back-anchor": "task", "data-back-kind": "task" } as const;

/** Marks a task's answer column as the place the back button returns to. */
export const taskBackFor = (sequence: number) => ({ id: `task-${sequence}-answer`, "data-back-for": "task" }) as const;
