import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Teil placement through `recomputeResult` and the old CEFR grader of `runGrading` (plan 2026-12-04-teil-placement,
 * P1.5 and P1.6): the database and the grader are mocked, so this checks what the functions read and write, not SQL.
 * The cap itself is tested in exam/teil/placement-estimate.test.ts. Invented content only.
 */

const h = vi.hoisted(() => ({
  /** Rows each awaited statement answers, in order. */
  results: [] as unknown[][],
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  jobs: [] as Array<{ task: string; section: string }>,
}));

vi.mock("@/db", () => {
  const statement = () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "leftJoin", "innerJoin", "where", "limit", "onConflictDoNothing", "onConflictDoUpdate", "returning", "orderBy"]) chain[name] = () => chain;
    chain.values = (values: Record<string, unknown>) => {
      h.inserts.push(values);
      return chain;
    };
    chain.set = (values: Record<string, unknown>) => {
      h.updates.push(values);
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(h.results.shift() ?? []).then(resolve, reject);
    return chain;
  };
  return { db: { select: statement, insert: statement, update: statement } };
});
vi.mock("@/lib/ai-runs", () => ({ callJson: vi.fn() }));
vi.mock("@/lib/queue", () => ({ enqueueGrading: async () => undefined }));
vi.mock("@/lib/exam/grade-answer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exam/grade-answer")>()),
  gradeAnswer: async (job: { task: string; section: string }) => {
    h.jobs.push(job);
    return { status: "UNPARSEABLE", error: "stub", model: null, runId: null, calls: 1 };
  },
}));

import { defaultBlueprint } from "./exam/blueprint";
import type { ComputedResult } from "./exam/result";
import { freezeTeilPlacement, teilPlacementSnapshot } from "./exam/teil/placement";
import type { ItemSnapshot } from "./exam/types";
import { gradingTaskText, recomputeResult, runGrading } from "./exam-results";

const placement = teilPlacementSnapshot(defaultBlueprint("PLACEMENT"), freezeTeilPlacement());

beforeEach(() => {
  h.results = [];
  h.inserts = [];
  h.updates = [];
  h.jobs = [];
});

describe("recomputeResult for a Teil placement", () => {
  const head = (snapshot: unknown) => [{ attempt: { id: "att-1", assessmentId: "as-1", completedAt: null, terminatedAt: null }, exam: { mode: "PLACEMENT", claimedLevel: null, blueprintSnapshot: snapshot } }];
  const run = (section: string, mean: number) => ({ id: `run-${section}`, section, submittedAt: new Date("2026-12-04T09:00:00Z"), completion: "COMPLETE", thetaMean: mean, thetaSd: 0.3, stopReason: null });
  const objective = (mean: number) => ["GRAMMAR", "READING", "LISTENING"].map((s) => run(s, mean));
  /** The old path reads: the attempt, the runs, the gradings, the objective answers, the stored result. */
  const queue = (snapshot: unknown, mean: number, stored: unknown[] = []) => {
    h.results = [head(snapshot), objective(mean), [], [], stored];
  };
  const writtenComputed = () => (h.inserts[0] as { computed: ComputedResult }).computed;

  it("reads a pooled estimate of 2.1 as C1, sublevel C1.2, and marks the placement capped", async () => {
    queue(placement, 2.1);
    await recomputeResult("att-1");
    const computed = writtenComputed();
    expect(computed.skills.READING?.level).toBe("C1");
    expect(computed.overall).toBe("C1");
    expect(computed.placement).toMatchObject({ sublevel: "C1.2", cappedAtC1: true });
    expect(computed.teil).toBeUndefined();
    expect(JSON.stringify(computed)).not.toContain('"C2"');
  });

  it("keeps a teacher's overall C2", async () => {
    queue(placement, 2.1, [{ status: "AWAITING_REVIEW", overallOverride: "C2", skillOverrides: {} }]);
    await recomputeResult("att-1");
    expect(writtenComputed().overall).toBe("C2");
    expect(writtenComputed().skills.READING?.level).toBe("C1");
  });

  it("leaves an old placement's C2 as it was", async () => {
    queue(defaultBlueprint("PLACEMENT"), 2.1);
    await recomputeResult("att-1");
    expect(writtenComputed().overall).toBe("C2");
    expect(writtenComputed().placement?.cappedAtC1).toBeUndefined();
  });
});

describe("the old grader's task text (P1.6)", () => {
  const speaking = (steps?: Array<{ text: string; answerSeconds: number }>) =>
    ({
      id: "i1",
      section: "SPEAKING",
      level: "A2",
      difficulty: -1.5,
      type: "SPEAKING_PROMPT",
      skillTag: "speaking.monologue",
      stimulusId: null,
      orderInStimulus: 0,
      prompt: "Erzählen Sie von Ihrem Wochenende.",
      content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 90, maxTakes: 1, ...(steps ? { steps } : {}) },
      key: { kind: "NONE" },
      rubric: { contentPoints: [] },
      points: 1,
      stimulus: null,
    }) as unknown as ItemSnapshot;
  const gradingRow = (snapshot: ItemSnapshot) => ({
    grading: { id: "grading-1", status: "PENDING", taskLevel: "A2" },
    response: { id: "resp-1", sectionRunId: "run-1", itemSnapshot: snapshot, answer: { text: "Am Samstag war ich im Park.", usedTextAlternative: true } },
    run: { id: "run-1" },
    attempt: { id: "attempt-1" },
    assessment: { locale: "tr" },
    exam: { mode: "PLACEMENT", blueprintSnapshot: placement },
    org: { id: "org-1" },
  });

  it("gives a speaking task with three sub-questions each on its own line after the prompt", async () => {
    const steps = [
      { text: "Wo waren Sie?", answerSeconds: 30 },
      { text: "Mit wem?", answerSeconds: 30 },
      { text: "Was hat Ihnen gefallen?", answerSeconds: 30 },
    ];
    h.results = [[gradingRow(speaking(steps))]];
    await runGrading("grading-1");
    expect(h.jobs[0].task).toBe("Erzählen Sie von Ihrem Wochenende.\nWo waren Sie?\nMit wem?\nWas hat Ihnen gefallen?");
  });

  it("gives a task without sub-questions exactly its prompt, as before", async () => {
    h.results = [[gradingRow(speaking())]];
    await runGrading("grading-1");
    expect(h.jobs[0].task).toBe("Erzählen Sie von Ihrem Wochenende.");
    expect(gradingTaskText(speaking([]))).toBe("Erzählen Sie von Ihrem Wochenende.");
    const writing = { prompt: "Schreiben Sie eine E-Mail.", content: { kind: "WRITING", aboutWords: 40 } } as unknown as ItemSnapshot;
    expect(gradingTaskText(writing)).toBe("Schreiben Sie eine E-Mail.");
  });
});
