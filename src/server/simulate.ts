import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { itemResponses } from "@/db/schema";
import { pCorrect } from "@/lib/exam/adaptive";
import { answerFor } from "@/lib/exam/key-answer";
import type { ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
import { candidateSafe } from "@/lib/candidate-safe";
import { closeDialogTurn, dialogOf, serveDialogTurn } from "@/server/dialog-turn";
import {
  checkWrite,
  closeSectionRun,
  commitAnswer,
  currentSection,
  getConsentText,
  hasConsented,
  loadState,
  recordConsent,
  recordDeviceCheck,
  recordSecondSittingCheck,
  resolveExamToken,
  startSection,
  workingAttempt,
  type CandidateState,
} from "@/lib/exam-flow";

/**
 * A scripted student, for the seed's demo data and for `pnpm verify:exam`.
 *
 * It drives the same functions the API routes call, in process, and answers
 * each objective item correctly with the Rasch probability for its ability.
 * It reads the key from the database to do that, which only a script on the
 * server can; the point is to exercise the engine end to end, not to model a
 * real student's mistakes.
 */

export type SimulatedStudent = {
  theta: number;
  rng: () => number;
  writing?: (snapshot: ItemSnapshot) => string;
  speaking?: (snapshot: ItemSnapshot) => string;
  /** Called with every state the flow returns, for assertions. */
  onState?: (state: CandidateState) => void;
  /**
   * Called with every dialogue turn's serve and close result as the routes would send it (through `candidateSafe`),
   * for assertions. A dialogue is answered turn by turn: each turn served (no transcription: budget 0) and closed with
   * `speaking`'s text, then committed.
   */
  onDialogBody?: (body: unknown) => void;
  /**
   * Answers a dialogue item in place of the loop above: the caller drives its turns itself (the verify script through
   * the candidate routes, with recordings). The item is committed once it returns.
   */
  dialogue?: (item: { position: number; sequence: number; responseId: string; snapshot: ItemSnapshot }) => Promise<void>;
  /** Stop after this many sections (to leave an exam half done). */
  stopAfterSections?: number;
  skipDeviceCheckGate?: boolean;
  /**
   * Answers an objective item in place of the Rasch draw (the verify script's own answers, e.g. a short answer typed
   * with a slip). Returning undefined keeps the draw. Ids are the key's own; they are aliased as for the draw.
   */
  objective?: (snapshot: ItemSnapshot) => ItemAnswer | undefined;
};

/** The key as an answer lives in key-answer.ts now; re-exported for the scripts that import it from here. */
export { answerFor };

export async function simulateStudent(rawToken: string, student: SimulatedStudent) {
  const resolved = await resolveExamToken(rawToken);
  if (!resolved.ok) throw new Error(`token does not resolve: ${resolved.problem}`);
  const ctx = resolved.ctx;
  if (!(await hasConsented(ctx.assessment.id))) {
    const text = await getConsentText(ctx);
    await recordConsent(ctx, text.id, "127.0.0.1", "kademe-simulator");
  }
  const { attempt } = await workingAttempt(ctx.assessment.id);
  if (student.skipDeviceCheckGate !== false) await recordDeviceCheck(attempt.id);

  let sectionsDone = 0;
  let lastSection: string | null = null;
  for (let guard = 0; guard < 400; guard++) {
    const state = await loadState(ctx);
    student.onState?.(state);
    if (state.step === "DONE") return state;
    if (state.step === "CHECK" && state.teil?.sitting === 2 && student.skipDeviceCheckGate !== false) {
      // A two-sitting Teil exam asks for the device check again before its second sitting (no browser here).
      await recordSecondSittingCheck(attempt.id);
      continue;
    }
    if (state.step === "SECTION_INTRO") {
      if (lastSection !== null) sectionsDone++;
      if (student.stopAfterSections !== undefined && sectionsDone >= student.stopAfterSections) return state;
      const started = await startSection(ctx, state.current!.position);
      if (!started.ok) throw new Error(`section start refused: ${started.code}`);
      lastSection = state.current!.section;
      continue;
    }
    if (state.step === "ITEM" && state.current?.nav?.review) {
      // A navigable section ends from its review step, as the finish button does.
      const current = await currentSection(ctx);
      if (!current?.run) throw new Error("review step without an open section");
      await closeSectionRun(current.run.id, "SUBMIT");
      continue;
    }
    if (state.step !== "ITEM" || !state.current?.item) throw new Error(`unexpected step ${state.step}`);
    const { position } = state.current;
    const sequence = state.current.item.sequence;
    const check = await checkWrite(ctx, position, sequence);
    if (!check.ok) throw new Error(`write refused: ${check.code}`);
    const [row] = await db
      .select()
      .from(itemResponses)
      .where(and(eq(itemResponses.sectionRunId, check.run.id), eq(itemResponses.sequence, sequence)));
    const snap = row.itemSnapshot;
    const dialog = dialogOf(snap);
    if (dialog && student.dialogue) {
      await student.dialogue({ position, sequence, responseId: row.id, snapshot: snap });
      await commitAnswer(ctx, check.run, check.response, undefined);
      continue;
    }
    if (dialog) {
      for (let turn = 0; turn < dialog.key.turns.length; turn++) {
        const at = async () => (await db.select().from(itemResponses).where(eq(itemResponses.id, row.id)))[0];
        const served = await serveDialogTurn(ctx, check.run, await at(), turn, { budgetMs: 0 });
        student.onDialogBody?.(candidateSafe(served));
        if (!served.ok) throw new Error(`dialogue turn ${turn} refused: ${served.code}`);
        const closed = await closeDialogTurn(ctx, check.run, await at(), turn, student.speaking?.(snap) ?? null);
        student.onDialogBody?.(candidateSafe(closed));
        if (!closed.ok) throw new Error(`dialogue turn ${turn} not closed: ${closed.code}`);
      }
      // The turns are the answer; the commit closes the item without writing it.
      await commitAnswer(ctx, check.run, check.response, undefined);
      continue;
    }
    let answer: ItemAnswer;
    if (snap.content.kind === "WRITING") answer = { text: student.writing?.(snap) ?? "" };
    else if (snap.content.kind === "SPEAKING")
      answer = { text: student.speaking?.(snap) ?? "", usedTextAlternative: true };
    else answer = student.objective?.(snap) ?? answerFor(snap, student.rng() < pCorrect(student.theta, snap.difficulty));
    // The browser answers with the aliased ids it was shown; do the same.
    const al = (id: string) => row.presentation.alias?.[id] ?? id;
    if (answer.choiceIds) answer.choiceIds = answer.choiceIds.map(al);
    if (answer.matches) answer.matches = Object.fromEntries(Object.entries(answer.matches).map(([k, v]) => [k, al(v)]));
    await commitAnswer(ctx, check.run, check.response, answer);
  }
  throw new Error("simulation did not finish");
}
