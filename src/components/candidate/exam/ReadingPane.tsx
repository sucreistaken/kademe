"use client";

import { PassageBody, type PassageMatch } from "@/components/candidate/exam/PassageBody";
import { NotesLayer } from "@/components/candidate/exam/notes/NotesLayer";
import { NotesToolbar } from "@/components/candidate/exam/notes/NotesToolbar";
import { useNotes, type NotesController } from "@/components/candidate/exam/notes/use-notes";
import type { CandidateImage } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";
import { StimulusImages } from "./StimulusImages";

/** The pane beside the questions: stays in view while the questions scroll, its own text scrolls inside it. */
const PANE =
  "rounded-[14px] border border-line bg-surface p-6 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem-var(--step-footer-space,112px)-var(--step-notice-space,0px))] lg:overflow-y-auto";

/** The note tools on top of the pane. lg:-top-6: inside the scrolling article a sticky child sticks within its padding, so top-0 would sit 24px low, over the title. */
function PaneToolbar({ notes }: { notes: NotesController }) {
  return notes.supported ? (
    <div className="sticky top-0 z-10 -mx-6 -mt-6 lg:-top-6 mb-3 border-b border-line bg-surface px-5 py-2">
      <NotesToolbar controller={notes} pen />
    </div>
  ) : null;
}

/**
 * The reading passage beside its questions: stays in view while the questions scroll. Carries the student's note tools.
 * `match`: the text-insertion item shown beside it, whose gaps are drawn in the text.
 * `images`: the pictures of the text (a sign, a notice), shown under the title in reading order; `sequence` names the
 * item they are asked for under (the image route serves them per served item).
 */
export function ReadingPane({
  title,
  text,
  token,
  sectionPosition,
  match,
  images,
  sequence,
}: {
  title: string;
  text: string;
  token: string;
  sectionPosition: number;
  match?: PassageMatch;
  images?: CandidateImage[];
  sequence?: number;
}) {
  const notes = useNotes(token, sectionPosition, title, text);
  return (
    <article className={PANE}>
      <PaneToolbar notes={notes} />
      {title ? <div lang="de" className="text-title-lg text-ink">{title}</div> : null}
      {sequence !== undefined ? <StimulusImages sequence={sequence} images={images} className="mt-3" /> : null}
      <NotesLayer controller={notes} pen>
        <PassageBody text={text} title={title} match={match} />
      </NotesLayer>
    </article>
  );
}

/**
 * One text of a Teil part page: its own small title, the questions it belongs to (`caption`, in the interface
 * language), its pictures (`sequence`: the first question under it, for the image route) and its matching item.
 */
export type ReadingText = {
  key: string;
  title: string;
  text: string;
  caption?: string;
  images?: CandidateImage[];
  sequence: number;
  match?: PassageMatch;
};

/**
 * Every text of a Teil part page in one pane, in order, each under its own small title (owner 2026-12-07: a part is
 * one context with its questions). One set of note tools covers all of them: the marks and strokes of the page are
 * kept under one key made from all its texts. The headings (caption, title, pictures) are left out of the text the
 * marks count in (`data-notes-skip`), so a mark never shifts with them.
 */
export function ReadingTexts({ texts, token, sectionPosition }: { texts: ReadingText[]; token: string; sectionPosition: number }) {
  const notes = useNotes(
    token,
    sectionPosition,
    texts.map((x) => x.title).join("\n"),
    texts.map((x) => x.text).join("\n\n"),
  );
  return (
    <article className={PANE} data-role="reading-texts">
      <PaneToolbar notes={notes} />
      <NotesLayer controller={notes} pen>
        {texts.map((x, i) => (
          <section key={x.key} className={cn(i > 0 && "mt-8 border-t border-line pt-6")}>
            <div data-notes-skip="">
              {x.caption ? <p className="text-overline uppercase text-muted">{x.caption}</p> : null}
              {x.title ? (
                // Not through cn: tailwind-merge reads text-title as a colour and would drop it for text-ink.
                <h3 lang="de" className={`text-title text-ink${x.caption ? " mt-1" : ""}`}>
                  {x.title}
                </h3>
              ) : null}
              <StimulusImages sequence={x.sequence} images={x.images} className="mt-3" />
            </div>
            <PassageBody text={x.text} title={x.title} match={x.match} />
          </section>
        ))}
      </NotesLayer>
    </article>
  );
}
