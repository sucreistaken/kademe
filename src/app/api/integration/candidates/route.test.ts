import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ctx: { orgId: "org-1", actorId: "user-1" } as { orgId: string; actorId: string } | null,
  create: vi.fn(),
  find: vi.fn(),
  status: vi.fn(),
}));

vi.mock("@/server/exam-integration", () => ({
  integrationContext: async () => h.ctx,
  createOrReuseCandidate: h.create,
  findIntegrationCandidate: h.find,
  statusBodyOf: h.status,
}));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { GET } from "./[id]/route";

const body = { externalId: "lead-1", firstName: "Ayşe", lastName: "Yılmaz", email: "a@example.com", claimedLevel: "B1" };
const post = (headers: Record<string, string>, payload: unknown = body) =>
  POST(new NextRequest("http://localhost/api/integration/candidates", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof payload === "string" ? payload : JSON.stringify(payload) }));
const statusBody = { candidateId: "c-1", externalId: "lead-1", status: "invited", link: "http://x/a/t", expiresAt: "2026-12-17T00:00:00.000Z", startedAt: null, completedAt: null, result: null, reportUrl: "http://x/exam/students/a-1" };

beforeEach(() => {
  vi.stubEnv("INTEGRATION_API_KEY", "key-123");
  h.ctx = { orgId: "org-1", actorId: "user-1" };
  h.create.mockReset();
  h.find.mockReset();
  h.status.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/integration/candidates", () => {
  it("is closed while no key is configured", async () => {
    vi.stubEnv("INTEGRATION_API_KEY", "");
    expect((await post({ authorization: "Bearer key-123" })).status).toBe(503);
  });

  it("refuses a wrong or missing key before reading the body", async () => {
    expect((await post({ authorization: "Bearer nope" })).status).toBe(401);
    expect((await post({})).status).toBe(401);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("answers 400 with the fields for a bad body", async () => {
    const res = await post({ "x-api-key": "key-123" }, { ...body, email: "x" });
    expect(res.status).toBe(400);
    expect((await res.json()).details[0].field).toBe("email");
    expect((await post({ "x-api-key": "key-123" }, "{")).status).toBe(400);
  });

  it("creates (201) and reuses (200) with the parsed request", async () => {
    h.create.mockResolvedValueOnce({ ok: true, created: true, body: statusBody }).mockResolvedValueOnce({ ok: true, created: false, body: statusBody });
    const a = await post({ authorization: "Bearer key-123" });
    expect(a.status).toBe(201);
    expect(await a.json()).toMatchObject({ candidateId: "c-1", link: "http://x/a/t", created: true });
    expect(h.create.mock.calls[0][1]).toMatchObject({ externalId: "lead-1", examKey: "level-check:B1", fullName: "Ayşe Yılmaz" });
    expect((await post({ authorization: "Bearer key-123" })).status).toBe(200);
  });

  it("answers 409 when the bank cannot serve the exam", async () => {
    h.create.mockResolvedValueOnce({ ok: false, code: "COVERAGE" });
    expect((await post({ authorization: "Bearer key-123" })).status).toBe(409);
  });

  it("answers 503 when no organisation or actor can be resolved", async () => {
    h.ctx = null;
    expect((await post({ authorization: "Bearer key-123" })).status).toBe(503);
  });
});

describe("GET /api/integration/candidates/{id}", () => {
  const get = (id: string, key = "key-123") => GET(new NextRequest(`http://localhost/api/integration/candidates/${id}`, { headers: { authorization: `Bearer ${key}` } }), { params: Promise.resolve({ id }) });

  it("returns the status body of the organisation's candidate", async () => {
    h.find.mockResolvedValueOnce({ id: "c-1" });
    h.status.mockResolvedValueOnce(statusBody);
    const res = await get("c-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(statusBody);
    expect(h.find).toHaveBeenCalledWith("org-1", "c-1");
  });

  it("answers 404 for an unknown id and 401 for a wrong key", async () => {
    h.find.mockResolvedValueOnce(null);
    expect((await get("nope")).status).toBe(404);
    expect((await get("c-1", "bad")).status).toBe(401);
  });
});
