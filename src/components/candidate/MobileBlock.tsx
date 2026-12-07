"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { CandidateColumn } from "@/components/candidate/Shell";
import { Illustration } from "@/components/visual/illustrations";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { currentDeviceKind, type MobileMoment } from "./device";

/** A phone. A computer or a tablet takes the exam (2026-12-07). */
export function isMobileDevice(): boolean {
  return currentDeviceKind() === "phone";
}

/** What this exam asks of the device; each true flag adds its own reason or step, nothing else is claimed. */
export type MobileNeeds = { camera?: boolean; screenShare?: boolean; writing?: boolean };

/**
 * A phone, or a tablet when the exam shares the screen (user decisions
 * 2026-10-14 and 2026-12-07). Not a dead end: the student learns the real
 * reasons for this exam (a screen-sharing exam needs a computer; any other
 * one a computer or a tablet), where
 * they stand (`moment`: nothing has started, finished sections are kept, or
 * a section's clock is running), and what to do next, with the link on the
 * clipboard.
 */
export function MobileBlock({ token, need = {}, moment = "start" }: { token: string; need?: MobileNeeds; moment?: MobileMoment }) {
  const t = useT("check");
  const v = useT("visual");
  const d = useT("examDevice");
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = `${window.location.origin}/a/${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  // A screen-sharing exam needs a computer; any other one runs on a tablet too (2026-12-07), so a phone hears "computer or tablet".
  const computerOnly = !!need.screenShare;
  const reasons = computerOnly
    ? [v("mobileWhyScreens"), ...(need.writing ? [v("mobileWhyWriting")] : []), v("mobileWhyShare")]
    : [v("mobileWhyScreensAny")];
  // A running clock is no time to say "without hurrying".
  const steps = [
    computerOnly ? v("mobileStepOpen") : v("mobileStepOpenAny"),
    computerOnly ? v("mobileStepBrowser") : v("mobileStepBrowserAny"),
    ...(need.camera ? [computerOnly ? v("mobileStepCamera") : v("mobileStepCameraAny")] : []),
    ...(moment === "running" ? [] : [v("mobileStepQuiet")]),
  ];
  const lead = computerOnly
    ? moment === "running" ? d("leadRunning") : moment === "between" ? d("leadBetween") : v("mobileLead")
    : moment === "running" ? d("leadRunningAny") : moment === "between" ? d("leadBetweenAny") : v("mobileLeadAny");
  return (
    <CandidateColumn width={520} padding="px-5 pt-8 pb-12">
      <Illustration name="desktopOnly" size="phone" className="mx-auto" />
      <h1 className="mt-6 text-[26px] font-extrabold leading-[1.2] tracking-[-0.01em] text-ink">{computerOnly ? v("mobileTitle") : v("mobileTitleAny")}</h1>
      <p className="mt-3 text-[15px] leading-[1.65] text-ink-2">{lead}</p>

      <div className="mt-6 rounded-xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-[15px] font-bold text-ink">{computerOnly ? v("mobileWhyTitle") : v("mobileWhyTitleAny")}</h2>
        <ul className="mt-3 flex flex-col gap-2.5">
          {reasons.map((reason) => (
            <li key={reason} className="flex gap-2.5 text-[14px] leading-[1.55] text-ink-2">
              <span aria-hidden className="mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-full bg-sky-soft text-sky">
                <Check className="size-3" strokeWidth={3} />
              </span>
              {reason}
            </li>
          ))}
        </ul>
      </div>

      <h2 className="mt-7 text-[15px] font-bold text-ink">{v("mobileStepsTitle")}</h2>
      <ol className="mt-3 flex flex-col gap-2.5">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3 text-[14px] leading-[1.55] text-ink-2">
            <span aria-hidden className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12.5px] font-extrabold text-accent">
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>

      <button type="button" onClick={copy} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "mt-7 w-full text-[16px]")}>
        {copied ? <Check className="size-4" strokeWidth={2.5} aria-hidden /> : <Copy className="size-4" strokeWidth={2.25} aria-hidden />}
        {copied ? t("copied") : t("copyLink")}
      </button>
      <p className="sr-only" aria-live="polite">
        {copied ? t("copied") : ""}
      </p>
    </CandidateColumn>
  );
}
