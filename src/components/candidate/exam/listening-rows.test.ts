import { describe, expect, it } from "vitest";
import type { CandidateItem } from "@/lib/exam/safe";
import { listenRowKind, optionTone, sideBySide, statementLabel, tfPromptShown } from "./listening-rows";

const content = (c: unknown) => ({ content: c }) as Pick<CandidateItem, "content">;
const prompted = (prompt: string, instruction = "") => ({ prompt, part: instruction ? { instruction } : undefined }) as Pick<CandidateItem, "part" | "prompt">;

describe("listening rows", () => {
  it("draws true/false and one-answer choices as rows, anything else in its own view", () => {
    expect(listenRowKind(content({ kind: "TFNG", twoWay: true, statements: [] }))).toBe("tf");
    expect(listenRowKind(content({ kind: "CHOICE", options: [{ id: "a", text: "x" }] }))).toBe("choice");
    expect(listenRowKind(content({ kind: "CHOICE", multiple: true, options: [{ id: "a", text: "x" }] }))).toBe("other");
    expect(listenRowKind(content({ kind: "CHOICE", options: [{ id: "a", text: "x", image: { key: "k" } }] }))).toBe("other");
    expect(listenRowKind(content({ kind: "MATCHING", left: [], right: [] }))).toBe("other");
    expect(listenRowKind(content({ kind: "SHORT_TEXT" }))).toBe("other");
  });

  it("puts short options side by side and stacks long ones", () => {
    expect(sideBySide(["Bus", "Zug", "Auto"])).toBe(true);
    expect(sideBySide(["muss man lange warten.", "kann man alles essen.", "gibt es keinen Kaffee."])).toBe(false);
    expect(sideBySide([])).toBe(false);
    expect(sideBySide(["a", "b", "c", "d", "e"])).toBe(false);
  });

  it("colours an option open, picked or idle: answered or not, never right or wrong", () => {
    expect(optionTone(false, false)).toBe("open");
    expect(optionTone(true, true)).toBe("on");
    expect(optionTone(false, true)).toBe("idle");
  });

  it("leaves out a prompt that only says how to answer, or that the part already says", () => {
    expect(tfPromptShown(prompted("Richtig oder falsch?"))).toBe(false);
    expect(tfPromptShown(prompted("Richtig oder Falsch?"))).toBe(false);
    expect(tfPromptShown(prompted("Ja oder nein"))).toBe(false);
    expect(tfPromptShown(prompted("Was sagt Herr Meier?", "Sie hören ein Gespräch. Was sagt Herr Meier?"))).toBe(false);
    expect(tfPromptShown(prompted("Was sagt Herr Meier über das Wetter?"))).toBe(true);
  });

  it("numbers a statement by its question, and by its place when the question has several", () => {
    expect(statementLabel(3, 0, 1)).toBe("3");
    expect(statementLabel(3, 1, 4)).toBe("3.2");
  });
});
