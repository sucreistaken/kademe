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
export function PartHeader({ part, prompt, className }: { part: CandidatePart; prompt?: string; className?: string }) {
  return (
    <div lang="de" className={cn("mb-5 flex flex-col gap-2", className)} data-role="part-header">
      <p className="text-overline uppercase text-muted">{part.label}</p>
      {partInstructionShown(part, prompt) ? <Instruction text={part.instruction} /> : null}
    </div>
  );
}
