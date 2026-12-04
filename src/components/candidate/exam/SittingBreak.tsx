"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { CandidateColumn } from "@/components/candidate/Shell";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { SystemCheck } from "@/components/candidate/proctor/SystemCheck";
import { buttonVariants, DisabledReason } from "@/components/ui/button";
import { Mascot } from "@/components/visual/mascot";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { Section } from "@/lib/exam/types";
import type { ProctoringPolicy } from "@/lib/proctor/policy";
import { FINISH_DRAIN_MS, finishUploadPhase } from "@/lib/proctor/recording-status";
import { sittingTwoCheckPath } from "./sitting-check";

const WAIT_ID = "sitting-break-wait";

/**
 * Between the two sittings of a Teil exam at B2 or C1 (plan 2026-12-04, P3.7): sitting 1 is done, the candidate may
 * take a break (even close the page), and sitting 2 begins with a new device check and a new reference photo, on the
 * same link until its last day. One screen, one button.
 *
 * When this tab still runs sitting 1's proctoring (the exam came here without a reload), it is ended here, so nothing
 * is watched or recorded during the break, and its last recording parts are sent before the button opens. A stopped
 * proctoring session cannot be started again in the same page, so the button then reloads the check (a fresh page
 * starts a fresh session, exactly as when the candidate comes back another day).
 */
export function SittingBreak({
  sections,
  minutes,
  lastDay,
  onContinue,
}: {
  /** The modules of sitting 2, in order. */
  sections: Section[];
  minutes: number;
  /** The link's last day, already in the candidate's language. */
  lastDay: string;
  /** `reload`: this page ran sitting 1's proctoring, so the check must start in a fresh page. */
  onContinue: (reload: boolean) => void;
}) {
  const te = useT("teilExam");
  const sec = useT("section");
  const rec = useT("recordingSafety");
  const { engine, snap } = useProctor();
  const [stopped, setStopped] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const ranSittingOne = useRef(false);

  useEffect(() => {
    if (!engine || !engine.snapshot.ready) return;
    ranSittingOne.current = true;
    let cancelled = false;
    (async () => {
      await engine.stop();
      if (cancelled) return;
      setStopped(true);
      if (!(await engine.drainRecording(FINISH_DRAIN_MS)) && !cancelled) setTimedOut(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [engine]);

  const pending = snap?.upload?.pending ?? 0;
  const upload = finishUploadPhase({ recorded: !!snap?.upload, stopped, pending, timedOut });
  const sending = upload === "sending";

  return (
    <CandidateColumn width={640}>
      <div className="flex flex-col items-center text-center">
        <Mascot pose="celebrate" size="small" className="mt-5" />
        <p className="tnum mt-4 text-[14px] font-bold text-accent">{te("sittingOf", { n: 2, total: 2 })}</p>
        <h1 className="mt-2 text-[30px] leading-[38px] font-extrabold tracking-[-0.01em] text-ink">{te("breakTitle")}</h1>
        <p className="mt-3 max-w-[520px] text-[17px] leading-[26px] text-ink-2">{te("breakPause")}</p>
        <p className="tnum mt-3 max-w-[520px] text-[17px] leading-[26px] text-ink">
          {te("breakNext", { modules: sections.map((s) => sec(s)).join(", "), minutes })}
        </p>
        <p className="mt-3 max-w-[520px] text-[15px] leading-[24px] text-muted">{te("breakLastDay", { date: lastDay })}</p>

        {sending || upload === "slow" ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-5 flex max-w-[460px] items-start justify-center gap-2.5 rounded-xl bg-sun-soft px-4 py-3 text-start text-[14px] font-semibold leading-[1.5] text-ink"
          >
            {sending ? <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 text-sun motion-safe:animate-spin" strokeWidth={2.5} /> : null}
            <span>{upload === "slow" ? rec("slow", { count: pending }) : pending > 0 ? rec("sendingCount", { count: pending }) : rec("sending")}</span>
          </p>
        ) : null}

        <button
          type="button"
          disabled={sending}
          aria-describedby={sending ? WAIT_ID : undefined}
          onClick={() => onContinue(ranSittingOne.current)}
          className={cn(buttonVariants({ variant: "primary", size: "lg" }), "mt-6 h-14 w-full max-w-[420px] px-6 text-[17px]")}
        >
          {te("breakStart")}
        </button>
        {sending ? (
          <DisabledReason id={WAIT_ID} className="mt-2 text-[14px]">
            {te("breakWait")}
          </DisabledReason>
        ) : null}
      </div>
    </CandidateColumn>
  );
}

/**
 * The check page of sitting 2: the break screen first, then the device check with its new reference photo. `skipBreak`
 * opens the check at once (the page was reloaded by the break screen's button).
 */
export function SittingTwoCheck({
  token,
  policy,
  sections,
  minutes,
  lastDay,
  skipBreak = false,
}: {
  token: string;
  policy: ProctoringPolicy;
  sections: Section[];
  minutes: number;
  lastDay: string;
  skipBreak?: boolean;
}) {
  const [checking, setChecking] = useState(skipBreak);
  if (checking) return <SystemCheck token={token} policy={policy} sitting={2} />;
  return (
    <SittingBreak
      sections={sections}
      minutes={minutes}
      lastDay={lastDay}
      onContinue={(reload) => (reload ? window.location.assign(sittingTwoCheckPath(token)) : setChecking(true))}
    />
  );
}
