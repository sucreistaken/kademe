"use client";

import { Check, Maximize, Monitor, type LucideIcon } from "lucide-react";
import { readyRules, type PlainRule, type ReadyTick } from "@/components/candidate/proctor/check-steps";
import type { CandidateMessages } from "@/i18n/candidate";
import { useT } from "@/i18n/candidate-client";
import type { ProctoringPolicy } from "@/lib/proctor/policy";
import type { RecordingLabel } from "@/lib/proctor/recording-status";

type Key = keyof CandidateMessages["examCheck"];

/** The "AI watches, a teacher reviews" rule, naming what the policy records (the exam header's set). */
const WATCHED_KEY = {
  cameraAudioScreen: "readyRecCameraAudioScreen",
  cameraScreen: "readyRecCameraScreen",
  cameraAudio: "readyRecCameraAudio",
  camera: "readyRecCamera",
  screen: "readyRecScreen",
} as const satisfies Record<RecordingLabel, Key>;

const TICK_KEY: Record<Exclude<ReadyTick, "watched">, Key> = {
  phone: "readyTickPhone",
  alone: "readyTickAlone",
  apps: "readyTickApps",
  camera: "readyTickCamera",
};

const PLAIN: Record<PlainRule, { icon: LucideIcon; key: Key }> = {
  fullscreen: { icon: Maximize, key: "ruleFullscreen" },
  oneScreen: { icon: Monitor, key: "ruleOneScreen" },
};

/** The id the start button points at while it waits for the ticks (aria-describedby). */
export const READY_WHY_ID = "ready-why";

/**
 * The last check screen's checklist: one card the student cannot read past.
 * Every rule has its own box (phone, alone, apps, camera, "an AI watches and a
 * teacher reviews"), and the start button waits until all are ticked
 * (allTicked); the plain rules the browser enforces anyway sit under them.
 * Compact rows at 16px so the card fits a 1366x650 window next to the button.
 */
export function ReadyRules({
  policy,
  ticked,
  onToggle,
}: {
  policy: ProctoringPolicy;
  ticked: ReadonlySet<ReadyTick>;
  onToggle: (id: ReadyTick, on: boolean) => void;
}) {
  const t = useT("examCheck");
  const { ticks, recorded, plain } = readyRules(policy);
  return (
    <section aria-labelledby="ready-rules-title" className="mt-3 w-full rounded-xl border-2 border-line bg-surface p-4 text-start shadow-card">
      <h2 id="ready-rules-title" className="text-[20px] font-extrabold leading-[26px] text-ink">
        {t("readyCardTitle")}
      </h2>

      <ul data-ready-ticks className="mt-2 flex flex-col">
        {ticks.map((id) => (
          <li key={id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-1.5 hover:bg-subtle">
              <input
                type="checkbox"
                checked={ticked.has(id)}
                onChange={(e) => onToggle(id, e.target.checked)}
                aria-required="true"
                className="peer sr-only"
              />
              <span
                aria-hidden
                className="mt-px grid size-6 shrink-0 place-items-center rounded-sm border-2 border-line-mute bg-surface text-transparent transition-colors peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent motion-reduce:transition-none"
              >
                <Check className="size-4" strokeWidth={3} />
              </span>
              <span className="text-[16px] font-semibold leading-6 text-ink">
                {id === "watched" ? (recorded ? t(WATCHED_KEY[recorded]) : null) : t(TICK_KEY[id])}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {plain.length ? (
        <ul className="mt-2 flex flex-col gap-1 border-t-2 border-line px-1 pt-2">
          {plain.map((id) => {
            const Icon = PLAIN[id].icon;
            return (
              <li key={id} className="flex items-start gap-3 text-[15px] leading-6 text-ink-2">
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-sm bg-accent-soft text-accent">
                  <Icon className="size-[15px]" strokeWidth={2.25} />
                </span>
                {t(PLAIN[id].key)}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
