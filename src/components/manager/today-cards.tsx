// kademe-owned
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/**
 * One box of Today: its title and count inside the card, so every box starts on the same line and all titles read the
 * same (user 2026-12-18: "yerleşimi çok kötü", titles in three sizes floated over and beside the cards).
 */
export function TodayCard({ id, title, count, children, footer }: { id: string; title: string; count: number; children: ReactNode; footer?: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6">
      <Card className="overflow-hidden">
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={`${id}-title`} className="text-[17px] font-semibold text-ink">
            {title}
          </h2>
          <span className="tnum font-exam-head text-[17px] font-semibold text-muted">{count}</span>
        </div>
        <div className="divide-y divide-line">{children}</div>
        {footer ? <div className="border-t border-line px-5">{footer}</div> : null}
      </Card>
    </section>
  );
}

export type DecisionRowData = {
  href: string;
  title: string;
  /** What it is: "Seviye doğrulama · Beyan B1", or a task's opening. */
  what: string | null;
  /** What it needs: "3 AI önerisi onay bekliyor", or a request's own words in quotes. */
  needs: string | null;
  /** A second thing to look at (the exam's integrity), drawn with a yellow dot. */
  alert: string | null;
  waited: string | null;
};

const COLUMNS = "md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_250px] md:gap-x-6";

/**
 * One thing waiting for the manager. All rows share the same three columns: who and what, what it needs, how long it
 * waits. The `next` one is the same row, tinted and first, with the screen's one filled button (K10).
 */
export function DecisionRow({ row, next }: { row: DecisionRowData; next?: { heading: string; action: string } }) {
  const body = (
    <>
      <span className="block min-w-0">
        {next ? <span className="mb-0.5 block text-[13px] font-semibold text-accent">{next.heading}</span> : null}
        <span className={cn("block font-semibold text-ink", next ? "line-clamp-2 font-exam-head text-[20px] leading-7" : "truncate text-[16px]")}>{row.title}</span>
        {row.what ? <span className="block truncate text-[14px] text-muted">{row.what}</span> : null}
      </span>
      <span className="mt-1 block min-w-0 text-[14px] text-ink-2 md:mt-0">
        {row.needs ? <span className="line-clamp-2">{row.needs}</span> : null}
        {row.alert ? (
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-2 shrink-0 rounded-full bg-yellow" aria-hidden />
            {row.alert}
          </span>
        ) : null}
      </span>
    </>
  );
  if (next) {
    return (
      <div data-testid="today-next" className={cn("items-center bg-canvas px-5 py-4", COLUMNS)}>
        {body}
        <span className="mt-3 flex items-center justify-between gap-4 md:mt-0 md:justify-end">
          <span className="tnum text-[14px] text-muted">{row.waited}</span>
          <Button asChild variant="primary" className="shrink-0 whitespace-nowrap">
            <Link id="today-next-action" href={row.href}>
              {next.action}
            </Link>
          </Button>
        </span>
      </div>
    );
  }
  return (
    <Link href={row.href} className={cn("block items-center px-5 py-3 hover:bg-canvas", COLUMNS)}>
      {body}
      <span className="tnum mt-1 flex items-center gap-2 text-[14px] text-muted md:mt-0 md:justify-end">
        {row.waited}
        <ChevronRight className="hidden size-4 md:block" strokeWidth={1.75} aria-hidden />
      </span>
    </Link>
  );
}
