import type { NextRequest } from "next/server";
import { candidateJson } from "@/lib/candidate-safe";
import { conflict, readJson } from "@/lib/candidate-api";
import { withExamCandidate } from "@/lib/exam-candidate-api";
import { checkWrite } from "@/lib/exam-flow";
import type { DialogTurnRequest, DialogTurnResponse } from "@/lib/exam/dialog-answer";
import { dialogRefusal, serveDialogTurn } from "@/server/dialog-turn";

/**
 * The partner's line of one dialogue turn (plan 2026-12-04 step 6, P1.2, D4 and D7). The line is decided once and
 * served at most twice, counted on the server under the answer's row lock, so a reload or a second tab cannot buy an
 * extra listen; the URL is short lived and names no item. The body carries the turn's timing and the URL (or, after
 * two failed loads, the line as text), never the script, the decision or its reason.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return withExamCandidate(req, params, async (request, ctx) => {
    const body = await readJson<Partial<DialogTurnRequest>>(request);
    const check = await checkWrite(ctx, body?.sectionPosition, body?.sequence);
    if (!check.ok) return conflict(ctx, check.code);
    const served = await serveDialogTurn(ctx, check.run, check.response, typeof body?.turn === "number" ? body.turn : NaN, { failedLoad: body?.failedLoad === true });
    if (!served.ok) return dialogRefusal(ctx, served.code);
    const out: DialogTurnResponse = {
      turn: served.turn,
      turns: served.turns,
      answerSeconds: served.answerSeconds,
      src: served.src,
      text: served.text,
      servesLeft: served.servesLeft,
      ...(served.live ? { live: served.live } : {}),
    };
    return candidateJson(out);
  });
}
