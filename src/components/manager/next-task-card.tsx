// kademe-owned
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/visual/illustrations";

/**
 * 4.3 in the look of the manager mockup (screen 1): the one thing to do first
 * today (K10). The eyebrow (what and for which solution), the task in big
 * letters, one line on what it needs and how long it waits, and the screen's
 * one filled button on the right.
 */
export function NextTaskCard({
  heading,
  solution,
  title,
  detail,
  note,
  meta,
  action,
  withDrawing = false,
}: {
  heading: string;
  solution: string;
  title: string;
  detail?: string | null;
  /** What it needs, in plain words (not a quote), e.g. "1 AI önerisi onay bekliyor". */
  note?: string | null;
  meta?: string | null;
  action: { label: string; href: string };
  /** The drawing is hiring's; an exam task gets the card without it. */
  withDrawing?: boolean;
}) {
  return (
    <section aria-labelledby="today-next" className="flex flex-wrap items-center gap-x-7 gap-y-5 rounded-2xl border border-line bg-surface px-7 py-6 shadow-panel-soft">
      {withDrawing ? <Illustration name="inviteReady" size="small" className="hidden w-[180px] md:block" /> : null}
      <div className="min-w-0 flex-1 basis-[280px]">
        <div className="flex flex-wrap items-center gap-1.5 text-[14px] text-muted">
          <h2 id="today-next" className="font-semibold text-ink">
            {heading}
          </h2>
          <span aria-hidden>·</span>
          <span>{solution}</span>
        </div>
        <p className="mt-1.5 font-exam-head text-[26px] leading-8 font-semibold text-ink">{title}</p>
        {detail ? <p className="mt-1 text-[15px] leading-[22px] text-ink-2">“{detail}”</p> : null}
        {note || meta ? <p className="tnum mt-1 text-[15px] text-ink-2">{[note, meta].filter(Boolean).join(" · ")}</p> : null}
      </div>
      <Button asChild variant="primary" size="lg">
        <Link id="today-next-action" href={action.href}>
          {action.label}
        </Link>
      </Button>
    </section>
  );
}
