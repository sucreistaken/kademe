import type { NextRequest } from "next/server";
import { candidateJson } from "@/lib/candidate-safe";
import { hasConsented, recordConsent } from "@/lib/candidate-context";
import { consentShownLocale } from "@/lib/consent-locale";
import { badRequest, clientIp, readJson, userAgent, withSolution } from "@/lib/candidate-api";
import { asksSelfName, readSelfName } from "@/lib/student-name";
import { saveSelfName } from "@/server/self-name";

/**
 * The exact consent copy on screen, with the version that will be recorded.
 * The solution names the text. `consented` says whether consent is already on
 * record (named so candidateJson keeps it: `accepted` is an internal field).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  return withSolution(req, params, async (_req, ctx, solution) => {
    const text = await solution.candidate.consentText(ctx);
    return candidateJson({
      version: text.version,
      body: text.body[consentShownLocale(ctx.locale, text.body)],
      consented: await hasConsented(ctx.assessment.id),
    });
  });
}

/**
 * Records which version of the consent copy was accepted, when, and from where.
 * A year later this is what proves what the candidate actually agreed to.
 *
 * A nameless link (the invite wizard's "Link oluştur", 2026-12-07) asks the
 * student's name on the same screen: it comes with the consent and is saved
 * first (required; the e-mail optional), so no exam starts without a name.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  return withSolution(req, params, async (request, ctx, solution) => {
    const body = await readJson<{ accepted?: boolean; shown?: string; fullName?: unknown; email?: unknown }>(request);
    if (!body?.accepted) {
      return badRequest(ctx, "CONSENT_REQUIRED");
    }
    if (asksSelfName(ctx)) {
      const typed = readSelfName(body, ctx.locale);
      if (!typed.ok) return badRequest(ctx, typed.code);
      // False only when another tab named the student first: either way the row has a name now.
      await saveSelfName(ctx, typed);
      ctx.candidate = { ...ctx.candidate, fullName: typed.fullName, email: typed.email ?? ctx.candidate.email };
    }
    if (!(await hasConsented(ctx.assessment.id))) {
      const text = await solution.candidate.consentText(ctx);
      // The record names the language of the text the student read: English for a
      // student in German, Spanish or Arabic, Turkish if they opened the Turkish text.
      const shown = consentShownLocale(ctx.locale, text.body, body.shown);
      await recordConsent(ctx, text.id, clientIp(request), userAgent(request), shown);
    }
    return candidateJson(await solution.candidate.loadState(ctx));
  });
}
