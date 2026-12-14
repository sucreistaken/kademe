"use client";

import { useState } from "react";
import { ChevronDown, Eraser, Pencil, PenLine, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/candidate-client";
import { NotesLayer } from "@/components/candidate/exam/notes/NotesLayer";
import { MAX_TEXT } from "@/components/candidate/exam/notes/notes-model";
import { useNotes } from "@/components/candidate/exam/notes/use-notes";
import { UmlautBar, insertAt } from "@/components/candidate/exam/umlaut-bar";

const BUTTON =
  "flex size-8 items-center justify-center rounded-full border border-transparent text-ex-soft hover:bg-ex-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ex-teal aria-pressed:border-ex-ink aria-pressed:bg-ex-bg aria-pressed:text-ex-ink";
const MODE =
  "h-7 rounded-full px-3 text-[14px] font-semibold text-ex-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ex-teal aria-pressed:bg-ex-ink aria-pressed:text-white";

export type PadMode = "type" | "draw";

/**
 * A small notes pad: typed notes (default) or pen drawing. Stays in this browser
 * tab; never graded. `collapsible` adds a header toggle (used on the speaking
 * screen, where space is tight); the notes are kept while it is folded.
 * `defaultOpen={false}` starts it folded so the first screen fits without scrolling.
 * `fill`: the pad takes the height its parent gives it (the end column of a listening page), the box growing with it.
 * `plain` (the listening page, prototype 2026-12-14 `.lis label.nt`): only a "Your notes" label, one typed box filling
 * the room and a small "not graded" line, on the page ground; no card, no Draw mode, no umlaut keys, no clear button.
 */
export function ScratchPad({
  token,
  sectionPosition,
  padKey,
  collapsible = false,
  defaultOpen = true,
  initialMode = "type",
  className,
  fill = false,
  plain = false,
}: {
  token: string;
  sectionPosition: number;
  padKey: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  initialMode?: PadMode;
  className?: string;
  fill?: boolean;
  plain?: boolean;
}) {
  const t = useNotes(token, sectionPosition, "pad", padKey);
  const n = useT("notes");
  const { tool, setTool, clear, undo, canUndo, data, setData } = t;
  const [mode, setModeState] = useState<PadMode>(initialMode);
  const [open, setOpen] = useState(defaultOpen);
  const [textEl, setTextEl] = useState<HTMLTextAreaElement | null>(null);
  const text = data.text ?? "";

  const setMode = (next: PadMode) => {
    setModeState(next);
    // Typing never leaves the pen armed over the textarea; drawing starts with the pen in hand.
    setTool(next === "draw" ? "pen" : "none");
  };
  const setText = (value: string) => setData((prev) => ({ ...prev, text: value || undefined }));

  if (plain) {
    return (
      <section aria-label={n("pad")} className={cn("flex flex-col gap-1.5 font-exam-body text-ex-ink", className)} data-role="notes-plain">
        <label className="flex min-h-0 flex-1 flex-col gap-1.5 font-exam-head text-[16px] font-semibold">
          {n("pad")}
          <textarea
            lang="de"
            value={text}
            maxLength={MAX_TEXT}
            onChange={(e) => setText(e.target.value)}
            className="min-h-[90px] w-full flex-1 resize-none rounded-[16px] border border-[#b9ab78] bg-white px-4 py-3 font-exam-body text-[17px] font-normal leading-[1.6] text-ex-ink focus:border-ex-ink focus:outline-none"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            autoComplete="off"
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
          />
        </label>
        <p className="text-[14px] text-ex-soft">{n("padNotGraded")}</p>
      </section>
    );
  }

  return (
    <section aria-label={n("pad")} className={cn("mt-4 rounded-[20px] bg-white p-4 font-exam-body text-ex-ink shadow-[0_1px_3px_#1d23291f]", fill && "flex flex-col", className)}>
      <div className="flex flex-wrap items-center gap-1">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="me-2 flex items-center gap-1 font-exam-head text-[16px] font-semibold text-ex-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ex-teal"
          >
            <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90 rtl:rotate-90")} aria-hidden="true" />
            <Pencil className="size-3.5" aria-hidden="true" />
            {n("pad")}
          </button>
        ) : (
          <span className="me-2 font-exam-head text-[16px] font-semibold text-ex-ink">{n("pad")}</span>
        )}
        {open ? (
          <>
            <div role="group" aria-label={n("modeLabel")} className="me-1 ms-auto flex rounded-full bg-ex-bg p-0.5">
              <button type="button" aria-pressed={mode === "type"} onClick={() => setMode("type")} className={MODE}>
                {n("modeType")}
              </button>
              <button type="button" aria-pressed={mode === "draw"} onClick={() => setMode("draw")} className={MODE}>
                {n("modeDraw")}
              </button>
            </div>
            {mode === "draw" ? (
              <>
                <button type="button" title={n("pen")} aria-label={n("pen")} aria-pressed={tool === "pen"} onClick={() => setTool(tool === "pen" ? "none" : "pen")} className={BUTTON}>
                  <PenLine className="size-4" aria-hidden="true" />
                </button>
                <button type="button" title={n("eraser")} aria-label={n("eraser")} aria-pressed={tool === "eraser"} onClick={() => setTool(tool === "eraser" ? "none" : "eraser")} className={BUTTON}>
                  <Eraser className="size-4" aria-hidden="true" />
                </button>
              </>
            ) : null}
            <button type="button" title={n("clear")} aria-label={n("clear")} onClick={() => clear(mode === "draw" ? "strokes" : "text")} className={BUTTON}>
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
            {canUndo ? (
              <span role="status" className="ms-1 flex items-center gap-2 text-[14px] text-ex-soft">
                {n("cleared")}
                <button type="button" onClick={undo} className="font-semibold text-ex-teal underline underline-offset-2">
                  {n("undo")}
                </button>
              </span>
            ) : null}
          </>
        ) : null}
      </div>
      {open ? (
        <div className={cn("mt-2", fill && "flex min-h-0 flex-1 flex-col")}>
          {mode === "type" ? (
            <>
              <textarea
                ref={setTextEl}
                lang="de"
                aria-label={n("pad")}
                placeholder={n("textPlaceholder")}
                value={text}
                maxLength={MAX_TEXT}
                rows={5}
                onChange={(e) => setText(e.target.value)}
                className={cn(fill ? "min-h-[72px] flex-1" : "h-[150px]", "w-full resize-none rounded-[16px] border border-[#b9ab78] bg-white px-4 py-3 text-[16px] leading-[1.6] text-ex-ink focus:border-ex-ink focus:outline-none")}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                autoComplete="off"
                data-gramm="false"
                data-gramm_editor="false"
                data-enable-grammarly="false"
              />
              <UmlautBar onInsert={(ch) => setText(insertAt(textEl, ch, text))} />
            </>
          ) : (
            <NotesLayer controller={t} pen marks={false} className={cn(fill ? "min-h-[110px] flex-1" : "h-[180px]", "w-full rounded-[16px] border border-[#b9ab78] bg-white")}>
              {null}
            </NotesLayer>
          )}
          <p className={cn("mt-2 text-ex-soft", fill ? "text-[12.5px] leading-snug" : "text-[14px]")}>{n("padHint")}</p>
        </div>
      ) : null}
    </section>
  );
}
