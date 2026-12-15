"use client";

import { imagesAboveText, PassageBody, type PassageMatch } from "@/components/candidate/exam/PassageBody";
import { NotesLayer } from "@/components/candidate/exam/notes/NotesLayer";
import { NotesToolbar } from "@/components/candidate/exam/notes/NotesToolbar";
import { useNotes, type NotesController } from "@/components/candidate/exam/notes/use-notes";
import type { CandidateImage } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { passageBlocks } from "@/lib/exam/passage-blocks";
import { PAPER } from "./exam-look";
import { genericTitle } from "./stimulus-title";
import { StimulusImages } from "./StimulusImages";

/**
 * A reading text as a card: white on the cream ground (the 2026-12-14 look). On a question page outside a Teil part it
 * stands in the page's one scroll, its question beside it from lg (SplitRow) and under it below; `scroll-mt-20` keeps it
 * clear of the exam's top bar when the page brings it to the top (the back button). On a Teil reading page (approved
 * 2026-12-11, ReadingPartPage) it sits in the text pane, the one thing on that page that scrolls (`inPane`).
 */
const PAPER_TEXT = cn("px-6 py-6 sm:px-8", PAPER);
const CARD = cn("scroll-mt-20", PAPER_TEXT);

/**
 * The note tools at the top of the text. They stick under the exam's top bar (`top-14`, the bar's h-14 at the same exam scale) while the text is in
 * view and leave with it, so the tools are at hand anywhere in a long text and never float over the questions. In the
 * text pane of a Teil reading page they are a slim row on the page ground above the text (no card of their own, UX
 * review 2026-12-14), sticking to the pane's own top (`inPane`).
 */
function TextToolbar({ notes, inPane }: { notes: NotesController; inPane: boolean }) {
  return notes.supported ? (
    <div
      data-role="pane-toolbar"
      className={cn(
        "sticky z-10",
        inPane ? "top-0 mb-2 border-b border-ex-line bg-ex-bg py-1.5" : "top-14 -mx-6 -mt-6 mb-3 rounded-t-[20px] border-b border-ex-line bg-white px-5 py-2 sm:-mx-8 sm:px-7",
      )}
    >
      <NotesToolbar controller={notes} pen />
    </div>
  ) : null;
}

/**
 * A text made only of cards (Text 1 ... Text 5, adverts, a worked example): in the text pane its cards stand straight on
 * the cream ground with no white card around them (UX review 2026-12-14: no card in a card in a card).
 */
export function cardsOnly(text: string, title: string): boolean {
  const blocks = passageBlocks(text, title);
  return blocks.some((b) => b.kind === "card") && blocks.every((b) => b.kind !== "text");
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
 * `verdict`: the true/false item asked about the text; when its statements each name a card of the text they are
 * answered in the heads of those cards (PassageBody). `oneLineHead`: the caption and the title on one line ("Text A ·
 * Leserbriefe"), for that page whose text takes the room.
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
  verdict,
  oneLineHead = false,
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
  verdict?: PassageMatch;
  oneLineHead?: boolean;
}) {
  const notes = useNotes(token, sectionPosition, title, text);
  // "Texte", "Lesetext": a title that names nothing is not shown (the notes still key on the stored title).
  const heading = genericTitle(title) ? "" : title;
  const headed = !!caption || !!heading;
  const above = sequence !== undefined ? imagesAboveText(text, title, images) : undefined;
  const flat = inPane && cardsOnly(text, title);
  const body = (
    <>
      {/* The text's name ("Text C") heads the card, its German title under it (2026-12-14 look). */}
      {caption && heading && oneLineHead ? (
        <p className="font-exam-head text-[19px] font-semibold text-ex-ink" data-role="text-head">
          {caption}
          <span aria-hidden className="px-2 text-ex-soft">
            ·
          </span>
          <span lang="de">{heading}</span>
        </p>
      ) : caption ? (
        <p className="font-exam-head text-[19px] font-semibold text-ex-ink">{caption}</p>
      ) : null}
      {heading && !(caption && oneLineHead) ? (
        caption ? (
          <h3 lang="de" className="mt-1 font-exam-head text-[1.2em] font-semibold leading-[1.3] text-ex-ink">
            {heading}
          </h3>
        ) : (
          <div lang="de" className="font-exam-head text-[1.3em] font-semibold leading-[1.3] text-ex-ink">
            {heading}
          </div>
        )
      ) : null}
      {sequence !== undefined ? <StimulusImages sequence={sequence} images={above} className={headed ? "mt-3" : undefined} /> : null}
      <NotesLayer controller={notes} pen>
        {/* A question screen: no worked example in the text (owner 2026-12-15); the part line's "?" shows the instruction's. */}
        <PassageBody text={text} title={title} match={match} verdict={verdict} images={images} sequence={sequence} examLook unheaded={!headed && !above?.length} noExample />
      </NotesLayer>
    </>
  );
  if (!inPane) {
    return (
      <article className={CARD} data-back-anchor={anchor} data-role="reading-text">
        <TextToolbar notes={notes} inPane={false} />
        {body}
      </article>
    );
  }
  // The text pane: the note tools as a row above the text, then the text as a white card, or its cards on the ground.
  return (
    <article className="scroll-mt-20" data-back-anchor={anchor} data-role="reading-text" data-flat={flat ? "" : undefined}>
      <TextToolbar notes={notes} inPane />
      <div className={flat ? undefined : PAPER_TEXT}>{body}</div>
    </article>
  );
}
