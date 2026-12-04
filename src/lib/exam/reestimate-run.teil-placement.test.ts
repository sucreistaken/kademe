import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultBlueprint } from "./blueprint";
import { freezeTeilPlacement, teilPlacementSnapshot } from "./teil/placement";
import { teilPlacementObservation, teilPlacementPosterior } from "./teil/placement-estimate";
import { eap } from "./adaptive";
import type { ItemSnapshot } from "./types";

/**
 * A Teil placement section re-estimated after a teacher changed a score (plan 2026-12-04-teil-placement, P1.3): the same
 * rule as at its close (`teilPlacementRunEstimate`). The database is a stand-in that answers queued rows and records
 * the writes. Invented content only.
 */
const h = vi.hoisted(() => ({ results: [] as unknown[][], updates: [] as Array<Record<string, unknown>> }));
vi.mock("@/db", () => {
  const statement = () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "innerJoin", "where", "limit"]) chain[name] = () => chain;
    chain.set = (values: Record<string, unknown>) => {
      h.updates.push(values);
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown) => Promise.resolve(h.results.shift() ?? []).then(resolve);
    return chain;
  };
  return { db: { select: statement, update: statement } };
});

import { reestimateRun, teilPlacementRunEstimate } from "./reestimate-run";

const ids = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const response = (id: string, sequence: number, left: number, difficulty: number, score: number | null) => ({
  id,
  sequence,
  answeredAt: new Date(),
  score,
  itemSnapshot: {
    id,
    section: "LISTENING",
    level: "B1",
    difficulty,
    type: "MATCHING",
    skillTag: "listening.gist",
    stimulusId: null,
    orderInStimulus: 0,
    prompt: "",
    content: { kind: "MATCHING", left: ids(left, "l").map((x) => ({ id: x, text: x })), right: ids(left + 2, "r").map((x) => ({ id: x, text: x })) },
    key: { kind: "MATCHING", pairs: {} },
    rubric: null,
    points: 1,
    stimulus: null,
  } as unknown as ItemSnapshot,
});

const PRIOR = { mean: -0.5, sd: 1.5 };
const rows = [response("b", 2, 8, 0.5, 0.25), response("a", 1, 10, -0.5, 0.8), response("c", 3, 6, 0.5, null)];
const section = (snapshot: { sections: Array<{ section: string }> }) => snapshot.sections.find((s) => s.section === "LISTENING")!;

beforeEach(() => {
  h.results = [];
  h.updates = [];
});

describe("teilPlacementRunEstimate", () => {
  it("is teilPlacementPosterior from the placement prior, with a trajectory in sequence order that ends there", () => {
    const tp = teilPlacementSnapshot(defaultBlueprint("PLACEMENT"), freezeTeilPlacement());
    const { posterior, trajectory } = teilPlacementRunEstimate(rows, section(tp) as never);
    expect(posterior).toEqual(teilPlacementPosterior(rows, PRIOR));
    expect(trajectory.map((t) => t.id)).toEqual(["a", "b"]);
    expect(trajectory[0].mean).toBeCloseTo(eap([teilPlacementObservation(rows[1].itemSnapshot, 0.8)], PRIOR).mean, 9);
    expect(trajectory[1].mean).toBeCloseTo(posterior.mean, 9);
  });
});

describe("reestimateRun", () => {
  const run = { id: "run-H", attemptId: "att-1", section: "LISTENING", navigable: true };

  it("writes a Teil placement section's estimate by the placement rule, and its trajectory", async () => {
    const snapshot = teilPlacementSnapshot(defaultBlueprint("PLACEMENT"), freezeTeilPlacement());
    h.results = [[run], [{ exam: { blueprintSnapshot: snapshot, mode: "PLACEMENT", claimedLevel: null } }], rows];
    await reestimateRun("run-H");
    const expected = teilPlacementPosterior(rows, PRIOR);
    expect(h.updates[0]).toEqual({ thetaMean: expected.mean, thetaSd: expected.sd });
    expect(h.updates.slice(1).map((u) => Object.keys(u))).toEqual([
      ["thetaAfter", "seAfter"],
      ["thetaAfter", "seAfter"],
    ]);
  });

  it("keeps an old placement on today's estimate", async () => {
    h.results = [[run], [{ exam: { blueprintSnapshot: defaultBlueprint("PLACEMENT"), mode: "PLACEMENT", claimedLevel: null } }], rows];
    await reestimateRun("run-H");
    expect(h.updates[0].thetaMean).not.toBeCloseTo(teilPlacementPosterior(rows, PRIOR).mean, 3);
  });
});
