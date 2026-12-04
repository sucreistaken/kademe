import { describe, expect, it } from "vitest";
import {
  bandPoints,
  confirmableBands,
  isTeilProductiveScoring,
  parseTeilBands,
  resolveTeilTask,
  taskPoints,
  teilRuleProposal,
  TEIL_CRITERION_LABEL_DE,
  TEIL_RUBRIC_CRITERIA,
  TEIL_TEACHER_ONLY_CRITERIA,
  type TeilGradingView,
  type TeilProductiveScoring,
  type TeilRubricProposal,
} from "./rubric";
import { teilPart, TEIL_TEMPLATE } from "./template";

const proposal = (scoring: TeilProductiveScoring, bands: Record<string, number | null>): TeilRubricProposal => ({
  kind: "TEIL_RUBRIC",
  scoring,
  criteria: Object.entries(bands).map(([id, band]) => ({ id, band, rationale: "r" })),
  advice: "a",
});

describe("criteria", () => {
  it("every productive template part names exactly its scoring kind's criteria, and they add up to its raw maximum", () => {
    const productive = TEIL_TEMPLATE.filter((p) => isTeilProductiveScoring(p.scoring));
    expect(productive).toHaveLength(30);
    for (const p of productive) {
      const scoring = p.scoring as TeilProductiveScoring;
      expect(Object.keys(p.criteria!), `${p.level} ${p.id}`).toEqual([...TEIL_RUBRIC_CRITERIA[scoring]]);
      const sum = Object.values(p.criteria!).reduce((a, b) => a + b, 0);
      expect(sum, `${p.level} ${p.id}`).toBeCloseTo(p.rawMax, 9);
      // All bands 4 gives the part's maximum.
      expect(taskPoints(p.criteria!, Object.fromEntries(TEIL_RUBRIC_CRITERIA[scoring].map((id) => [id, 4])))).toBeCloseTo(p.rawMax, 9);
    }
  });

  it("every criterion has a German label, and the teacher-only ones are criteria", () => {
    for (const ids of Object.values(TEIL_RUBRIC_CRITERIA)) for (const id of ids) expect(TEIL_CRITERION_LABEL_DE[id], id).toBeTruthy();
    const all = new Set(Object.values(TEIL_RUBRIC_CRITERIA).flat());
    for (const id of TEIL_TEACHER_ONLY_CRITERIA) expect(all.has(id)).toBe(true);
    expect(JSON.stringify(TEIL_CRITERION_LABEL_DE)).not.toContain("\u2014");
  });
});

describe("points", () => {
  it("bandPoints and taskPoints", () => {
    expect(bandPoints(3, 12)).toBe(9);
    const a1w2 = teilPart("A1", "W2")!;
    expect(taskPoints(a1w2.criteria!, { task_content: 4, coherence: 4, lexis: 4, grammar: 4, register: 4 })).toBe(40);
    const b1s1 = teilPart("B1", "S1")!;
    expect(taskPoints(b1s1.criteria!, { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: 0 })).toBe(2.6875);
  });

  it("is null while a criterion has no band", () => {
    const b1s1 = teilPart("B1", "S1")!;
    expect(taskPoints(b1s1.criteria!, { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: null })).toBeNull();
    expect(taskPoints(b1s1.criteria!, { task_content: 3 })).toBeNull();
  });
});

describe("parseTeilBands", () => {
  const ok = { task_content: "3", coherence: 2, lexis: 4, grammar: 0, register: 1 };

  it("takes every criterion as a whole band 0-4", () => {
    expect(parseTeilBands("W_TEXT", ok)).toEqual({ ok: true, bands: { task_content: 3, coherence: 2, lexis: 4, grammar: 0, register: 1 } });
  });

  it.each([
    ["band 5", { ...ok, lexis: 5 }],
    ["band -1", { ...ok, lexis: -1 }],
    ["band 2.5", { ...ok, lexis: 2.5 }],
    ["a missing criterion", { task_content: 3, coherence: 2, lexis: 4, grammar: 0 }],
    ["an unknown criterion", { ...ok, fluency: 2 }],
    ["an empty string", { ...ok, register: "" }],
  ])("refuses %s", (_, raw) => {
    expect(parseTeilBands("W_TEXT", raw).ok).toBe(false);
  });
});

