import { describe, expect, it } from "vitest";
import { examStepBlocks } from "./exam-step-order";

describe("the invite wizard's exam step order", () => {
  it("puts a course test's settings (Teil modules, form) right under the course chips, above the school's own exams", () => {
    expect(examStepBlocks("course")).toEqual(["template", "course", "settings", "own"]);
  });

  it("does the same for the C1 Abschlusstest, picked among the course chips", () => {
    expect(examStepBlocks("teil")).toEqual(["template", "course", "settings", "own"]);
  });

  it("puts a ready exam's settings (claimed level, Teil modules, difficulty) right under the ready exams", () => {
    expect(examStepBlocks("template")).toEqual(["template", "settings", "course", "own"]);
  });

  it("puts an own exam's settings under the own exams, and none before a choice", () => {
    expect(examStepBlocks("own")).toEqual(["template", "course", "own", "settings"]);
    expect(examStepBlocks(null)).toEqual(["template", "course", "own"]);
  });
});
