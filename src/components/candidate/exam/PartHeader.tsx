"use client";

import type { CandidatePart } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { Instruction } from "./item-parts";
import { partInstructionShown } from "./part-instruction";
import { PartLine } from "./PartLine";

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
   * A question screen's one line (owner 2026-12-15): the part's name as a pill, the instruction's task in one line and
   * a "?" that opens the full wording and its worked example (PartLine). Without it the whole instruction is printed
   * (a spoken dialogue's task).
   */
  inline?: boolean;
}) {
  const all: ReadonlyArray<{ instruction: string; prompt?: string }> = instructions ?? [{ instruction: part.instruction, prompt }];
  const shown = all.filter((x) => partInstructionShown(x, x.prompt));
  if (inline) {
    // One line plus its "?" never says a prompt's words twice in full, so it carries the instruction even when the
    // prompt under it repeats it (the item then leaves its own how-to out, `ownInstruction`).
    const said = all.map((x) => x.instruction.trim()).filter(Boolean);
    return <PartLine label={part.label} instruction={said.join("\n\n") || null} className={cn("mb-3", className)} />;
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
