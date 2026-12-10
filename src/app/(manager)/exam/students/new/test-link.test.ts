import { describe, expect, it } from "vitest";
import { testExamName, testRow } from "./test-link";

describe("test link", () => {
  it("names the link with the school's day and time", () => {
    // 22:05 UTC is already the next morning in Istanbul (UTC+3).
    expect(testExamName(new Date("2026-12-11T22:05:00Z"), "Europe/Istanbul")).toBe("Test 2026-12-12 01:05");
    expect(testExamName(new Date("2026-12-11T13:32:00Z"), "UTC")).toBe("Test 2026-12-11 13:32");
  });

  it("is one named row without an e-mail or a claim", () => {
    expect(testRow(new Date("2026-12-11T13:32:00Z"), "UTC")).toEqual({ line: 1, fullName: "Test 2026-12-11 13:32", email: "", claimed: null, problem: null });
  });
});
