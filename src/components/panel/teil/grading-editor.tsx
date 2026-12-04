"use client";

import { useState } from "react";
import { Button, DisabledReason } from "@/components/ui/button";
import { useMT } from "@/i18n/manager-client";
import { cn } from "@/lib/cn";
import { TEIL_BAND_MAX, bandPoints, type TeilBands, type TeilProductiveScoring, type TeilRubricProposal } from "@/lib/exam/teil/rubric";
import {
  bandField,
  bandsPoints,
  startingBands,
  teilEditorAction,
  teilNeedsReason,
  type TeilEditorCriterion,
  type TeilEditorState,
  type TeilGradingStatus,
} from "./grading-model";
import { teilPointsText } from "./numbers";

/**
 * The grading form of one writing or speaking answer of a Teil exam (plan 2026-12-04, P4.2): a row per criterion with
 * its German name, its maximum points, a 0-4 band picker, and under it the AI's band and rationale. A criterion only
 * the teacher can judge (intelligibility) is marked and links to the recording. One button, and the pickers decide
 * which: the AI's bands as they stand means "confirm", another band means "save bands" with a reason. Nothing is
 * saved before the button. The server actions are passed in, so this file imports no server code.
 */

type FormAction = (formData: FormData) => void | Promise<void>;

const CHIP =
  "tnum grid h-10 min-w-10 cursor-pointer place-items-center rounded-[10px] border px-2 text-[14px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";

export function TeilGradingEditor({
  gradingId,
  responseId,
  tab,
  scoring,
  status,
  proposal,
  decided,
  criteria,
  locale,
  actions,
}: {
  gradingId: string;
  /** The answer's id: a teacher-only criterion links to its recording (`#rec-<id>`). */
  responseId: string;
  tab: string;
  scoring: TeilProductiveScoring;
  status: TeilGradingStatus;
  proposal: TeilRubricProposal | null;
  /** The teacher's bands once decided. */
  decided: TeilBands | null;
  criteria: TeilEditorCriterion[];
  locale: string;
  actions: { confirm: FormAction; change: FormAction };
}) {
  const t = useMT("teilPanel");
  const [picks, setPicks] = useState<Partial<TeilBands>>(() => startingBands({ scoring, decided, proposal }));
  const [reason, setReason] = useState("");
  const state: TeilEditorState = { scoring, status, proposal, decided, picks, reason };
  const action = teilEditorAction(state);
  const maxima = Object.fromEntries(criteria.map((c) => [c.id, c.max]));
  const sum = bandsPoints(maxima, picks);
  const total = criteria.reduce((s, c) => s + c.max, 0);
  const formAction = action.kind === "confirm" ? actions.confirm : action.kind === "change" ? actions.change : undefined;
  // No AI band on any criterion: one line at the top instead of "no AI band" under every criterion. While the AI is
  // still on its way or has failed, the card above the editor already says so, so the line is left out there.
  const aiNone = criteria.every((c) => c.proposed === null);
  const aiNoteAbove = status === "PENDING" || status === "AI_FAILED";

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="gradingId" value={gradingId} />
      <input type="hidden" name="tab" value={tab} />
      {aiNone && !aiNoteAbove ? <p className="mb-2 text-[12.5px] font-medium text-ink-2">{t("editorAiNotYet")}</p> : null}
      <div className="divide-y divide-line">
        {criteria.map((c) => {
          const labelId = `${gradingId}-${c.id}`;
          const pick = picks[c.id];
          const open = c.teacherOnly && c.proposed === null;
          return (
            <div key={c.id} role="radiogroup" aria-labelledby={labelId} className={cn("py-3 first:pt-0", open && "-mx-2 rounded-[10px] bg-cream px-2")}>
              <div className="flex items-baseline justify-between gap-3">
                <span id={labelId} lang="de" className="text-[13.5px] font-semibold text-ink">
                  {c.label}
                </span>
                <span className="tnum shrink-0 text-[12px] text-muted">{t("editorWeight", { max: teilPointsText(c.max, locale) })}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {Array.from({ length: TEIL_BAND_MAX + 1 }, (_, n) => (
                  <label key={n} className={cn(CHIP, pick === n ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-canvas")}>
                    <input type="radio" name={bandField(c.id)} value={n} checked={pick === n} onChange={() => setPicks((p) => ({ ...p, [c.id]: n }))} className="sr-only" />
                    {n}
                  </label>
                ))}
                {typeof pick === "number" ? <span className="tnum ml-1 text-[12.5px] text-ink-2">{t("editorPoints", { points: teilPointsText(bandPoints(pick, c.max), locale) })}</span> : null}
              </div>
              {open || !aiNone ? (
                <p className="mt-1.5 text-[12.5px] leading-5 text-muted">
                  {open ? (
                    <a href={`#rec-${responseId}`} className="font-medium text-ink underline underline-offset-2">
                      {t("editorTeacherOnly")}
                    </a>
                  ) : c.proposed === null ? (
                    <span className="font-medium text-ink">{t("editorAiNone")}</span>
                  ) : (
                    <span className="tnum font-medium text-ink-2">{t("editorAi", { band: c.proposed })}</span>
                  )}
                  {c.rationale && !open ? (
                    <span lang="de">
                      {" · "}
                      {c.rationale}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {teilNeedsReason(state) ? (
        <label className="mt-3 block text-[12.5px] text-muted">
          {t("editorReasonLabel")}
          <textarea
            name="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            minLength={3}
            placeholder={t("editorReasonPlaceholder")}
            className="mt-1 w-full rounded-[8px] border border-line bg-surface px-2 py-1.5 text-[13.5px] text-ink"
          />
        </label>
      ) : null}

      {/* The total and the button stick to the bottom of the screen while the criteria scroll past (inside the card's padding). */}
      <div data-editor-footer="" className="sticky bottom-0 z-10 -mx-5 mt-3 border-t border-line bg-surface px-5 pb-4 pt-3">
        <p className="tnum text-[13px] font-semibold text-ink">{t("editorSum", { points: sum === null ? "-" : teilPointsText(sum, locale), max: teilPointsText(total, locale) })}</p>
        <div className="mt-2 flex flex-col gap-1.5">
          <Button
            type="submit"
            variant="secondary"
            id={`${gradingId}-save`}
            disabled={action.kind === "none"}
            disabledReason={action.kind === "none" ? t(`why${action.why}`) : undefined}
            className="w-full"
          >
            {action.kind === "confirm" ? t("actionConfirm") : t("actionChange")}
          </Button>
          {action.kind === "none" ? <DisabledReason id={`${gradingId}-save-why`}>{t(`why${action.why}`)}</DisabledReason> : null}
        </div>
      </div>
    </form>
  );
}
