import type { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { itemResponses } from "@/db/schema";
import { candidateJson } from "@/lib/candidate-safe";
import { readJson } from "@/lib/candidate-api";
import { checkSection } from "@/lib/exam-flow";
import { withExamCandidate } from "@/lib/exam-candidate-api";
import { isProctored } from "@/lib/proctor/policy";
import { parseChunk, type WritingChunk } from "@/lib/writing-process/log";
import { appendWritingChunks } from "@/server/writing-process";

type Body = { sectionPosition?: number; sequence?: number; chunks?: unknown };

/** At most this many chunks in one request (a tab that was offline sends its backlog in parts). */
const MAX_CHUNKS = 20;

/**
 * The writing process log of the open writing item: edits and head direction,
 * in ~10 second chunks (src/lib/client/writing-process.ts). Silent: the student
 * sees nothing of it. Read as text so `sendBeacon` on page leave works too.
 * Kept only for a proctored exam, whose rules tell the student it is recorded.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return withExamCandidate(
    req,
    params,
    async (request, ctx) => {
      const body = await readJson<Body>(request);
      if (!body || !Array.isArray(body.chunks) || typeof body.sequence !== "number") return candidateJson({ accepted: false });
      if (!isProctored(ctx.assessment.config.proctoring)) return candidateJson({ accepted: false });
      const section = await checkSection(ctx, body.sectionPosition);
      if (!section.ok) return candidateJson({ accepted: false, code: section.code });
      const [response] = await db
        .select({ id: itemResponses.id, snapshot: itemResponses.itemSnapshot })
        .from(itemResponses)
        .where(and(eq(itemResponses.sectionRunId, section.run.id), eq(itemResponses.sequence, body.sequence)));
      if (!response || response.snapshot.content.kind !== "WRITING") return candidateJson({ accepted: false });
      const chunks = body.chunks.slice(0, MAX_CHUNKS).map(parseChunk).filter((c): c is WritingChunk => c !== null);
      const { stored } = await appendWritingChunks({
        orgId: ctx.assessment.orgId,
        attemptId: section.run.attemptId,
        itemResponseId: response.id,
        evidenceRetentionDays: ctx.evidenceRetentionDays,
        chunks,
      });
      return candidateJson({ accepted: true, stored });
    },
    { limit: 120 },
  );
}
