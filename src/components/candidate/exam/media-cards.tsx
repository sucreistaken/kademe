"use client";

import type { Ref } from "react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { EX_GO, WAVE_HEIGHTS } from "./media-look";

/**
 * How the listening player looks, with no audio and no request behind it.
 * MediaItems drives it for the exam; the tutorial's demo stage drives the same
 * cards from its script, so the demo draws exactly what the exam shows (the
 * speaking recorder is the same kind of thing: SpeakingPanel.tsx). `press`
 * marks the card's button as the point the tutorial's cursor presses
 * (data-demo-press); the exam leaves it out.
 */

const TITLE = "text-[13px] font-semibold uppercase tracking-[0.04em] text-[#d5d9dc]";
/** The player as a dark card (prototype 2026-12-14): white text, one yellow pill. */
const CARD = "rounded-[28px] rounded-ee-none bg-ex-ink px-6 py-5 text-white font-exam-body";

/** Listening: the player with no seek bar, its play button, progress and the plays left. */
export function ListeningPlayerCard({
  title,
  label,
  playMode,
  onPlay,
  buttonRef,
  progress,
  playsLeft,
  failure,
  note,
  press = false,
}: {
  title: string;
  /** The play button's words: play, loading, playing, try again. */
  label: string;
  playMode: "ready" | "busy" | "off";
  onPlay?: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  /** 0 to 1. */
  progress: number;
  playsLeft: number;
  /** Why the last play failed, said in full; null when it did not. */
  failure?: string | null;
  /** A calm line under the player, inside the same card. */
  note?: string;
  press?: boolean;
}) {
  const t = useT("exam");
  const lit = Math.round(Math.max(0, Math.min(1, progress)) * WAVE_HEIGHTS.length);
  return (
    <div className={CARD} data-role="player-card">
      {/* German upper case: under the Turkish page language "i" would become "İ". */}
      {title ? (
        <div lang="de" className={TITLE}>
          {title}
        </div>
      ) : null}
      <div className={cn("flex", title && "mt-3")}>
        <button
          ref={buttonRef}
          type="button"
          data-demo-press={press ? "" : undefined}
          onClick={playMode === "ready" ? onPlay : undefined}
          disabled={playMode === "off"}
          aria-disabled={playMode === "busy" || undefined}
          className={cn(EX_GO, "aria-disabled:cursor-wait aria-disabled:bg-[#3a444d] aria-disabled:text-[#e3e6e8] disabled:bg-[#3a444d] disabled:text-[#e3e6e8]")}
        >
          {label}
        </button>
      </div>
      <div aria-hidden className="mt-3.5 flex h-11 items-center gap-1" data-role="wave">
        {WAVE_HEIGHTS.map((h, i) => (
          <i key={i} className={cn("flex-1 rounded-[4px] transition-colors", i < lit ? "bg-ex-yellow" : "bg-[#5a6570]")} style={{ height: `${h}%` }} />
        ))}
      </div>
      <p className="tnum mt-2.5 text-[15px] text-[#d5d9dc]">{playsLeft > 0 ? t("playsLeft", { n: playsLeft }) : t("noPlaysLeft")}</p>
      {failure ? (
        // A calm note on the dark card: yellow soft with ink text, never red.
        <p role="alert" className="mt-2 rounded-[12px] bg-ex-empty px-3 py-2 text-[14px] text-ex-ink">
          {failure}
        </p>
      ) : null}
      {note ? <p className="mt-3 text-[14px] leading-[1.5] text-[#d5d9dc]">{note}</p> : null}
    </div>
  );
}

/**
 * Listening: "read the questions first", and the button that starts the recording. `held`: another recording on the
 * same page is playing, so this one cannot start yet; the card says why.
 */
export function ListeningGateCard({
  title,
  playsLeft,
  onStart,
  press = false,
  held = null,
}: {
  title: string;
  playsLeft: number;
  onStart?: () => void;
  press?: boolean;
  held?: string | null;
}) {
  const t = useT("exam");
  return (
    <div className={CARD} data-role="player-gate">
      {title ? (
        <div lang="de" className={TITLE}>
          {title}
        </div>
      ) : null}
      <p className={cn("text-[16px] leading-[1.6] text-[#e3e6e8]", title && "mt-3")}>{t("listenGate", { plays: playsLeft })}</p>
      <button
        type="button"
        data-demo-press={press ? "" : undefined}
        onClick={held ? undefined : onStart}
        disabled={!!held}
        className={cn(EX_GO, "mt-4 h-12 w-full text-[16px]")}
      >

        {t("listenStart")}
      </button>
      {held ? <p className="mt-3 text-[14px] leading-[1.5] text-[#d5d9dc]">{held}</p> : null}
    </div>
  );
}
