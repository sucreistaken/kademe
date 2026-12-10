"use client";

import { Fragment } from "react";
import { PassageBody, imagesAboveText } from "@/components/candidate/exam/PassageBody";
import type { CandidateImage } from "@/lib/exam/safe";
import type { StimulusView } from "./set-model";

/**
 * A reading text as the candidate sees it (PassageBody: card headings, `###` cards, the Beispiel card), with the
 * picture of a card drawn inside that card and the others above the text. A client component because the picture
 * renderer is a function (it cannot cross from a server component); the pictures are the panel's signed URLs.
 */
export function TextStimulus({ s }: { s: StimulusView }) {
  const images: CandidateImage[] = s.pictures.map((p, i) => ({ slot: String(i), w: p.w, h: p.h, alt: p.alt, ...(p.card ? { card: p.card } : {}) }));
  const above = imagesAboveText(s.body, s.title, images) ?? [];
  const draw = (im: CandidateImage) => {
    const p = s.pictures[Number(im.slot)];
    // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, sized by the stored width and height
    return <img src={p.url} alt={p.alt} width={p.w} height={p.h} loading="lazy" className="h-auto max-h-[420px] w-auto max-w-full rounded-[8px] object-contain" />;
  };
  return (
    <>
      {above.length ? (
        <div className="flex flex-wrap gap-3">
          {above.map((im) => (
            <Fragment key={im.slot}>{draw(im)}</Fragment>
          ))}
        </div>
      ) : null}
      <PassageBody text={s.body} title={s.title} images={images} renderImage={draw} />
    </>
  );
}
