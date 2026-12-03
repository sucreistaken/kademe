import { apiKeyMatches, offeredApiKey } from "@/lib/exam/integration";
import { integrationContext, type IntegrationContext } from "@/server/exam-integration";

/**
 * The machine API's gate: INTEGRATION_API_KEY must be set and offered
 * (`Authorization: Bearer <key>` or `X-Api-Key`), compared in constant time.
 * Answers the refusal as a Response, else the organisation and actor.
 */
export async function integrationGate(req: Request): Promise<{ ok: true; ctx: IntegrationContext } | { ok: false; res: Response }> {
  const expected = process.env.INTEGRATION_API_KEY;
  if (!expected) return { ok: false, res: Response.json({ error: "integration_disabled" }, { status: 503 }) };
  if (!apiKeyMatches(offeredApiKey(req.headers), expected)) return { ok: false, res: Response.json({ error: "unauthorized" }, { status: 401 }) };
  const ctx = await integrationContext();
  if (!ctx) return { ok: false, res: Response.json({ error: "integration_not_configured" }, { status: 503 }) };
  return { ok: true, ctx };
}
