"use client";

import { imagesAboveText, PassageBody, type PassageMatch } from "@/components/candidate/exam/PassageBody";
import { NotesLayer } from "@/components/candidate/exam/notes/NotesLayer";
import { NotesToolbar } from "@/components/candidate/exam/notes/NotesToolbar";
import { useNotes, type NotesController } from "@/components/candidate/exam/notes/use-notes";
import type { CandidateImage } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { PAPER } from "./exam-look";
import { StimulusImages } from "./StimulusImages";

/**
 * A reading text as a card: white on the cream ground (the 2026-12-14 look). On a question page outside a Teil part it
 * stands in the page's one scroll, its question beside it from lg (SplitRow) and under it below; `scroll-mt-20` keeps it
 * clear of the exam's top bar when the page brings it to the top (the back button). On a Teil reading page (approved
 * 2026-12-11, ReadingPartPage) it sits in the text pane, the one thing on that page that scrolls (`inPane`).
 */
const CARD = cn("scroll-mt-20 px-6 py-6 sm:px-8", PAPER);

/**
 * The note tools at the top of the text. They stick under the exam's top bar (`top-14`, the bar's h-14 at the same exam scale) while the text is in
 * view and leave with it, so the tools are at hand anywhere in a long text and never float over the questions. In the
 * text pane of a Teil reading page they stick to the pane's own top (`inPane`).
 */
function TextToolbar({ notes, inPane }: { notes: NotesController; inPane: boolean }) {
  return notes.supported ? (
    <div
      data-role="pane-toolbar"
      className={cn("sticky z-10 -mx-6 -mt-6 mb-3 rounded-t-[20px] border-b border-ex-line bg-white px-5 py-2 sm:-mx-8 sm:px-7", inPane ? "top-0" : "top-14")}
    >
      <NotesToolbar controller={notes} pen />
    </div>
  ) : null;
}

/**
 * One reading passage beside (or above) its questions. Carries the student's note tools (one set per text, its marks kept under
 * that text's own key).
 * `match`: the text-insertion item shown under it, whose gaps are drawn in the text.
 * `images`: the pictures of the text (a sign, a notice, a chart), in reading order: one whose `card` names a card of
 * the text is drawn inside that card, the others under the title; `sequence` names the item they are asked for under
 * (the image route serves them per served item).
 * `caption`: on a page of several texts, the text's number and the questions it belongs to ("Text 2 · Questions 3-4"),
 * in the interface language; the title then is a smaller heading under it.
 * `anchor`: the key the page's back button finds this text by (`data-back-anchor`, back-to-text.ts).
 * `inPane`: the text pane of a Teil reading page scrolls the text; the note tools stick to that pane's top.
 */
export function ReadingPane({
  title,
  text,
  token,
  sectionPosition,
  match,
  images,
  sequence,
  caption,
  anchor,
  inPane = false,
}: {
  title: string;
  text: string;
  token: string;
  sectionPosition: number;
  match?: PassageMatch;
  images?: CandidateImage[];
  sequence?: number;
  caption?: string;
  anchor?: string;
  inPane?: boolean;
}) {
  const notes = useNotes(token, sectionPosition, title, text);
  return (
    <article className={CARD} data-back-anchor={anchor} data-role="reading-text">
      <TextToolbar notes={notes} inPane={inPane} />
      {/* The text's name ("Text C") heads the card, its German title under it (2026-12-14 look). */}
      {caption ? <p className="font-exam-head text-[19px] font-semibold text-ex-ink">{caption}</p> : null}
      {title ? (
        caption ? (
          <h3 lang="de" className="mt-1 font-exam-head text-[1.2em] font-semibold leading-[1.3] text-ex-ink">
            {title}
          </h3>
        ) : (
          <div lang="de" className="font-exam-head text-[1.3em] font-semibold leading-[1.3] text-ex-ink">
            {title}
          </div>
        )
      ) : null}
      {sequence !== undefined ? <StimulusImages sequence={sequence} images={imagesAboveText(text, title, images)} className="mt-3" /> : null}
      <NotesLayer controller={notes} pen>
        <PassageBody text={text} title={title} match={match} images={images} sequence={sequence} examLook />
      </NotesLayer>
    </article>
  );
}
