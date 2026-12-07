import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ctx: { assessment: { id: "a1", orgId: "o1", solution: "HIRING" }, candidate: { id: "c1", fullName: null as string | null, email: null as string | null }, locale: "tr" },
  saveSelfName: vi.fn(async () => true),
  consentText: vi.fn(async () => ({ id: "ct-hiring", version: 2, body: { tr: "İşe alım metni", en: "Hiring text" } })),
  loadState: vi.fn(async () => ({ step: "INFO" })),
  recordConsent: vi.fn(async () => undefined),
  hasConsented: vi.fn(async () => false),
  getConsentText: vi.fn(async () => {
    throw new Error("the core text must not be read for a solution that names its own");
  }),
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/candidate-context", () => ({
  getConsentText: h.getConsentText,
  hasConsented: h.hasConsented,
  recordConsent: h.recordConsent,
}));
vi.mock("@/lib/candidate-api", () => ({
  withSolution: (req: unknown, _params: unknown, handler: (r: unknown, c: unknown, s: unknown) => unknown) =>
    handler(req, h.ctx, { candidate: { consentText: h.consentText, loadState: h.loadState } }),
  badRequest: (_ctx: unknown, code: string) => new Response(JSON.stringify({ error: code }), { status: 400 }),
  clientIp: () => "127.0.0.1",
  userAgent: () => "test",
  readJson: async (req: Request) => req.json(),
}));
vi.mock("@/server/self-name", () => ({ saveSelfName: h.saveSelfName }));

import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const params = Promise.resolve({ token: "t".repeat(43) });

beforeEach(() => {
  h.consentText.mockClear();
  h.recordConsent.mockClear();
  h.saveSelfName.mockClear();
  h.loadState.mockClear();
});

describe("consent route", () => {
  it("shows the copy the solution names for this invitation", async () => {
    const res = await GET(new NextRequest("http://localhost/api/c/x/consent"), { params });
    expect(await res.json()).toMatchObject({ version: 2, body: "İşe alım metni" });
    expect(h.consentText).toHaveBeenCalledTimes(1);
  });

  it("says whether consent is on record as `consented`, which candidateJson never strips (`accepted` was stripped)", async () => {
    const get = async () => (await GET(new NextRequest("http://localhost/api/c/x/consent"), { params })).json();
    h.hasConsented.mockResolvedValueOnce(false);
    expect(await get()).toEqual({ version: 2, body: "İşe alım metni", consented: false });
    h.hasConsented.mockResolvedValueOnce(true);
    expect(await get()).toEqual({ version: 2, body: "İşe alım metni", consented: true });
  });

  it("records exactly that text's id", async () => {
    const res = await POST(new NextRequest("http://localhost/api/c/x/consent", { method: "POST", body: JSON.stringify({ accepted: true }) }), { params });
    expect(res.status).toBe(200);
    expect(h.recordConsent).toHaveBeenCalledWith(h.ctx, "ct-hiring", "127.0.0.1", "test", "tr");
  });

  it("records the language of the text the student was shown: English for German, Spanish and Arabic", async () => {
    for (const locale of ["de", "es", "ar"]) {
      h.recordConsent.mockClear();
      const ctx = { ...h.ctx, locale };
      h.ctx = ctx;
      await POST(new NextRequest("http://localhost/api/c/x/consent", { method: "POST", body: JSON.stringify({ accepted: true }) }), { params });
      expect(h.recordConsent).toHaveBeenCalledWith(ctx, "ct-hiring", "127.0.0.1", "test", "en");
    }
    h.ctx = { ...h.ctx, locale: "tr" };
  });

  it("records Turkish when a student in another language opened the Turkish text, and ignores that choice for English", async () => {
    h.ctx = { ...h.ctx, locale: "de" };
    await POST(new NextRequest("http://localhost/api/c/x/consent", { method: "POST", body: JSON.stringify({ accepted: true, shown: "tr" }) }), { params });
    expect(h.recordConsent).toHaveBeenLastCalledWith(h.ctx, "ct-hiring", "127.0.0.1", "test", "tr");
    h.ctx = { ...h.ctx, locale: "en" };
    await POST(new NextRequest("http://localhost/api/c/x/consent", { method: "POST", body: JSON.stringify({ accepted: true, shown: "tr" }) }), { params });
    expect(h.recordConsent).toHaveBeenLastCalledWith(h.ctx, "ct-hiring", "127.0.0.1", "test", "en");
    h.ctx = { ...h.ctx, locale: "tr" };
  });

  it("shows the English text to a German student", async () => {
    h.ctx = { ...h.ctx, locale: "de" };
    const res = await GET(new NextRequest("http://localhost/api/c/x/consent"), { params });
    expect(await res.json()).toMatchObject({ body: "Hiring text" });
    h.ctx = { ...h.ctx, locale: "tr" };
  });
});

