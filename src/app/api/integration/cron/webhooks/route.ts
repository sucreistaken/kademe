import type { NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { dispatchWebhooks } from "@/server/exam-integration-webhook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Delivers the CRM's status webhooks (src/server/exam-integration-webhook.ts).
 * Meant to run every minute with the other cron endpoints, behind the same
 * CRON_SECRET; idempotent (a delivered status is not sent again).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const offered = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!safeEqual(offered, secret)) return Response.json({ error: "forbidden" }, { status: 403 });
  const now = new Date();
  return Response.json({ at: now.toISOString(), webhooks: await dispatchWebhooks({ now }) });
}
