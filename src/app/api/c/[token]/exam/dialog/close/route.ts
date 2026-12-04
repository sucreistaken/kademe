import type { NextRequest } from "next/server";
import { candidateJson } from "@/lib/candidate-safe";
import { conflict, readJson } from "@/lib/candidate-api";
import { withExamCandidate } from "@/lib/exam-candidate-api";
import { checkWrite } from "@/lib/exam-flow";
import type { DialogCloseRequest } from "@/lib/exam/dialog-answer";
import { closeDialogTurn, dialogRefusal } from "@/server/dialog-turn";

/**
 * Closes a served dialogue turn without a recording (plan 2026-12-04 step 6, P1.2, D16): with the text typed after a
 * failed recording, or as "go on without an answer" when `text` is absent. A turn with a recording is refused; a
 * repeated close changes nothing. The recording itself is attached by the upload's completion, never here.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return withExamCandidate(req, params, async (request, ctx) => {
    const body = await readJson<Partial<DialogCloseRequest>>(request);
    const check = await checkWrite(ctx, body?.sectionPosition, body?.sequence);
    if (!check.ok) return conflict(ctx, check.code);
    const turn = typeof body?.turn === "number" ? body.turn : NaN;
    const closed = await closeDialogTurn(ctx, check.run, check.response, turn, typeof body?.text === "string" ? body.text : null);
    if (!closed.ok) return dialogRefusal(ctx, closed.code);
    return candidateJson({ closed: true, turn });
  });
}
