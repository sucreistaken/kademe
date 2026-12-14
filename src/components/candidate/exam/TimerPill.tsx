"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { formatCountdown } from "@/lib/timer";
import { crossedCue, TIME_NOTICE_MS, timeCue, timeCueKey, type TimeCue } from "@/lib/exam/time-cue";

function readShown(key: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeShown(key: string, shown: string[]): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(shown));
  } catch {
    // Storage can be blocked; the notice then simply may show again after a reload.
  }
}

/**
 * The exam clock in the dark top bar (2026-12-14 redesign, prototype `.time`): big bold white digits that sit on a
 * yellow pill with ink text when time runs low, never red and never blinking. When the clock steps into "low" or
 * "last" a small callout under it says so once per section run. `aside` follows the clock (the recording chip).
 */
export function TimerPill({
  remainingMs,
  sectionMs,
  token,
  sectionPosition,
  aside,
}: {
  remainingMs: number;
  sectionMs: number;
  token: string;
  sectionPosition: number;
  aside?: React.ReactNode;
}) {
  const t = useT("exam");
  const cue = timeCue(remainingMs, sectionMs);
  const prev = useRef<TimeCue>("normal");
  const [notice, setNotice] = useState<{ cue: "low" | "last"; minutes: number } | null>(null);
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));

  useEffect(() => {
    const crossed = crossedCue(prev.current, cue);
    prev.current = cue;
    if (!crossed) return;
    const key = timeCueKey(token, sectionPosition);
    const shown = readShown(key);
    if (shown.includes(crossed)) return;
    writeShown(key, [...shown, crossed]);
    setNotice({ cue: crossed, minutes });
    // `minutes` is read at the moment of crossing only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue, token, sectionPosition]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), TIME_NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  const warm = cue === "low" || cue === "last";
  return (
    <div className="relative flex shrink-0 items-center gap-3">
      <span className="sr-only">{t("timeLeft")}</span>
      <span
        data-cue={cue}
        className={cn(
          "tnum rounded-full px-2.5 py-0.5 font-exam-head text-[19px] font-semibold leading-7",
          warm ? "bg-ex-yellow text-ex-ink" : "text-white",
        )}
      >
        {formatCountdown(remainingMs)}
      </span>
      {aside}
      <div role="status" aria-live="polite" className="absolute end-0 top-full z-30">
        {notice ? (
          <div className="mt-3 flex w-max max-w-[360px] items-center gap-3 rounded-[14px] border border-ex-empty-line bg-ex-empty px-4 py-2 text-[15px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
            <span>{notice.cue === "low" ? t("timeNoticeLow", { minutes: notice.minutes }) : t("timeNoticeLast")}</span>
            <Button type="button" size="sm" onClick={() => setNotice(null)}>
              {t("timeNoticeOk")}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
