import type { NextRequest } from "next/server";
import { parseCandidateRequest } from "@/lib/exam/integration";
import { createOrReuseCandidate } from "@/server/exam-integration";
import { integrationGate } from "../auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/integration/candidates (docs/INTEGRATION.md): an exam link for
 * one person of the CRM. 201 with a new invitation, 200 when the same
 * externalId and exam already had one (the same candidate, and the same link
 * while it still opens the exam). Nothing is e-mailed: the CRM sends the link.
 */
export async function POST(req: NextRequest) {
  const gate = await integrationGate(req);
  if (!gate.ok) return gate.res;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = parseCandidateRequest(body);
  if (!parsed.ok) return Response.json({ error: "invalid_request", details: parsed.errors }, { status: 400 });
  try {
    const r = await createOrReuseCandidate(gate.ctx, parsed.value);
    if (!r.ok) {
      const status = r.code === "COVERAGE" ? 409 : 500;
      return Response.json({ error: r.code.toLowerCase() }, { status });
    }
    return Response.json({ ...r.body, created: r.created }, { status: r.created ? 201 : 200 });
  } catch (error) {
    console.error("[integration] create candidate failed", error);
    return Response.json({ error: "internal" }, { status: 500 });
  }
}
