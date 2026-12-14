"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { CandidateColumn } from "@/components/candidate/Shell";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { SystemCheck } from "@/components/candidate/proctor/SystemCheck";
import { DisabledReason } from "@/components/ui/button";
import { Mascot } from "@/components/visual/mascot";
import { useT } from "@/i18n/candidate-client";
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
    <CandidateColumn width="full" padding="px-4 sm:px-6 min-[1600px]:px-8 pt-[52px] pb-[60px]">
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:items-center">
        <div className="flex min-w-0 flex-col">
          <Mascot pose="celebrate" size="small" className="mb-4" />
          <p className="tnum text-[14px] font-semibold uppercase tracking-[0.04em] text-ex-soft">{te("sittingOf", { n: 2, total: 2 })}</p>
          <h1 className="mt-2 font-exam-head text-[34px] leading-[1.15] font-semibold tracking-[-0.01em] text-ex-ink">{te("breakTitle")}</h1>
          <p className="mt-3 max-w-[520px] text-[18px] leading-[1.5] text-ex-soft">{te("breakPause")}</p>
        </div>
        <div className="min-w-0 rounded-[18px] bg-white p-6 shadow-[0_1px_3px_#1d23291f] sm:p-8">
          <p className="tnum text-[18px] leading-[1.5] text-ex-ink">
            {te("breakNext", { modules: sections.map((s) => sec(s)).join(", "), minutes })}
          </p>
          <p className="mt-3 text-[16px] leading-[1.5] text-ex-soft">{te("breakLastDay", { date: lastDay })}</p>

          {sending || upload === "slow" ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-5 flex items-start gap-2.5 rounded-[14px] border border-ex-empty-line bg-ex-empty px-4 py-3 text-start text-[15px] font-semibold leading-[1.5] text-ex-ink"
            >
              {sending ? <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 motion-safe:animate-spin" strokeWidth={2.5} /> : null}
              <span>{upload === "slow" ? rec("slow", { count: pending }) : pending > 0 ? rec("sendingCount", { count: pending }) : rec("sending")}</span>
            </p>
          ) : null}

          <button
            type="button"
            disabled={sending}
            aria-describedby={sending ? WAIT_ID : undefined}
            onClick={() => onContinue(ranSittingOne.current)}
            className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-ex-yellow px-8 font-exam-head text-[17px] font-semibold text-ex-ink transition-colors hover:bg-[#ffe04f] disabled:cursor-not-allowed disabled:bg-[#e6e2d8] disabled:text-[#59626a] sm:w-auto"
          >
            {te("breakStart")}
          </button>
          {sending ? (
            <DisabledReason id={WAIT_ID} className="mt-2 text-[14px] text-ex-soft">
              {te("breakWait")}
            </DisabledReason>
          ) : null}
        </div>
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
