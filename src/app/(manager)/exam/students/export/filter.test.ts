import { describe, expect, it } from "vitest";
import { filterStudents, inTab, parseTab } from "./filter";

const row = (name: string, status: "NOT_STARTED" | "FINAL", isTest = false) => ({ name, email: "", status, isTest });

describe("student tabs and the manager's test links", () => {
  const all = [row("Ali", "FINAL"), row("Test 2026-12-11 14:32", "FINAL", true), row("Veli", "NOT_STARTED")];

  it("keeps test links out of every tab but their own", () => {
    expect(filterStudents(all, "all", "", "tr").map((r) => r.name)).toEqual(["Ali", "Veli"]);
    expect(filterStudents(all, "final", "", "tr").map((r) => r.name)).toEqual(["Ali"]);
    expect(filterStudents(all, "running", "", "tr").map((r) => r.name)).toEqual(["Veli"]);
    expect(filterStudents(all, "test", "", "tr").map((r) => r.name)).toEqual(["Test 2026-12-11 14:32"]);
  });

  it("treats a row without the flag as a student", () => {
    expect(inTab({ status: "FINAL" }, "all")).toBe(true);
    expect(inTab({ status: "FINAL" }, "test")).toBe(false);
  });

  it("parses the test tab", () => {
    expect(parseTab("test")).toBe("test");
    expect(parseTab("nope")).toBe("all");
  });
});
