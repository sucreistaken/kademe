import type { NextRequest } from "next/server";
import { findIntegrationCandidate, statusBodyOf } from "@/server/exam-integration";
import { integrationGate } from "../../auth";

export const dynamic = "force-dynamic";

/** GET /api/integration/candidates/{id}: status and result of one candidate (the webhook's body, for polling). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await integrationGate(req);
  if (!gate.ok) return gate.res;
  const { id } = await params;
  const row = await findIntegrationCandidate(gate.ctx.orgId, id);
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(await statusBodyOf(row));
}
