"use client";

import { createContext, useContext, useRef, useState } from "react";
import { PlayCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { useScreenLang } from "./exam-language";
import { instructionLine } from "./instruction-line";

/*
 * The part's line over a question screen (owner 2026-12-15: "keep the explanations as short as possible or down to one
 * line; for details and the example the student can watch the introduction video again via a ? sign"): the part's
 * name as a pill, the instruction's task in one line that never wraps (an ellipsis when the window is narrow, the
 * whole wording in its tooltip), and a small round "?". The "?" opens a popover under it with the full instruction as
 * written (line breaks kept), its worked example under a small "Beispiel" label, and one button that replays the
 * section's how-it-works video (the top bar's "Hilfe"). The worked example is shown nowhere else on a question screen.
 * Escape, an outside click or the button close it; the focus goes back to the "?" (Radix). The instruction is German
 * exam content (`lang="de"`); the help's own words come from the screen's language (German on a question screen).
 */

/** Replays the section's how-it-works video; given by the exam screen (ExamRunner), absent elsewhere (the panel, tests). */
export const PartHelp = createContext<(() => void) | null>(null);

/** The Teil pill: the part's German name. */
const PART_PILL =
  "shrink-0 whitespace-nowrap rounded-full border border-ex-line bg-white px-3 py-0.5 font-exam-head text-[13.5px] font-semibold text-ex-ink";

export function PartLine({
  label,
  instruction,
  compact = false,
  className,
  dataRole = "part-header",
}: {
  /** The part's German name ("Lesen 2"); null leaves the pill out (a second set's instruction on the same page). */
  label: string | null;
  /** The instruction as stored, worked example and all; null or "" for none. */
  instruction: string | null;
  /** The smaller type of the card row in the top bar. */
  compact?: boolean;
  className?: string;
  /** The line's `data-role`, kept from the markup it replaces. */
  dataRole?: string;
}) {
  const t = useT("partHelp");
  const screen = useScreenLang();
  const openTutorial = useContext(PartHelp);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement | null>(null);
  const { short, full, example, material } = instructionLine(instruction);
  const help = !!full || !!example || !!openTutorial;
  if (!label && !short && !help) return null;
  const line = (
    <div lang="de" className={cn("flex min-w-0 items-center gap-2.5", !material && className)} data-role={material ? undefined : dataRole}>
      {label ? <span className={PART_PILL}>{label}</span> : null}
      {short ? (
        <p
          title={full || undefined}
          className={cn(
            "min-w-0 truncate font-semibold text-ex-soft",
            compact ? "text-[14.5px] leading-[21px]" : "text-[16px] leading-[26px]",
          )}
          data-role="set-instruction"
        >
          {short}
        </p>
      ) : null}
      {help ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              lang={screen.lang}
              aria-label={t("helpLabel")}
              title={t("helpLabel")}
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ex-ink bg-transparent font-exam-head text-[14px] font-semibold leading-none text-ex-ink transition-colors hover:bg-ex-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal aria-expanded:bg-ex-ink aria-expanded:text-white"
              data-role="part-help"
            >
              ?
            </button>
          </PopoverTrigger>
          <PopoverContent
            ref={panel}
            tabIndex={-1}
            // The panel itself takes the focus, so a screen reader reads the instruction first, not the video button.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              panel.current?.focus();
            }}
            // A portal under <body>: the screen's language and direction (German on a question screen), not <html>'s.
            lang={screen.lang}
            dir={screen.dir}
            align="start"
            sideOffset={8}
            // The exam's header and bottom bar stay uncovered.
            collisionPadding={{ top: 72, bottom: 84, left: 12, right: 12 }}
            aria-label={t("helpLabel")}
            className="max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[min(32rem,var(--radix-popover-content-available-width))] gap-3 overflow-y-auto overscroll-contain rounded-[18px] border-2 border-ex-ink bg-white p-4 font-exam-body text-ex-ink shadow-[0_14px_34px_#1d232938] outline-none ring-0"
            data-role="part-help-panel"
          >
            <PartHelpBody
              label={label}
              full={full}
              example={example}
              onVideo={
                openTutorial
                  ? () => {
                      setOpen(false);
                      // After the popover has given the focus back to the "?", so the video's dialog returns it there too.
                      requestAnimationFrame(() => openTutorial());
                    }
                  : null
              }
            />
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
  if (!material) return line;
  // Content the student answers from (terms written up before a lecture, a brochure's parts): always on screen in full,
  // in its own small box under the line that scrolls inside when it is long.
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-role={dataRole}>
      {line}
      <div
        lang="de"
        className="reading-scroll max-h-[28dvh] overflow-y-auto whitespace-pre-line rounded-[12px] border border-ex-line bg-white px-3.5 py-2 text-[14.5px] leading-[1.45] text-ex-ink"
        data-role="part-material"
      >
        {material}
      </div>
    </div>
  );
}

/** What the "?" opens: the part's name, its whole instruction, its worked example and the video button. */
export function PartHelpBody({ label, full, example, onVideo }: { label: string | null; full: string; example: string | null; onVideo: (() => void) | null }) {
  const t = useT("partHelp");
  return (
    <>
      {label ? (
        <p lang="de" className="font-exam-head text-[15px] font-semibold">
          {label}
        </p>
      ) : null}
      {full ? (
        <p lang="de" className="whitespace-pre-line text-[15.5px] leading-[1.5]" data-role="help-instruction">
          {full}
        </p>
      ) : null}
      {example ? (
        <div className="flex flex-col items-start gap-1.5" data-role="help-example">
          <span className="rounded-full bg-ex-line px-2.5 py-0.5 text-[12.5px] font-semibold uppercase tracking-[0.06em]">{t("example")}</span>
          <p lang="de" className="whitespace-pre-line text-[15px] leading-[1.5] text-ex-soft">
            {example}
          </p>
        </div>
      ) : null}
      {onVideo ? (
        <button
          type="button"
          onClick={onVideo}
          className="inline-flex items-center gap-2 self-start rounded-full border-[1.5px] border-ex-ink bg-white px-4 py-1.5 font-exam-head text-[15px] font-semibold text-ex-ink transition-colors hover:bg-ex-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
          data-role="help-video"
        >
          <PlayCircle aria-hidden className="size-4.5" strokeWidth={2.25} />
          {t("watchVideo")}
        </button>
      ) : null}
    </>
  );
}
