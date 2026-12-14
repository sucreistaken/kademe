"use client";

import type { CandidatePart } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { Instruction } from "./item-parts";
import { partInstructionShown } from "./part-instruction";

/**
 * The part of a Teil exam a question belongs to, above the question: the part's German name ("Lesen 2") and the
 * set's German instruction, as an official paper prints them over the part. Shown over every question of the part,
 * not only the first: a candidate can jump into the middle of a part from the progress strip. German in every
 * interface language (`lang="de"`), like the exam content. `prompt`: the item prompt drawn under the header; when it
 * already says the whole instruction, only the part's name is shown here (part-instruction.ts).
 */
export function PartHeader({
  part,
  prompt,
  instructions,
  className,
  inline = false,
}: {
  part: CandidatePart;
  prompt?: string;
  /**
   * The instructions to show instead of `part.instruction`, each with the prompt drawn under it. A Teil part page
   * passes none: each set's instruction stands above its own first question there (groups.ts `instructionsAbove`).
   */
  instructions?: ReadonlyArray<{ instruction: string; prompt: string }>;
  className?: string;
  /**
   * One row: the part's name as a pill and its instruction beside it, like the reading page's line (user 2026-12-15:
   * the two lines over a gap text took room the text needs).
   */
  inline?: boolean;
}) {
  const all: ReadonlyArray<{ instruction: string; prompt?: string }> = instructions ?? [{ instruction: part.instruction, prompt }];
  const shown = all.filter((x) => partInstructionShown(x, x.prompt));
  if (inline) {
    return (
      <div lang="de" className={cn("mb-3 flex items-start gap-3", className)} data-role="part-header">
        <span className="mt-px shrink-0 whitespace-nowrap rounded-full border border-ex-line bg-white px-3 py-0.5 font-exam-head text-[13.5px] font-semibold text-ex-ink">
          {part.label}
        </span>
        {shown.length ? (
          <div className="min-w-0 flex-1 whitespace-pre-line text-[16px] font-semibold leading-[26px] text-ex-soft" data-role="set-instruction">
            {shown.map((x) => x.instruction).join("\n")}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div lang="de" className={cn("mb-5 flex flex-col gap-2", className)} data-role="part-header">
      <p className="font-exam-head text-[15px] font-semibold text-ex-soft">{part.label}</p>
      {shown.map((x, i) => (
        <Instruction key={i} text={x.instruction} />
      ))}
    </div>
  );
}
