import type { NextRequest } from "next/server";
import { candidateJson } from "@/lib/candidate-safe";
import { conflict, readJson } from "@/lib/candidate-api";
import { withExamCandidate } from "@/lib/exam-candidate-api";
import { checkWrite } from "@/lib/exam-flow";
import type { DialogTextRequest, DialogTextResponse } from "@/lib/exam/dialog-answer";
import { dialogRefusal, liveMoveText } from "@/server/dialog-turn";

/**
 * "Show text" of a live partner's line at B2 and C1 (spec 2026-12-11, decision 3): the line of a served move as text,
 * stored as used for the teacher. Only for a live dialogue; the script's lines never come out here.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return withExamCandidate(req, params, async (request, ctx) => {
    const body = await readJson<Partial<DialogTextRequest>>(request);
    const check = await checkWrite(ctx, body?.sectionPosition, body?.sequence);
    if (!check.ok) return conflict(ctx, check.code);
    const shown = await liveMoveText(check.response, typeof body?.turn === "number" ? body.turn : NaN);
    if (!shown.ok) return dialogRefusal(ctx, shown.code);
    const out: DialogTextResponse = { text: shown.text };
    return candidateJson(out);
  });
}
