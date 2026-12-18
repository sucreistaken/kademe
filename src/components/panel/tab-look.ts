import { cn } from "@/lib/cn";

/**
 * A tab of a panel page: the current one is filled with ink, the exam's one look of a pick (OPTION_ON in exam-look.ts);
 * the others are plain words. A second row of tabs under the first ("sub") marks its current one with an ink edge
 * only, so two filled pills never compete.
 */
export function tabLook(on: boolean, level: "main" | "sub" = "main"): string {
  return cn(
    "inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-transparent whitespace-nowrap transition-colors motion-reduce:transition-none",
    level === "main" ? "min-h-9 px-3.5 py-1 text-[15px]" : "min-h-8 px-3 py-0.5 text-[14px]",
    !on && "text-ink-2 hover:bg-surface hover:text-ink",
    on && (level === "main" ? "bg-ink font-semibold text-white" : "border-ink bg-surface font-semibold text-ink"),
  );
}
