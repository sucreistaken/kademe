import type { managerT } from "@/i18n/manager";
import type { PanelLocale } from "@/i18n/locale";
import { dialogTurnMeta, type DialogAnswerView, type DialogTurnView } from "./dialog-view";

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
  return (
    <>
      {answer.src ? <audio controls preload="none" src={answer.src} aria-label={t("teilPanel.dialogAnswerAudio", { n })} className="h-9 w-full max-w-[420px]" /> : null}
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
 * A dialogue's exchange on the result page (plan 2026-12-04 step 6, P4.3): turn by turn the partner's line in a quiet
 * box, with which line played and why when the turn could branch, then the candidate's answer under it (the recording
 * and its transcript, the typed text, or no answer). No action of its own: it sits in the task block's answer box
 * (`#rec-<id>`), which the teacher-only criterion of the band form links to.
 */
export function DialogExchange({ turns, t, locale }: { turns: DialogTurnView[]; t: T; locale: PanelLocale }) {
  return (
    <ol aria-label={t("teilPanel.dialogTitle")} className="flex flex-col gap-5">
      {turns.map((turn) => {
        const meta = dialogTurnMeta(turn, t, locale);
        const reached = turn.say !== null || turn.answer.kind !== "NONE";
        return (
          <li key={turn.index} className="flex gap-3">
            <span aria-hidden="true" className="tnum mt-2.5 w-4 shrink-0 text-right text-[12px] font-semibold text-muted">
              {turn.index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="rounded-md bg-canvas px-3.5 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="text-[12.5px] font-semibold text-ink-2">{turn.partner}</span>
                  {meta ? <span className="tnum text-[12px] text-muted">{meta}</span> : null}
                </div>
                {turn.say !== null ? (
                  <p lang="de" className="mt-0.5 text-[14px] leading-[1.6] text-ink">
                    {turn.say}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[13px] text-muted">{t("teilPanel.dialogNotReached")}</p>
                )}
              </div>
              {reached ? (
                <div className="mt-2 pl-3.5">
                  <Answer answer={turn.answer} n={turn.index + 1} t={t} />
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
