import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyWebhookSignature } from "@/lib/exam/integration";

const h = vi.hoisted(() => ({
  rows: [] as Array<{ id: string; notifiedStatus: string | null; webhookAttempts: number }>,
  bodies: new Map<string, { status: string }>(),
  marks: [] as Array<{ id: string; set: Record<string, unknown> }>,
  touched: [] as string[][],
}));

vi.mock("@/server/exam-integration", () => ({
  webhookCandidates: async () => h.rows,
  statusBodyOf: async (row: { id: string }) => ({ candidateId: row.id, ...h.bodies.get(row.id) }),
  markWebhook: async (id: string, set: Record<string, unknown>) => void h.marks.push({ id, set }),
  touchRows: async (ids: string[]) => void h.touched.push(ids),
}));

import { dispatchWebhooks, webhookConfig } from "./exam-integration-webhook";

const NOW = new Date("2026-12-03T10:00:00Z");
const config = { url: "https://crm.example/api/webhooks/kademe", secret: "whsec" };

beforeEach(() => {
  h.rows = [];
  h.bodies.clear();
  h.marks = [];
  h.touched = [];
});

describe("webhookConfig", () => {
  it("needs both the URL and the secret", () => {
    expect(webhookConfig({ INTEGRATION_WEBHOOK_URL: "https://x" })).toBeNull();
    expect(webhookConfig({ INTEGRATION_WEBHOOK_URL: "https://x", INTEGRATION_WEBHOOK_SECRET: "s" })).toEqual({ url: "https://x", secret: "s" });
  });
});

describe("dispatchWebhooks", () => {
  it("does nothing without a configuration", async () => {
    expect(await dispatchWebhooks({ config: null })).toEqual({ disabled: true });
  });

  it("sends a signed event for a changed status, skips an unchanged or invited one, and backs off a failure", async () => {
    h.rows = [
      { id: "a", notifiedStatus: null, webhookAttempts: 0 },
      { id: "b", notifiedStatus: "graded", webhookAttempts: 0 },
      { id: "c", notifiedStatus: null, webhookAttempts: 0 },
      { id: "d", notifiedStatus: "submitted", webhookAttempts: 2 },
    ];
    h.bodies.set("a", { status: "graded" });
    h.bodies.set("b", { status: "graded" });
    h.bodies.set("c", { status: "invited" });
    h.bodies.set("d", { status: "reviewed" });
    const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const fetcher = async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, ...init });
      return JSON.parse(init.body).candidate.candidateId === "d" ? { ok: false, status: 502 } : { ok: true, status: 200 };
    };
    const summary = await dispatchWebhooks({ now: NOW, config, fetcher });
    expect(summary).toEqual({ scanned: 4, sent: 1, failed: 1, skipped: 2 });
    expect(calls.map((c) => JSON.parse(c.body).candidate.candidateId)).toEqual(["a", "d"]);
    expect(calls[0].url).toBe(config.url);
    expect(JSON.parse(calls[0].body)).toMatchObject({ event: "candidate.status", sentAt: NOW.toISOString(), candidate: { status: "graded" } });
    expect(verifyWebhookSignature("whsec", calls[0].body, calls[0].headers["x-kademe-signature"], NOW.getTime() / 1000)).toBe(true);
    expect(h.marks).toEqual([
      { id: "a", set: { notifiedStatus: "graded", webhookAttempts: 0, webhookNextAt: null, webhookLastError: null } },
      { id: "d", set: { webhookAttempts: 3, webhookNextAt: new Date(NOW.getTime() + 4 * 60_000), webhookLastError: "HTTP 502" } },
    ]);
    expect(h.touched).toEqual([["b", "c"]]);
  });

  it("counts a network error as a failure", async () => {
    h.rows = [{ id: "a", notifiedStatus: null, webhookAttempts: 0 }];
    h.bodies.set("a", { status: "submitted" });
    const summary = await dispatchWebhooks({ now: NOW, config, fetcher: async () => Promise.reject(new Error("ECONNREFUSED")) });
    expect(summary).toMatchObject({ failed: 1 });
    expect(h.marks[0].set).toMatchObject({ webhookAttempts: 1, webhookLastError: "ECONNREFUSED" });
  });
});