describe("confirmableBands", () => {
  it("is the proposal's bands, or null while a teacher-only criterion is null", () => {
    const full = proposal("S_MONOLOGUE", { task_content: 3, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: 3 });
    expect(confirmableBands("S_MONOLOGUE", full)).toEqual({ task_content: 3, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: 3 });
    expect(confirmableBands("S_MONOLOGUE", proposal("S_MONOLOGUE", { task_content: 3, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: null }))).toBeNull();
    expect(confirmableBands("S_MONOLOGUE", null)).toBeNull();
  });
});

describe("resolveTeilTask", () => {
  const view = (status: TeilGradingView["status"], p: TeilRubricProposal | null, bands: Record<string, number> | null = null): TeilGradingView => ({
    status,
    teilProposal: p,
    teilBands: bands ? { bands } : null,
  });
  const aiNoIntelligibility = proposal("S_MONOLOGUE", { task_content: 3, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: null });

  it("PENDING and AI_FAILED have no proposal", () => {
    expect(resolveTeilTask("S_MONOLOGUE", view("PENDING", null))).toMatchObject({ proposed: false, complete: false, decided: false });
    expect(resolveTeilTask("S_MONOLOGUE", view("AI_FAILED", aiNoIntelligibility))).toMatchObject({ proposed: false, complete: false });
    expect(resolveTeilTask("S_MONOLOGUE", null).proposed).toBe(false);
  });

  it("AI_PROPOSED without intelligibility is proposed but not complete", () => {
    const r = resolveTeilTask("S_MONOLOGUE", view("AI_PROPOSED", aiNoIntelligibility));
    expect(r).toMatchObject({ proposed: true, complete: false, decided: false });
    expect(r.bands.intelligibility).toBeNull();
    expect(r.bands.task_content).toBe(3);
  });

  it("CONFIRMED with the teacher's bands is decided; the teacher's band wins over the proposal's", () => {
    const r = resolveTeilTask("S_MONOLOGUE", view("CONFIRMED", aiNoIntelligibility, { task_content: 4, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: 3 }));
    expect(r).toMatchObject({ proposed: true, complete: true, decided: true });
    expect(r.bands).toEqual({ task_content: 4, coherence_fluency: 2, lexis: 2, grammar: 2, intelligibility: 3 });
  });

  it("works for a dialogue task (step 6)", () => {
    const p = proposal("S_DIALOGUE", { task_content: 2, interaction: 3, lexis: 2, grammar: 2, intelligibility_fluency: null });
    const ai = resolveTeilTask("S_DIALOGUE", view("AI_PROPOSED", p));
    expect(ai).toMatchObject({ proposed: true, complete: false });
    const done = resolveTeilTask("S_DIALOGUE", view("OVERRIDDEN", p, { task_content: 2, interaction: 3, lexis: 2, grammar: 2, intelligibility_fluency: 1 }));
    expect(done.decided).toBe(true);
    expect(taskPoints(teilPart("B1", "S3")!.criteria!, done.bands)).toBeCloseTo((2 / 4) * 3.75 + (3 / 4) * 4.5 + (2 / 4) * 2.25 * 2 + (1 / 4) * 2.25, 9);
  });
});

describe("teilRuleProposal", () => {
  it.each(Object.keys(TEIL_RUBRIC_CRITERIA) as TeilProductiveScoring[])("%s: every band 0, teacher-only too, by rule", (scoring) => {
    const p = teilRuleProposal(scoring);
    expect(p.kind).toBe("TEIL_RUBRIC");
    expect(p.byRule).toBe("EMPTY");
    expect(p.criteria.map((c) => c.id)).toEqual([...TEIL_RUBRIC_CRITERIA[scoring]]);
    expect(p.criteria.every((c) => c.band === 0)).toBe(true);
    expect(confirmableBands(scoring, p)).not.toBeNull();
    expect(JSON.stringify(p)).not.toContain("\u2014");
    expect(p.wordCount).toBe(scoring.startsWith("W_") ? 0 : undefined);
  });
});
