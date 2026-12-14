"use client";

import { Check } from "lucide-react";
import { Mascot, type MascotPose } from "@/components/visual/mascot";
import type { SectionKey } from "@/components/visual/section-look";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";

/** Which headline the left half carries; it also decides the mascot (see cheerPose). */
export type CheerKind = "start" | "first" | "more" | "none";

/**
 * Nothing finished yet: a welcome on the very first section ("start"), or no
 * headline at all when an earlier section was skipped. Otherwise the cheer.
 */
export function cheerKind(done: number, position: number): CheerKind {
  if (done === 0) return position === 1 ? "start" : "none";
  return done === 1 ? "first" : "more";
}

/** The intro of section 1 waves, later intros (something finished) celebrate, a skipped-first intro has no mascot. */
export function cheerPose(kind: CheerKind): MascotPose | null {
  if (kind === "start") return "wave";
  return kind === "none" ? null : "celebrate";
}

/**
 * One row per section of the exam: a dot (finished blue with a tick, the current one yellow, the rest white), the
 * section's name and, on the right, "Done" or its length. Shared by the section intro and the closing screen; it says
 * which sections are finished, never how any answer went.
 */
export function SectionRows({
  sections,
  current,
}: {
  sections: Array<{ section: SectionKey; done: boolean; minutes?: number }>;
  current?: SectionKey;
}) {
  const sec = useT("section");
  const v = useT("visual");
  const t = useT("exam");
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {sections.map((s) => {
        const isCurrent = s.section === current && !s.done;
        return (
          <li
            key={s.section}
            aria-current={isCurrent ? "step" : undefined}
            className="flex items-center gap-4 border-b border-ex-line py-3 [@media(max-height:760px)]:py-2 text-[18px] [@media(max-height:760px)]:text-[17px] leading-[1.3] text-ex-ink last:border-b-0"
          >
            <span
              aria-hidden
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full rounded-ee-none border-[1.5px]",
                s.done ? "border-ex-done-line bg-ex-done-line text-ex-ink" : isCurrent ? "border-ex-yellow bg-ex-yellow" : "border-ex-soft/60 bg-white",
              )}
            >
              {s.done ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
            </span>
            <span className={cn("min-w-0 flex-1", isCurrent && "font-semibold")}>{sec(s.section)}</span>
            <span className="tnum shrink-0 text-[16px] font-normal text-ex-soft">
              {s.done ? v("rowDone") : s.minutes !== undefined ? t("minutes", { n: s.minutes }) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The left half of every section's intro, on the cream ground: a big heading, one line, and the section rows. On the
 * intro of section 1 the heading welcomes and the mascot waves; once at least one section is done the heading says the
 * answers are saved, the mascot celebrates and the line encourages. It cheers finishing, never a score: nothing here
 * says how any answer went. Never rendered on a question screen.
 */
export function SectionCheer({
  sections,
  current,
  position,
}: {
  sections: Array<{ section: SectionKey; done: boolean; minutes: number }>;
  current: SectionKey;
  position: number;
}) {
  const t = useT("mascot");
  const f = useT("examFlow");
  const sec = useT("section");
  const done = sections.filter((s) => s.done).length;
  const kind = cheerKind(done, position);
  const pose = cheerPose(kind);
  const total = sections.reduce((sum, s) => sum + s.minutes, 0);
  const line = kind === "start" ? t("startFirst", { section: sec(current) }) : kind === "first" ? t("cheerFirst") : kind === "more" ? t("cheerMore") : null;
  return (
    <div className="flex flex-col">
      {pose === "wave" ? <Mascot pose="wave" size="small" className="mb-4 [@media(max-height:760px)]:mb-2 [@media(max-height:760px)]:w-12" /> : pose ? <Mascot pose={pose} size="small" className="mb-4 [@media(max-height:760px)]:mb-2 [@media(max-height:760px)]:w-16" /> : null}
      <p className="font-exam-head text-[34px] [@media(max-height:760px)]:text-[28px] leading-[1.15] font-semibold tracking-[-0.01em] text-ex-ink">
        {done === 0 ? f("introWelcome") : f("introSaved")}
      </p>
      <p className="tnum mt-3 [@media(max-height:760px)]:mt-2 text-[18px] [@media(max-height:760px)]:text-[16px] leading-[1.5] [@media(max-height:760px)]:leading-[1.4] text-ex-soft">
        {done === 0 ? f("introSummary", { sections: sections.length, minutes: total }) : `${line} ${t("cheerProgress", { done, total: sections.length })}`}
      </p>
      <div className="mt-6 [@media(max-height:760px)]:mt-3">
        <SectionRows sections={sections} current={current} />
      </div>
    </div>
  );
}
