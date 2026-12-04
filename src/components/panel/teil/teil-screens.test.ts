import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

// The screens import the result actions, which import the database and the exam flow: nothing below touches them.
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", orgId: "o1", role: "MANAGER" }) }));
vi.mock("@/lib/exam-results", () => ({ recomputeResult: async () => undefined, finalizeResult: async () => ({ ok: true }) }));
vi.mock("@/lib/exam-flow", () => ({ finishAttempt: async () => undefined }));
vi.mock("@/server/proctoring", () => ({ recomputeIntegrity: async () => undefined }));
vi.mock("@/server/result-review", async (original) => ({ ...(await original<Record<string, unknown>>()), loadAcceptances: async () => ({}) }));

import { IntegrityPanel } from "@/components/panel/result/integrity-panel";
import { managerMessagesFor, managerT } from "@/i18n/manager";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil, type ResolvedTeilConfig } from "@/lib/exam/teil/config";
import type { TeilRubricProposal } from "@/lib/exam/teil/rubric";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { TeilResultPage } from "./teil-result-page";

// The real provider types `children` as required, which createElement's third argument cannot satisfy.
const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
const html = (locale: "de" | "en" | "tr", node: ReactNode) =>
  renderToStaticMarkup(createElement(Provider, { locale, timeZone: "Europe/Berlin", messages: managerMessagesFor(locale) as unknown as Record<string, unknown> }, node));
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const ALL: TeilSkill[] = ["L", "SB", "H", "W", "S"];
const SECTIONS = ["READING", "GRAMMAR", "LISTENING", "WRITING", "SPEAKING"];
const part = (p: string, skill: TeilSkill, points: number | null, max: number, over: Partial<TeilPartInput> = {}): TeilPartInput => ({
  part: p,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served: true,
  right: points ?? 0,
  wrong: points === null ? 0 : max - points,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
  ...over,
});
/** The plan's F3 example (B1, raw L 20/30, H 24/30, SB 18/24, W 38/50, S 34/50): total 145.67 of 200, Bestanden. */
const F3: TeilPartInput[] = [
  part("L1", "L", 6, 8),
  part("L2", "L", 7, 10),
  part("L3", "L", 7, 12),
  part("SB1", "SB", 9, 12),
  part("SB2", "SB", 9, 12),
  part("H1", "H", 7, 8),
  part("H2", "H", 8, 10),
  part("H3", "H", 9, 12),
  part("W1", "W", 16, 20),
  part("W2", "W", 15, 20),
  part("W3", "W", 7, 10),
  part("S1", "S", 4, 5),
  part("S2", "S", 14, 20),
  part("S3", "S", 10, 15),
  part("S4", "S", 6, 10),
];
const computed = (over: Partial<TeilResultInput> = {}, status: ComputedResult["status"] = "READY"): ComputedResult => ({
  skills: {},
  overall: null,
  pooled: null,
  status,
  verification: null,
  teil: computeTeilResult({ purpose: "FINAL", level: "B1", modules: ALL, states: { L: "SAT", SB: "SAT", H: "SAT", W: "SAT", S: "SAT" }, parts: F3, close: null, ended: true, ...over }),
});

