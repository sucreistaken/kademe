"use client";

import { createContext, useContext, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n/candidate-client";
import type { CandidateImage } from "@/lib/exam/safe";
import { cn } from "@/lib/cn";

/**
 * Where exam pictures come from. ExamRunner provides the token and the
 * section position; an item adds its own sequence and the picture's slot. The
 * URL carries only those opaque numbers and slots, never a storage key.
 * The tutorial's demo stage has no token: it maps a slot to a static file.
 */
export type ImageSrc = { token: string; position: number } | { demo: (sequence: number, slot: string) => string };

export const ImageSrcContext = createContext<ImageSrc | null>(null);

export function imageUrl(src: ImageSrc, sequence: number, slot: string): string {
  if ("demo" in src) return src.demo(sequence, slot);
  return `/api/c/${encodeURIComponent(src.token)}/exam/image/${src.position}/${sequence}/${encodeURIComponent(slot)}`;
}

/** "Bild A" only repeats the letter the picture already wears; any other text is shown. */
export function pictureCaption(text: string): string | null {
  return /^Bild [A-Z]$/.test(text.trim()) ? null : text;
}

/**
 * One exam picture in a box of its own aspect ratio (nothing jumps while it
 * loads), on a neutral ground. If it cannot be loaded the alt text shows in
 * the box instead; the item is never broken by it.
 */
export function ExamImage({
  sequence,
  image,
  className,
  rounded = "rounded-[14px]",
  fill = false,
}: {
  sequence: number;
  image: CandidateImage;
  className?: string;
  rounded?: string;
  /** Fill a box of the caller's size, the whole picture shown (object-fit contain), instead of a box of its own ratio. */
  fill?: boolean;
}) {
  const src = useContext(ImageSrcContext);
  const [failed, setFailed] = useState(false);
  // The caller's classes come last, so its "object-contain" is not overridden by the default "object-cover" (that
  // override cut the top and bottom off a tall task picture, user 2026-12-15).
  const box = cn("relative block w-full overflow-hidden bg-cream", fill && "h-full", rounded);
  const style = fill ? undefined : { aspectRatio: `${image.w} / ${image.h}` };
  if (!src || failed) {
    return (
      <span lang="de" style={style} className={cn(box, "flex items-center justify-center p-3 text-center text-[13px] text-ink-2", className)}>
        {image.alt}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a private, authenticated route; next/image would proxy it
    <img
      src={imageUrl(src, sequence, image.slot)}
      alt={image.alt}
      lang="de"
      width={image.w}
      height={image.h}
      loading="eager"
      decoding="async"
      draggable={false}
      style={style}
      onError={() => setFailed(true)}
      className={cn(box, fill ? "h-full object-contain" : "h-auto object-cover", className)}
    />
  );
}

/**
 * Task pictures above a writing or speaking task card; two sit side by side. Each is shown whole (a scanned advert with
 * handwritten notes must not lose its edges) and a click opens it at full size (user 2026-12-15: "okunaklı yap").
 */
export function TaskImages({ sequence, images }: { sequence: number; images: CandidateImage[] | undefined }) {
  if (!images?.length) return null;
  return (
    <div className="mb-4 flex gap-3">
      {images.slice(0, 2).map((im) => (
        <div key={im.slot} className="min-w-0 flex-1">
          <ZoomableImage sequence={sequence} image={im} className="max-h-[min(460px,55dvh)] object-contain" />
        </div>
      ))}
    </div>
  );
}

/** A picture with a small "enlarge" button on its corner; a click anywhere on it opens it as large as the window allows. */
export function ZoomableImage({ sequence, image, className }: { sequence: number; image: CandidateImage; className?: string }) {
  const t = useT("exam");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("imageZoom")}
        title={t("imageZoom")}
        className="group relative block w-full cursor-zoom-in rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
        data-role="zoom-image"
      >
        <ExamImage sequence={sequence} image={image} className={className} />
        <span aria-hidden className="absolute end-2 top-2 grid size-8 place-items-center rounded-full border border-ex-line bg-white/95 text-ex-ink shadow-[0_1px_3px_#1d23291f] group-hover:border-ex-ink">
          <Maximize2 className="size-4" strokeWidth={2.25} />
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="exam-theme w-auto max-w-[min(1100px,94vw)] gap-0 rounded-[18px] border-ex-line bg-white p-3 sm:max-w-[min(1100px,94vw)]">
          <DialogTitle className="sr-only">{image.alt || t("imageZoom")}</DialogTitle>
          <ExamImage sequence={sequence} image={image} className="max-h-[86dvh] w-auto max-w-full object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}