/** A nameless link (the invite wizard's "Link oluştur", 2026-12-07): the student's own name comes with the consent. */
describe("consent route: the name of a nameless link", () => {
  const post = (body: Record<string, unknown>) => POST(new NextRequest("http://localhost/api/c/x/consent", { method: "POST", body: JSON.stringify(body) }), { params });
  const examCtx = (fullName: string | null, locale = "tr") => ({ assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM" }, candidate: { id: "c1", fullName, email: null as string | null }, locale });
  const before = h.ctx;

  afterEach(() => {
    h.ctx = before;
  });

  it("saves the typed name and e-mail first, then records the consent with the named student", async () => {
    h.ctx = examCtx(null);
    const res = await post({ accepted: true, fullName: " ayşe  yılmaz ", email: "ayse@ornek.com" });
    expect(res.status).toBe(200);
    expect(h.saveSelfName).toHaveBeenCalledWith(h.ctx, { ok: true, fullName: "Ayşe Yılmaz", email: "ayse@ornek.com" });
    expect(h.saveSelfName.mock.invocationCallOrder[0]).toBeLessThan(h.recordConsent.mock.invocationCallOrder.at(-1)!);
    // The state is read for the named student, so the next step is never the details form.
    expect(h.ctx.candidate).toMatchObject({ fullName: "Ayşe Yılmaz", email: "ayse@ornek.com" });
  });

  it("takes the name alone: the e-mail is optional", async () => {
    h.ctx = examCtx(null, "de");
    expect((await post({ accepted: true, fullName: "Ingrid Weber", email: "" })).status).toBe(200);
    expect(h.saveSelfName).toHaveBeenCalledWith(h.ctx, { ok: true, fullName: "Ingrid Weber", email: null });
  });

  it("refuses a missing name or a wrong e-mail and records nothing", async () => {
    for (const [body, code] of [
      [{ accepted: true }, "STUDENT_NAME_REQUIRED"],
      [{ accepted: true, fullName: "A" }, "STUDENT_NAME_REQUIRED"],
      [{ accepted: true, fullName: "Can Demir", email: "can@" }, "STUDENT_EMAIL_INVALID"],
    ] as const) {
      h.ctx = examCtx(null);
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: code });
    }
    expect(h.saveSelfName).not.toHaveBeenCalled();
    expect(h.recordConsent).not.toHaveBeenCalled();
  });

  it("still asks for the consent box before the name", async () => {
    h.ctx = examCtx(null);
    const res = await post({ fullName: "Can Demir" });
    expect(await res.json()).toEqual({ error: "CONSENT_REQUIRED" });
    expect(h.saveSelfName).not.toHaveBeenCalled();
  });

  it("asks nothing of a named student, and never renames one", async () => {
    h.ctx = examCtx("Deniz Kaya");
    expect((await post({ accepted: true, fullName: "Someone Else" })).status).toBe(200);
    expect(h.saveSelfName).not.toHaveBeenCalled();
    expect(h.ctx.candidate.fullName).toBe("Deniz Kaya");
    expect(h.recordConsent).toHaveBeenCalledTimes(1);
  });

  it("asks nothing of another solution's invitation without a name", async () => {
    h.ctx = { ...examCtx(null), assessment: { id: "a1", orgId: "o1", solution: "HIRING" } };
    expect((await post({ accepted: true })).status).toBe(200);
    expect(h.saveSelfName).not.toHaveBeenCalled();
  });
});