const at = (h: number) => new Date(Date.UTC(2026, 11, 4, h));
const run = (section: string, i: number, over: Record<string, unknown> = {}) => ({
  id: `run-${section}`,
  attemptId: "t1",
  section,
  orderIndex: i,
  startedAt: at(8 + i),
  submittedAt: at(9 + i),
  completion: "COMPLETED",
  stopReason: null,
  thetaMean: null,
  thetaSd: null,
  navigable: true,
  stimulusPlays: {},
  ...over,
});
const speakingProposal: TeilRubricProposal = {
  kind: "TEIL_RUBRIC",
  scoring: "S_MONOLOGUE",
  criteria: [
    { id: "task_content", band: 3, rationale: "Aufgabe weitgehend erfüllt." },
    { id: "coherence_fluency", band: 2, rationale: "Wenig Konnektoren." },
    { id: "lexis", band: 3, rationale: "Passend." },
    { id: "grammar", band: 2, rationale: "Fehler bei Nebensätzen." },
    { id: "intelligibility", band: null, rationale: "" },
  ],
  advice: "Mehr Konnektoren nutzen.",
};
const speaking = { id: "rs2", sectionRunId: "run-SPEAKING", sequence: 1, score: null, answer: {}, itemSnapshot: { prompt: "Erzählen Sie von Ihrem Wochenende.", level: "B1", section: "SPEAKING", type: "SPEAKING_PROMPT", teil: { part: "S2", format: "AUDIO", title: "Sprechen 2" } } };
const short = (id: string, sequence: number, answer: string, score: number) => ({
  id,
  sectionRunId: "run-LISTENING",
  sequence,
  score,
  answer: { text: answer },
  itemSnapshot: { prompt: "Wohin geht Herr Lang?", level: "B1", section: "LISTENING", type: "SHORT_TEXT", key: { kind: "SHORT_TEXT", accepted: ["Bahnhof"] }, content: { kind: "SHORT_TEXT", maxChars: 40 }, teil: { part: "H3", format: "SHORT" } },
});

const view = (over: { config?: ResolvedTeilConfig; computed?: ComputedResult | null; status?: string; finalOutcome?: string | null; runs?: unknown[]; responses?: unknown[]; gradings?: unknown[]; completedAt?: Date | null; skillOverrides?: Record<string, unknown> } = {}) => {
  const config = over.config ?? freezeTeil("FINAL", "B1", ALL);
  return {
    assessment: { id: "a1", mode: "COURSE_TEST", blueprintName: "Abschlusstest B1", blueprintSnapshot: { teil: config, proctoring: { preset: "OFF" } } },
    candidate: { id: "c1", fullName: "Anna Muster" },
    attempt: { id: "t1", createdAt: at(7), startedAt: at(8), completedAt: over.completedAt === undefined ? at(14) : over.completedAt, terminatedAt: null, integrityOutcome: null, integritySummary: null },
    result: {
      id: "r1",
      status: over.status ?? "AWAITING_REVIEW",
      computed: over.computed === undefined ? computed() : over.computed,
      skillOverrides: over.skillOverrides ?? {},
      finalOutcome: over.finalOutcome ?? null,
      finalizedAt: null,
      releasedAt: null,
    },
    sections: SECTIONS,
    runs: over.runs ?? SECTIONS.map((s, i) => run(s, i)),
    responses: over.responses ?? [],
    gradings: over.gradings ?? [],
    gradingRevs: [],
    resultRevs: [],
    media: [],
    mediaUrls: {},
    transcripts: [],
    nameOf: {},
  };
};
const user = { id: "u1", orgId: "o1", email: "m@x", name: "M", role: "MANAGER" } as never;
const page = async (v: ReturnType<typeof view>, sp: Record<string, string> = {}, locale: "de" | "en" | "tr" = "de") =>
  html(locale, await TeilResultPage({ user, locale, view: v as never, teil: v.assessment.blueprintSnapshot.teil, row: undefined, problems: [], feedback: null, sp, id: "a1" }));

