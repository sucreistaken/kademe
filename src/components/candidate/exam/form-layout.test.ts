import { describe, expect, it } from "vitest";
import { FORM_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import { fieldPieces, formBlocks } from "./form-layout";

describe("formBlocks", () => {
  it("reads the example form as the situation and five labelled fields", () => {
    expect(formBlocks(FORM_SET_EXAMPLE.items[0].prompt)).toEqual([
      { kind: "text", text: "Ihre Freundin Lena möchte im Sportverein schwimmen. Füllen Sie das Anmeldeformular für sie aus." },
      { kind: "field", label: "Vorname", rest: "{{f1}}" },
      { kind: "field", label: "Familienname", rest: "{{f2}}" },
      { kind: "field", label: "Wohnort", rest: "{{f3}}" },
      { kind: "field", label: "Alter", rest: "{{f4}}" },
      { kind: "field", label: "Kurs", rest: "{{f5}}" },
    ]);
  });

  it("keeps text between fields and text around a field's gap", () => {
    expect(formBlocks("Name: {{name}}\nBitte genau schreiben.\nAlter: {{a}} Jahre")).toEqual([
      { kind: "field", label: "Name", rest: "{{name}}" },
      { kind: "text", text: "Bitte genau schreiben." },
      { kind: "field", label: "Alter", rest: "{{a}} Jahre" },
    ]);
    expect(fieldPieces("{{a}} Jahre")).toEqual([
      { kind: "gap", id: "a" },
      { kind: "text", text: " Jahre" },
    ]);
  });

  it("does not take a sentence with a colon but no gap for a field", () => {
    expect(formBlocks("Achtung: nur einmal.\nKurs: {{k}}")).toEqual([
      { kind: "text", text: "Achtung: nur einmal." },
      { kind: "field", label: "Kurs", rest: "{{k}}" },
    ]);
  });
});
