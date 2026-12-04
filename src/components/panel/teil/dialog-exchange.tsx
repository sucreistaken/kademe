import type { managerT } from "@/i18n/manager";
import type { PanelLocale } from "@/i18n/locale";
import { dialogTurnNote, dialogTurnTitle, type DialogAnswerView, type DialogTurnView } from "./dialog-view";

type T = ReturnType<typeof managerT>;

function Answer({ answer, n, t }: { answer: DialogAnswerView; n: number; t: T }) {
  if (answer.kind === "TYPED") {
    return (
      <>
        <p className="text-[12.5px] text-muted">{t("teilPanel.dialogTyped")}</p>
        <p lang="de" className="mt-0.5 text-[14px] leading-[1.6] text-ink">
          {answer.text}
        </p>
      </>
    );
  }
  if (answer.kind === "NONE") return <p className="text-[13px] text-muted">{t("result.noAnswer")}</p>;
  // A recording whose stored length is zero has nothing to play: say so instead of drawing a 0:00 player.
  if (answer.empty && !answer.text) return <p className="text-[13px] text-muted">{t("teilPanel.dialogRecordingEmpty")}</p>;
  return (
    <>
      {answer.src && !answer.empty ? <audio controls preload="none" src={answer.src} aria-label={t("teilPanel.dialogAnswerAudio", { n })} className="h-9 w-full max-w-[420px]" /> : null}
      {answer.text ? (
        <p lang="de" className="mt-1.5 text-[14px] leading-[1.6] text-ink">
          {answer.text}
        </p>
      ) : (
        <p className="mt-1.5 text-[13px] text-muted">{answer.noSpeech ? t("teilPanel.dialogNoSpeech") : t("teilPanel.dialogNoTranscript")}</p>
      )}
    </>
  );
}

/**
 * A dialogue's exchange on the result page (plan 2026-12-04 step 6, P4.3): turn by turn the partner's line in the
 * quiet grey box, then the candidate's answer in its own white block, indented and labelled "Aday" (the recording and
 * its transcript, the typed text, or no answer). Under a partner line one plain sentence only when the second path
 * played or the default came from a failed reading; the engine's account (reason, code, seconds) is the tooltip of the
 * partner's name. No action of its own: it sits in the task block's answer box (`#rec-<id>`), which the teacher-only
 * criterion of the band form links to.
 */
export function DialogExchange({ turns, t, locale }: { turns: DialogTurnView[]; t: T; locale: PanelLocale }) {
  return (
    <ol aria-label={t("teilPanel.dialogTitle")} className="flex flex-col gap-5">
      {turns.map((turn) => {
        const note = dialogTurnNote(turn, t);
        const title = dialogTurnTitle(turn, t, locale);
        const reached = turn.say !== null || turn.answer.kind !== "NONE";
        return (
          <li key={turn.index} className="flex gap-3">
            <span aria-hidden="true" className="tnum mt-2.5 w-4 shrink-0 text-right text-[12px] font-semibold text-muted">
              {turn.index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="rounded-md bg-canvas px-3.5 py-2.5">
                <span title={title ?? undefined} className="text-[12.5px] font-semibold text-ink-2">
                  {turn.partner}
                </span>
                {turn.say !== null ? (
                  <p lang="de" className="mt-0.5 text-[14px] leading-[1.6] text-ink">
                    {turn.say}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[13px] text-muted">{t("teilPanel.dialogNotReached")}</p>
                )}
                {note ? <p className="mt-1 text-[12px] leading-[1.5] text-muted">{note}</p> : null}
              </div>
              {reached ? (
                <div className="ml-6 mt-2 rounded-md border border-line bg-surface px-3.5 py-2.5">
                  <p className="text-[12.5px] font-semibold text-ink-2">{t("teilPanel.dialogCandidate")}</p>
                  <div className="mt-1">
                    <Answer answer={turn.answer} n={turn.index + 1} t={t} />
                  </div>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