describe("TeilResultPage, the F3 example", () => {
  it("leads with the decision, the total of 200 and the band, then modules and parts in German", async () => {
    const out = text(await page(view()));
    expect(out).toContain("Anna Muster");
    expect(out).toContain("Vorläufig: Bestanden");
    expect(out).toContain("145,6 / 200 Punkte · 72,8 %");
    for (const word of ["Lesen", "Sprachbausteine", "Hören", "Schreiben", "Sprechen", "Rohpunkte", "Mindestpunkte", "Lesen 1", "Hauptgedanke, Zusammenfassung", "Weiter im Kurs B2.1"]) expect(out, word).toContain(word);
    expect(out).toContain("26,6 / 40");
    // A Teil result never shows a CEFR level.
    expect(out).not.toContain("Gesamtniveau");
  });

  it("writes the total the panel language's way", async () => {
    expect(text(await page(view(), {}, "en"))).toContain("145.6 / 200 points · 72.8%");
    expect(text(await page(view(), {}, "tr"))).toContain("145,6 / 200 puan · %72,8");
  });

  it("has one filled button, finalize, and it may work once nothing blocks", async () => {
    const out = await page(view());
    expect(out.match(/text-on-brand/g)?.length).toBe(1);
    expect(out).toMatch(/<button type="submit" aria-describedby="finalize-why" class="[^"]*">Ergebnis abschließen/);
    expect(text(out)).toContain("Alles ist erledigt.");
  });

  it("shows a productive part's bands per criterion", async () => {
    const parts = F3.map((p) =>
      p.part === "W1"
        ? {
            ...p,
            criteria: [
              { id: "task_content", band: 3, points: 4.5, max: 6 },
              { id: "coherence", band: 4, points: 4, max: 4 },
            ],
          }
        : p,
    );
    const out = await page(view({ computed: computed({ parts }) }));
    expect(out).toContain('title="Aufgabenerfüllung und Inhalt: 3 / 4"');
    expect(text(out)).toContain("3 · 4");
  });
});

describe("TeilResultPage at the threshold", () => {
  it("139.96 reads Nicht bestanden and 139,9, never 140,0", async () => {
    const parts = [part("L1", "L", 28, 40), part("SB1", "SB", 14, 20), part("H1", "H", 28, 40), part("W1", "W", 34.96, 50), part("S1", "S", 35, 50)];
    const out = text(await page(view({ computed: computed({ parts }) })));
    expect(out).toContain("Vorläufig: Nicht bestanden");
    expect(out).toContain("139,9");
    expect(out).toContain("Gesamt 139,9, zum Bestehen sind mindestens 140 nötig.");
    expect(out).not.toContain("140,0");
  });
});

describe("TeilResultPage, open and waiting", () => {
  const firstSitting = F3.map((p) => (p.skill === "W" || p.skill === "S" ? { ...p, served: false, points: null } : p));
  const b2 = freezeTeil("FINAL", "B2", ALL);

  it("an open result names the modules not sat, offers both ways to close, and holds finalize back", async () => {
    const out = await page(view({ computed: computed({ parts: firstSitting, states: { L: "SAT", SB: "SAT", H: "SAT" } }), runs: SECTIONS.slice(0, 3).map((s, i) => run(s, i)) }));
    const words = text(out);
    expect(words).toContain("Offen: Module nicht abgelegt");
    expect(words).toContain("Schreiben, Sprechen: nicht abgelegt");
    expect(words).toContain("Als Teilprüfung abschließen");
    expect(words).toContain("Als nicht bestanden abschließen");
    expect(words).toContain("Nicht abgelegt: Schreiben, Sprechen. Schließen Sie zuerst das Ergebnis ab.");
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Ergebnis abschließen/);
  });

  it("a B2 attempt between its sittings offers to end the second sitting", async () => {
    const runs = SECTIONS.slice(0, 3).map((s, i) => run(s, i));
    const pending = computed({ level: "B2", parts: firstSitting, states: { L: "SAT", SB: "SAT", H: "SAT" }, ended: false });
    const words = text(await page(view({ config: b2, computed: pending, runs, completedAt: null })));
    expect(words).toContain("Wartet auf Sitzung 2");
    expect(words).toContain("Zweite Sitzung jetzt beenden");
    expect(words).not.toContain("Als Teilprüfung abschließen");
  });
});

