import type { NextRequest } from "next/server";
import { candidateJson } from "@/lib/candidate-safe";
import { checkWrite } from "@/lib/exam-flow";
import { createMediaAsset, dialogTurnTakes, normaliseMime, takeCount } from "@/lib/candidate-media";
import { getStorage } from "@/lib/storage";
import { badRequest, conflict, readJson } from "@/lib/candidate-api";
import { withExamCandidate } from "@/lib/exam-candidate-api";
import { dialogOf, dialogRecordingRefusal, dialogRefusal } from "@/server/dialog-turn";

/** How many part targets are handed out up front. More are fetched lazily. */
const PREFETCH_PARTS = 24;
/** A dialogue turn whose takes left this many uploads unfinished (reloads during the answer) takes no more. */
const DIALOG_UNFINISHED_TAKES = 2;

type Body = {
  /** Which section and item the tab is on. A mismatch is refused, never guessed. */
  sectionPosition?: number;
  sequence?: number;
  mime?: string;
  /** A dialogue's turn the recording answers (0-based); required for a dialogue item, ignored otherwise. */
  turn?: number;
};

/**
 * Opens the upload for a speaking answer before recording starts, so the first
 * chunk has somewhere to go the instant it is produced. `minPartBytes` tells
 * the recorder how much it may coalesce: object storage refuses parts under
 * 5 MiB, local disk takes every five second chunk as it arrives.
 *
 * A dialogue item (plan 2026-12-04 step 6, P1.3, D5) records one audio-only take
 * per turn: the turn must be served and still open, the mime must be audio
 * (default audio/webm), and the asset carries its turn so its completion lands
 * on that turn whenever it arrives.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  return withExamCandidate(req, params, async (request, ctx) => {
    const body = await readJson<Body>(request);
    const check = await checkWrite(ctx, body?.sectionPosition, body?.sequence);
    if (!check.ok) return conflict(ctx, check.code);
    const { run, response } = check;
    const content = response.itemSnapshot.content;
    if (content.kind !== "SPEAKING") return badRequest(ctx, "NOT_A_RECORDING");

    let mime: string;
    let dialogTurn: number | undefined;
    if (dialogOf(response.itemSnapshot)) {
      const refusal = dialogRecordingRefusal(response, body?.turn);
      if (refusal) return dialogRefusal(ctx, refusal);
      mime = normaliseMime(body?.mime, "audio/webm");
      if (!mime.split(";")[0].trim().toLowerCase().startsWith("audio/")) return dialogRefusal(ctx, "NOT_AUDIO");
      dialogTurn = body!.turn!;
      // One take per turn; a failed take does not count, so a broken upload can be recorded again. A take still
      // uploading while the turn is open (the page was reloaded during the answer) does not use the turn up: one more
      // recording is allowed, never a second one (a finished take, or two unfinished ones, end it).
      const takes = await dialogTurnTakes(response.id, dialogTurn);
      if (takes.finished >= 1 || takes.uploading >= DIALOG_UNFINISHED_TAKES) return conflict(ctx, "TAKES_EXHAUSTED");
    } else {
      // Enforced on the server's own count, because the client's counter starts
      // at zero on every reload.
      if ((await takeCount(response.id)) >= content.maxTakes) return conflict(ctx, "TAKES_EXHAUSTED");
      mime = normaliseMime(body?.mime, "video/webm");
    }

    const asset = await createMediaAsset(ctx, run, response, mime, dialogTurn === undefined ? {} : { dialogTurn });
    const storage = getStorage();
    const targets = await storage.signPartUrls(
      asset.storageKey,
      asset.uploadId!,
      Array.from({ length: PREFETCH_PARTS }, (_, i) => i + 1),
    );
    return candidateJson({
      uploadRef: asset.id,
      mime,
      minPartBytes: storage.minPartBytes,
      proxy: targets[0]?.proxy ?? true,
      partTargets: targets,
    });
  });
}
