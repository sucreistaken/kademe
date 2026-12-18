import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/**
 * The top of every result page (level exam, Teil exam, course test): who, and the result in big letters, so it reads in
 * one look. The sections under it carry the details. A result the teacher has not finalized is drawn softer.
 */
export function ResultHead({
  back,
  name,
  meta,
  label,
  value,
  valueTestId,
  final,
  size = "word",
  note,
  status,
  report,
}: {
  back: string;
  name: string;
  meta: ReactNode;
  label: string;
  value: ReactNode;
  valueTestId?: string;
  final: boolean;
  /** "level" for a single CEFR level (B1), "word" for an outcome in words. */
  size?: "level" | "word";
  /** Points, the sublevel, why it is borderline. */
  note?: ReactNode;
  status?: ReactNode;
  /** `href: null` is a report that cannot be printed yet; `blocked` says why. */
  report: { label: string; href: string | null; blocked: string };
}) {
  return (
    <>
      <Link href="/exam/students" className="text-[14px] text-muted hover:text-ink">
        ← {back}
      </Link>
      <Card className="mt-3 flex flex-wrap items-center justify-between gap-x-10 gap-y-5 px-7 py-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-headline text-ink">{name}</h1>
            {status}
          </div>
          <p className="mt-1 text-[14px] text-muted">{meta}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="max-w-[340px]">
            <div className="text-[14px] text-muted">{label}</div>
            <div data-testid={valueTestId} className={cn("tnum font-exam-head font-semibold", size === "level" ? "text-[44px] leading-none" : "text-[26px] leading-tight", final ? "text-ink" : "text-ink-3")}>
              {value}
            </div>
            {note}
          </div>
          {report.href ? (
            <Button asChild variant="secondary">
              <Link href={report.href}>{report.label}</Link>
            </Button>
          ) : (
            <span title={report.blocked} aria-disabled="true" className="inline-flex h-10 cursor-not-allowed items-center rounded-full bg-disabled px-4 text-[14px] font-medium text-muted">
              {report.label}
            </span>
          )}
        </div>
      </Card>
    </>
  );
}