describe("TeilResultPage, grading and short answers", () => {
  it("the speaking tab shows the bands with intelligibility left to the teacher and the button waiting for it", async () => {
    const pending = computed({ parts: F3.map((p) => (p.part === "S2" ? { ...p, points: null } : p)) }, "AWAITING_REVIEW");
    const gradings = [{ id: "g1", itemResponseId: "rs2", status: "AI_PROPOSED", teilProposal: speakingProposal, teilBands: null, aiError: null, reason: null, decidedBy: null, updatedAt: at(15) }];
    const out = await page(view({ computed: pending, responses: [speaking], gradings }), { tab: "SPEAKING" });
    const words = text(out);
    expect(words).toContain("Sprechen 2 · Aufgabe 1 von 1");
    expect(words).toContain("Verständlichkeit und Aussprache");
    expect(words).toContain("Hören Sie die Aufnahme und legen Sie das Band selbst fest.");
    expect(out).toContain('href="#rec-rs2"');
    expect(words).toContain("KI: 3");
    expect(words).toContain("Wählen Sie für jedes Kriterium ein Band.");
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Vorschlag bestätigen|<button[^>]*disabled=""[^>]*>Bänder speichern/);
  });

  it("keeps the band form's total and button in a sticky footer at the bottom of the column", async () => {
    const gradings = [{ id: "g1", itemResponseId: "rs2", status: "AI_PROPOSED", teilProposal: speakingProposal, teilBands: null, aiError: null, reason: null, decidedBy: null, updatedAt: at(15) }];
    const out = await page(view({ responses: [speaking], gradings }), { tab: "SPEAKING" });
    expect(out).toMatch(/<div data-editor-footer="" class="sticky bottom-0[^"]*bg-surface[^"]*"><p[^>]*>Summe: [^<]*<\/p><div[^>]*><button type="submit"/);
    // The AI proposed: its band stands under each criterion and no "not yet" line opens the form.
    expect(text(out)).not.toContain("Die KI hat noch keine Bänder vorgeschlagen.");
  });

  it("says once at the top that the AI has not proposed, instead of no AI band under every criterion", async () => {
    const decided = { bands: { task_content: 3, coherence: 3, lexis: 3, grammar: 3, intelligibility_pronunciation: 3 } };
    const teacherOnly = [{ id: "g1", itemResponseId: "rs2", status: "OVERRIDDEN", teilProposal: null, teilBands: decided, aiError: null, reason: "ohne KI", decidedBy: null, updatedAt: at(15) }];
    const words = text(await page(view({ responses: [speaking], gradings: teacherOnly }), { tab: "SPEAKING" }));
    expect(words.match(/Die KI hat noch keine Bänder vorgeschlagen\./g)).toHaveLength(1);
    expect(words).not.toContain("Kein KI-Band");
    // While the AI is on its way the card above the form already says so: no second line, still none per criterion.
    const pending = [{ ...teacherOnly[0], status: "PENDING", teilBands: null, reason: null }];
    const waiting = text(await page(view({ responses: [speaking], gradings: pending }), { tab: "SPEAKING" }));
    expect(waiting).toContain("KI-Vorschlag ist unterwegs");
    expect(waiting).not.toContain("Die KI hat noch keine Bänder vorgeschlagen.");
    expect(waiting).not.toContain("Kein KI-Band");
    expect(text(await page(view({ responses: [speaking], gradings: teacherOnly }), { tab: "SPEAKING" }, "tr"))).toContain("AI henüz bant önermedi.");
  });

  it("lists short answers the key did not take, with accept and checked", async () => {
    const shortCheck = computed();
    shortCheck.teil = { ...shortCheck.teil!, shortCheck: { unmatched: 1, decisive: true, checked: false } };
    const out = text(await page(view({ computed: shortCheck, responses: [short("h1", 1, "Rathaus", 0), short("h2", 2, "Bahnhof", 1)] })));
    expect(out).toContain("Kurzantworten prüfen (1)");
    expect(out).toContain("Rathaus");
    expect(out).not.toContain("Bahnhof ");
    expect(out).toContain("Als richtig akzeptieren");
    expect(out).toContain("Als geprüft markieren");
    expect(out).toContain("1 Kurzantworten warten auf eine Prüfung.");
  });

  // A1 Schreiben 1: an invented form, two fields typed, one of them not in the key.
  const form = {
    id: "wf",
    sectionRunId: "run-WRITING",
    sequence: 1,
    score: 0.5,
    answer: { gaps: { g1: "Anna", g2: "Hamburgg" } },
    itemSnapshot: {
      prompt: "Füllen Sie das Formular aus.\n\nVorname: {{g1}}\nWohnort: {{g2}}",
      level: "A1",
      section: "WRITING",
      type: "GAP_FILL",
      skillTag: "writing.form",
      content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
      key: { kind: "GAP", answers: { g1: ["Anna"], g2: ["Hamburg"] } },
      teil: { part: "W1", format: "FORM", title: "Schreiben 1" },
    },
  };
  const a1 = freezeTeil("VERIFICATION", "A1", ["W"]);

  it("lists a form's unmatched field with its gap, so accepting it takes that field only", async () => {
    const out = await page(view({ config: a1, responses: [form] }));
    expect(text(out)).toContain("Hamburgg");
    expect(text(out)).toContain("Schreiben 1");
    expect(out).toMatch(/name="gapId" value="g2"/);
  });

  it("the Schreiben tab reviews the form by its key and keeps the task count to the graded tasks", async () => {
    const task = { id: "wt", sectionRunId: "run-WRITING", sequence: 2, score: null, answer: { text: "Liebe Anna, ich komme am Samstag." }, itemSnapshot: { prompt: "Schreiben Sie eine Nachricht.", level: "A1", section: "WRITING", type: "WRITING_PROMPT", teil: { part: "W2", format: "TEXT", title: "Schreiben 2" } } };
    const out = await page(view({ config: a1, responses: [form, task] }), { tab: "WRITING" });
    const words = text(out);
    expect(out).toMatch(/name="gapId" value="g2"/);
    expect(words).toContain("Schreiben 2 · Aufgabe 1 von 1");
    expect(words).not.toContain("Schreiben 1 · Aufgabe");
  });
});

