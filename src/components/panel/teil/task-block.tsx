import { confirmTeilGrading, setTeilGradingBands } from "@/app/(manager)/exam/students/[id]/teil-actions";
import { Dot } from "@/components/panel/bits";
import { SpeakingEvidence } from "@/components/panel/result/speaking-evidence";
import { TaskPrompt } from "@/components/panel/result/task-prompt";
import type { TranscriptWord } from "@/db/schema/types";
import type { managerT } from "@/i18n/manager";
import type { PanelLocale } from "@/i18n/locale";
import type { TeilFrozenPart } from "@/lib/exam/teil/config";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import { bandPoints, isTeilProductiveScoring, type TeilBands, type TeilProductiveScoring, type TeilRubricProposal } from "@/lib/exam/teil/rubric";
import type { ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
import { DialogExchange } from "./dialog-exchange";
import type { DialogTurnView } from "./dialog-view";
import { TeilGradingEditor } from "./grading-editor";
import { bandsPoints, isTeilDecidedStatus, proposedBands, teilEditorCriteria, type TeilGradingStatus } from "./grading-model";
import { teilPointsText } from "./numbers";

type T = ReturnType<typeof managerT>;

/** The part of a grading row the Teil screen reads. */
export type TeilPanelGrading = {
  id: string;
  status: TeilGradingStatus;
  teilProposal: TeilRubricProposal | null;
  teilBands: { bands: TeilBands } | null;
  aiError: string | null;
  reason: string | null;
  decidedBy: string | null;
  updatedAt: Date;
};

/** A graded part: its scoring kind and criterion maxima, frozen in the invitation. */
export type GradedPart = Pick<TeilFrozenPart, "id"> & { scoring: TeilProductiveScoring; criteria: Record<string, number>; rawMax: number };

/** The decided bands, criterion by criterion, as plain lines (no form). */
function BandLines({ part, bands, t, locale }: { part: GradedPart; bands: TeilBands; t: T; locale: PanelLocale }) {
  return (
    <ul className="mt-3 divide-y divide-line">
      {teilEditorCriteria(part.scoring, part.criteria, null).map((c) => (
        <li key={c.id} className="flex items-baseline justify-between gap-3 py-2">
          <span lang="de" className="text-[13.5px] text-ink">
            {c.label}
          </span>
          <span className="tnum shrink-0 text-[13.5px] font-semibold text-ink">
            {typeof bands[c.id] === "number" ? t("teilPanel.decidedBand", { band: bands[c.id], points: teilPointsText(bandPoints(bands[c.id], c.max), locale) }) : "-"}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The right-hand card of a writing or speaking answer: who decided and the task's points, the AI's state (on its way,
 * failed, or a rule's zero), and the band form. A decided task shows its bands and keeps the form behind "change
 * the bands", so a confirmed answer is not an open form.
 */
export function TeilGradingPanel({
  t,
  grading,
  part,
  responseId,
  tab,
  canGrade,
  nameOf,
  locale,
}: {
  t: T;
  grading: TeilPanelGrading;
  part: GradedPart;
  responseId: string;
  tab: string;
  canGrade: boolean;
  nameOf: Record<string, string>;
  locale: PanelLocale;
}) {
  const decided = isTeilDecidedStatus(grading.status) && grading.teilBands ? grading.teilBands.bands : null;
  const proposal = grading.teilProposal;
  const proposed = proposedBands(part.scoring, proposal);
  const points = decided ? bandsPoints(part.criteria, decided) : grading.status === "AI_PROPOSED" && proposed.open.length === 0 ? bandsPoints(part.criteria, proposed.bands) : null;
  const who = grading.decidedBy ? (nameOf[grading.decidedBy] ?? "") : "";
  const editor = (
    <TeilGradingEditor
      key={`${grading.id}:${grading.status}:${grading.updatedAt.getTime()}`}
      gradingId={grading.id}
      responseId={responseId}
      tab={tab}
      scoring={part.scoring}
      status={grading.status}
      proposal={proposal}
      decided={decided}
      criteria={teilEditorCriteria(part.scoring, part.criteria, proposal)}
      locale={locale}
      actions={{ confirm: confirmTeilGrading, change: setTeilGradingBands }}
    />
  );
  return (
    <div className="rounded-[14px] border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[12.5px] font-medium uppercase tracking-[0.04em] text-muted">{decided ? t("source.TEACHER") : t("source.AI")}</div>
        <div className="tnum text-[22px] font-bold text-ink">
          {points === null ? "-" : teilPointsText(points, locale)} <span className="text-[14px] font-semibold text-muted">/ {teilPointsText(part.rawMax, locale)}</span>
        </div>
      </div>
      {decided ? (
        <p className="mt-1 text-[12.5px] text-muted">
          {grading.status === "CONFIRMED" ? t("source.aiConfirmed", { name: who }) : `${t("source.overridden", { name: who })}: ${grading.reason ?? ""}`}
        </p>
      ) : null}
      {grading.status === "PENDING" ? <p className="mt-3 text-[13.5px] text-muted">{t("result.pending")}</p> : null}
      {grading.status === "AI_FAILED" ? <p className="mt-3 text-[13.5px] text-ink-2">{t("courseResult.aiFailed", { reason: grading.aiError ?? "-" })}</p> : null}
      {proposal?.byRule === "EMPTY" ? <p className="mt-3 text-[13px] leading-5 text-ink-2">{t("courseResult.byRuleEMPTY")}</p> : null}

      {!canGrade ? (
        decided ? <BandLines part={part} bands={decided} t={t} locale={locale} /> : null
      ) : decided ? (
        <>
          <BandLines part={part} bands={decided} t={t} locale={locale} />
          <details className="mt-4 border-t border-line pt-4">
            <summary className="cursor-pointer text-[13px] font-medium text-ink underline underline-offset-2">{t("teilPanel.changeBands")}</summary>
            <div className="mt-3">{editor}</div>
          </details>
        </>
      ) : (
        <div className="mt-4 border-t border-line pt-4">
          {grading.status === "PENDING" ? <p className="mb-3 text-[12.5px] text-muted">{t("courseResult.gradeWithoutAi")}</p> : null}
          {editor}
        </div>
      )}
    </div>
  );
}

/** The AI's reading of the answer under the task: the Leitpunkt check and one line of advice. */
function Analysis({ proposal, t }: { proposal: TeilRubricProposal; t: T }) {
  const tone = { YES: "done", PARTLY: "warn", NO: "neutral" } as const;
  if (!proposal.contentPoints?.length && !proposal.advice) return null;
  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5">
      {proposal.contentPoints?.length ? (
        <table className="w-full text-left text-[13px]">
          <thead className="text-[12px] text-muted">
            <tr>
              <th className="py-1.5 pr-3 font-medium">{t("courseResult.colLeitpunkt")}</th>
              <th className="px-3 py-1.5 font-medium">{t("courseResult.colDone")}</th>
              <th className="py-1.5 pl-3 font-medium">{t("courseResult.colEvidence")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line align-top">
            {proposal.contentPoints.map((p, i) => (
              <tr key={i}>
                <td lang="de" className="py-2 pr-3 text-ink">
                  {p.point}
                </td>
                <td className="px-3 py-2">
                  <Dot tone={tone[p.done]}>{t(`courseResult.done${p.done}`)}</Dot>
                </td>
                <td lang="de" className="py-2 pl-3 italic text-ink-2">
                  {p.evidence || "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {proposal.advice && proposal.byRule !== "EMPTY" ? (
        <section>
          <h3 className="text-[12.5px] font-semibold text-muted">{t("courseResult.adviceTitle")}</h3>
          <p lang="de" className="mt-1 text-[14px] leading-[1.6] text-ink">
            {proposal.advice}
          </p>
        </section>
      ) : null}
    </div>
  );
}

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * One writing or speaking task of a Teil exam: the part and the task as the student saw it, the answer (the text with
 * its word count, the recording with its transcript, or a dialogue's exchange turn by turn), the AI's Leitpunkt check,
 * and on the right the bands.
 */
export function TeilTaskBlock({
  t,
  response,
  grading,
  part,
  tab,
  canGrade,
  nameOf,
  index,
  total,
  studentName,
  recording,
  dialog = null,
  locale,
  writingProcess = null,
}: {
  t: T;
  response: { id: string; answer: ItemAnswer | null; itemSnapshot: ItemSnapshot };
  grading: TeilPanelGrading | null;
  /** The frozen part this task fills; null when the snapshot names none (then there is nothing to grade here). */
  part: GradedPart | null;
  tab: string;
  canGrade: boolean;
  nameOf: Record<string, string>;
  /** 1-based position among the module's tasks. */
  index: number;
  total: number;
  studentName: string;
  recording: { src: string; words: TranscriptWord[]; text: string; noSpeech: boolean } | null;
  /** A dialogue's turns (dialogTurnsView); null for every other task. */
  dialog?: DialogTurnView[] | null;
  locale: PanelLocale;
  /** The writing process card (writing-process-card.tsx) under a written answer; null elsewhere. */
  writingProcess?: React.ReactNode;
}) {
  const snapshot = response.itemSnapshot;
  const speaking = snapshot.section === "SPEAKING";
  const typed = speaking && !!response.answer?.usedTextAlternative;
  const text = response.answer?.text ?? "";
  const partLabel = teilPartLabel(snapshot.teil?.part ?? part?.id ?? "");
  const proposal = grading?.teilProposal ?? null;
  return (
    <section id={`t-${response.id}`} className="grid scroll-mt-6 gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <p className="tnum text-[12.5px] font-semibold text-muted">{t("teilPanel.taskOf", { part: partLabel, n: index, total })}</p>
          <TaskPrompt prompt={snapshot.prompt} label={snapshot.teil?.title || t("result.taskLevel", { level: snapshot.level })} />
        </div>
        <div id={`rec-${response.id}`} className="scroll-mt-6 rounded-[14px] border border-line bg-surface p-5">
          {dialog ? (
            <DialogExchange turns={dialog} t={t} locale={locale} />
          ) : !speaking || typed ? (
            <>
              {typed ? <p className="mb-2 text-[12.5px] text-muted">{t("result.typedAlternative")}</p> : null}
              {text ? (
                <>
                  <p lang="de" className="whitespace-pre-line text-[15px] leading-[1.75] text-ink">
                    {text}
                  </p>
                  {!speaking ? <p className="tnum mt-3 text-[12.5px] text-muted">{t("result.words", { n: wordCount(text) })}</p> : null}
                </>
              ) : (
                <p className="text-[14px] text-muted">{t("result.noAnswer")}</p>
              )}
            </>
          ) : recording ? (
            <SpeakingEvidence src={recording.src} words={recording.words} text={recording.text} noSpeech={recording.noSpeech} name={studentName} />
          ) : (
            <p className="text-[14px] text-muted">{t("result.noRecording")}</p>
          )}
        </div>
        {proposal ? <Analysis proposal={proposal} t={t} /> : null}
        {writingProcess}
      </div>
      {grading && part ? <TeilGradingPanel t={t} grading={grading} part={part} responseId={response.id} tab={tab} canGrade={canGrade} nameOf={nameOf} locale={locale} /> : null}
    </section>
  );
}

/** The frozen part of a task, when it is a graded one with criteria. */
export function gradedPartOf(parts: readonly TeilFrozenPart[], partId: string | undefined): GradedPart | null {
  const part = parts.find((p) => p.id === partId);
  if (!part || !part.criteria || !isTeilProductiveScoring(part.scoring)) return null;
  return { id: part.id, scoring: part.scoring, criteria: part.criteria, rawMax: part.rawMax };
}
