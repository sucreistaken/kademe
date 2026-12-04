"use client";

import type { CandidatePart } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { Instruction } from "./item-parts";

/**
 * The part of a Teil exam a question belongs to, above the question: the part's German name ("Lesen 2") and the
 * set's German instruction, as an official paper prints them over the part. Shown over every question of the part,
 * not only the first: a candidate can jump into the middle of a part from the progress strip. German in every
 * interface language (`lang="de"`), like the exam content.
 */
export function PartHeader({ part, className }: { part: CandidatePart; className?: string }) {
  return (
    <div lang="de" className={cn("mb-5 flex flex-col gap-2", className)} data-role="part-header">
      <p className="text-overline uppercase text-muted">{part.label}</p>
      {part.instruction.trim() ? <Instruction text={part.instruction} /> : null}
    </div>
  );
}