describe("IntegrityPanel with two sittings", () => {
  const frame = (id: string, h: number) => ({ id, trigger: "REFERENCE", kind: "WEBCAM_FRAME", capturedAt: at(h) });
  const panel = (evidence: unknown[]) =>
    renderToStaticMarkup(
      createElement(IntegrityPanel, {
        t: managerT("de"),
        view: { events: [], evidence, sessions: [], urls: { r1: "https://x/r1.jpg", r2: "https://x/r2.jpg" } } as never,
        summary: null,
        proctored: true,
        assessmentId: "a1",
        outcome: null,
        canDecide: true,
        startedAt: at(8).getTime(),
        endedAt: at(16).getTime(),
        sections: [],
      }),
    );

  it("shows both reference frames, each with its day and time", () => {
    const out = panel([frame("r1", 8), frame("r2", 13)]);
    expect(out).toContain("https://x/r1.jpg");
    expect(out).toContain("https://x/r2.jpg");
    // Day and month as Intl writes them in the school's zone (UTC+3), then the clock time.
    expect(text(out)).toMatch(/Referenzbild 1 · 04\D12 11:00/);
    expect(text(out)).toMatch(/Referenzbild 2 · 04\D12 16:00/);
  });

  it("keeps today's single frame as it was", () => {
    const out = panel([frame("r1", 8)]);
    expect(out).toContain("https://x/r1.jpg");
    expect(out).not.toContain("reference-frames");
    expect(text(out)).toContain("Referenzbild: Identität mit bloßem Auge vergleichen");
  });
});

describe("the Teil result screen's copy", () => {
  it("never writes an em dash", async () => {
    const emDash = String.fromCharCode(0x2014);
    for (const locale of ["de", "en", "tr"] as const) expect(await page(view(), {}, locale)).not.toContain(emDash);
  });
});
