import { WEBHOOK_MAX_ATTEMPTS, WEBHOOK_STATUSES, webhookBackoffMs, webhookSignature, type CandidateStatusBody } from "@/lib/exam/integration";
import { markWebhook, statusBodyOf, touchRows, webhookCandidates } from "@/server/exam-integration";

/**
 * The outgoing webhook to the CRM (docs/INTEGRATION.md). Run every minute by
 * POST /api/integration/cron/webhooks: each integration candidate whose status
 * changed since the last delivered event gets one signed POST with the same
 * body as GET /api/integration/candidates/{id}. A failure waits 1, 2, 4, ...
 * minutes (at most 6 hours) and gives up after WEBHOOK_MAX_ATTEMPTS; the CRM
 * still has the GET for polling. Without INTEGRATION_WEBHOOK_URL and
 * INTEGRATION_WEBHOOK_SECRET nothing is sent.
 */

export type WebhookConfig = { url: string; secret: string };

export function webhookConfig(env: Record<string, string | undefined>): WebhookConfig | null {
  const url = env.INTEGRATION_WEBHOOK_URL?.trim();
  const secret = env.INTEGRATION_WEBHOOK_SECRET?.trim();
  if (!url || !secret) return null;
  return { url, secret };
}

export type WebhookEvent = { event: "candidate.status"; sentAt: string; candidate: CandidateStatusBody };

export type DispatchSummary = { scanned: number; sent: number; failed: number; skipped: number };

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

export async function deliverWebhook(config: WebhookConfig, event: WebhookEvent, fetcher: Fetch = fetch, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const body = JSON.stringify(event);
  try {
    const res = await fetcher(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-kademe-event": event.event,
        "x-kademe-signature": webhookSignature(config.secret, body, Math.floor(now.getTime() / 1000)),
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? { ok: true } : { ok: false, error: `HTTP ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function dispatchWebhooks(options: { now?: Date; limit?: number; config?: WebhookConfig | null; fetcher?: Fetch } = {}): Promise<DispatchSummary | { disabled: true }> {
  const config = options.config === undefined ? webhookConfig(process.env) : options.config;
  if (!config) return { disabled: true };
  const now = options.now ?? new Date();
  const rows = await webhookCandidates(now, WEBHOOK_MAX_ATTEMPTS, options.limit ?? 50);
  const summary: DispatchSummary = { scanned: rows.length, sent: 0, failed: 0, skipped: 0 };
  const unchanged: string[] = [];
  for (const row of rows) {
    const body = await statusBodyOf(row, now);
    if (!WEBHOOK_STATUSES.includes(body.status) || body.status === row.notifiedStatus) {
      unchanged.push(row.id);
      summary.skipped++;
      continue;
    }
    const r = await deliverWebhook(config, { event: "candidate.status", sentAt: now.toISOString(), candidate: body }, options.fetcher, now);
    if (r.ok) {
      summary.sent++;
      await markWebhook(row.id, { notifiedStatus: body.status, webhookAttempts: 0, webhookNextAt: null, webhookLastError: null }, now);
    } else {
      summary.failed++;
      const failures = row.webhookAttempts + 1;
      await markWebhook(row.id, { webhookAttempts: failures, webhookNextAt: new Date(now.getTime() + webhookBackoffMs(failures)), webhookLastError: r.error.slice(0, 500) }, now);
    }
  }
  // Rows with nothing to say go to the back of the queue, so a large batch of waiting students cannot starve the others.
  await touchRows(unchanged, now);
  return summary;
}
