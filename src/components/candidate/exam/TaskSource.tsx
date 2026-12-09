"use client";

import type { CandidateItem } from "@/lib/exam/safe";
import { useT } from "@/i18n/candidate-client";
import { imagesAboveText, PassageBody } from "./PassageBody";
import { StimulusImages } from "./StimulusImages";

/**
 * The text a writing or speaking task works from (a Teil source: an article to sum up, a notice to answer), in the
 * task's own column under the task card, with its pictures. It scrolls with the task column, so the answer field on
 * the other side stays in view. A recording as the source is drawn by the speaking task itself (its player comes
 * before the preparation time).
 */
export function TaskSourceText({ item }: { item: CandidateItem }) {
  const te = useT("teilExam");
  const s = item.stimulus;
  if (s?.kind !== "READING") return null;
  return (
    <section aria-label={te("sourceText")} className="mt-5 rounded-[14px] border border-line bg-surface p-5" data-role="task-source">
      <p className="text-overline uppercase text-muted">{te("sourceText")}</p>
      {s.title.trim() ? (
        <h3 lang="de" className="mt-1 text-title text-ink">
          {s.title}
        </h3>
      ) : null}
      <StimulusImages sequence={item.sequence} images={imagesAboveText(s.text, s.title, s.images)} className="mt-3" />
      <PassageBody text={s.text} title={s.title} images={s.images} sequence={item.sequence} />
    </section>
  );
}
