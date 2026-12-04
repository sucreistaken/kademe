"use client";

import type { CandidateImage } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { ExamImage } from "./ExamImage";

/**
 * The pictures of a text (an official sign, a notice, a chart), in reading order, each in full and with its alt text.
 * They belong to the text, so they sit with it: in the reading pane under the title, in a task's source block or
 * under a recording's player. Fitted whole (a sign must not lose its edges), at most about half a window tall.
 */
export function StimulusImages({ sequence, images, className }: { sequence: number; images: CandidateImage[] | undefined; className?: string }) {
  if (!images?.length) return null;
  return (
    <div className={cn("flex flex-col gap-3", className)} data-role="stimulus-images">
      {images.map((im) => (
        <ExamImage key={im.slot} sequence={sequence} image={im} className="max-h-[min(420px,50dvh)] object-contain" />
      ))}
    </div>
  );
}
