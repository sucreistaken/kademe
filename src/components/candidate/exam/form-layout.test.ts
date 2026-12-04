import { describe, expect, it } from "vitest";
import { FORM_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import { formLayout, type FormPiece, type FormRow } from "./form-layout";

/*
 * One fixture per line shape the imported FORM sets use (checked against the six FORM sets in kademe_teil on
 * 2026-12-04). All text is invented.
 */

const gap = (id: string) => ({ kind: "gap" as const, id });
const text = (t: string) => ({ kind: "text" as const, text: t });
const field = (label: string, ...pieces: FormPiece[]): FormRow => ({ kind: "field", label, pieces });
const given = (label: string, t: string): FormRow => ({ kind: "given", label, text: t });
const BREAK: FormRow = { kind: "break" };

const gapIds = (rows: FormRow[]) => rows.flatMap((r) => (r.kind === "field" ? r.pieces.filter((p) => p.kind === "gap").map((p) => p.id) : []));
const rawMarkers = (layout: { instruction: string; rows: FormRow[] }) =>
  [layout.instruction, ...layout.rows.flatMap((r) => (r.kind === "field" ? [r.label, ...r.pieces.map((p) => (p.kind === "text" ? p.text : ""))] : r.kind === "given" ? [r.label, r.text] : []))].filter((s) => s.includes("{{"));

describe("formLayout", () => {
  it("reads the doc's example form as the situation and five labelled fields", () => {
    expect(formLayout(FORM_SET_EXAMPLE.items[0].prompt)).toEqual({
      instruction: "Ihre Freundin Lena möchte im Sportverein schwimmen. Füllen Sie das Anmeldeformular für sie aus.",
      rows: [field("Vorname", gap("f1")), field("Familienname", gap("f2")), field("Wohnort", gap("f3")), field("Alter", gap("f4")), field("Kurs", gap("f5"))],
    });
  });

  it("makes a field of a line without a colon and keeps header and given lines as read-only rows", () => {
    const prompt = [
      "Tragen Sie die fünf fehlenden Angaben in das Formular ein.",
      "",
      "www.pension-seeblick.example",
      "Pension Seeblick",
      "Buchungsanfrage",
      "",
      "Ankunft: 12.05.",
      "Abreise: {{f1}}",
      "Zimmer einzeln: 1  doppelt: 0",
      "Kinder: {{f2}}",
      "Essen Frühstück ☑  Abendessen ☐",
      "Nachname {{f3}}",
      "Vorname Mira",
      "Straße Am Teich 4",
      "Ort {{f4}}",
      "Land {{f5}}",
    ].join("\n");
    const layout = formLayout(prompt);
    expect(layout).toEqual({
      instruction: "Tragen Sie die fünf fehlenden Angaben in das Formular ein.",
      rows: [
        given("", "www.pension-seeblick.example"),
        given("", "Pension Seeblick"),
        given("", "Buchungsanfrage"),
        BREAK,
        given("Ankunft", "12.05."),
        field("Abreise", gap("f1")),
        given("Zimmer einzeln", "1  doppelt: 0"),
        field("Kinder", gap("f2")),
        given("", "Essen Frühstück ☑  Abendessen ☐"),
        field("Nachname", gap("f3")),
        given("", "Vorname Mira"),
        given("", "Straße Am Teich 4"),
        field("Ort", gap("f4")),
        field("Land", gap("f5")),
      ],
    });
    expect(gapIds(layout.rows)).toEqual(["f1", "f2", "f3", "f4", "f5"]);
    expect(rawMarkers(layout)).toEqual([]);
  });

  it("keeps text before and after the marker: a star, a given value, the field number, a mid-line gap", () => {
    const prompt = [
      "Ihr Kollege Timo bestellt Schuhe im Internet. Helfen Sie ihm.",
      "",
      "Beispiel: 0 Vorname: Timo",
      "",
      "Felder mit * müssen ausgefüllt werden.",
      "Vorname: * Timo (0)",
      "Postleitzahl, Ort: 28195 {{f1}} (1)",
      "Mail: * {{f2}} (2)",
      "Adresse:",
      "1 Artikel: 4471Z / Laufschuh; Farbe: {{f3}}; Größe: 42 (3)",
      "Wie möchten Sie bezahlen? {{f4}} (4)",
      "☐ Mit Karte.",
      "☐ Bar bei Abholung.",
      "2. Lieferung {{f5}} (5)",
    ].join("\n");
    const layout = formLayout(prompt);
    expect(layout).toEqual({
      instruction: "Ihr Kollege Timo bestellt Schuhe im Internet. Helfen Sie ihm.",
      rows: [
        given("Beispiel", "0 Vorname: Timo"),
        BREAK,
        given("", "Felder mit * müssen ausgefüllt werden."),
        given("Vorname", "* Timo (0)"),
        field("Postleitzahl, Ort", text("28195"), gap("f1"), text("(1)")),
        field("Mail", text("*"), gap("f2"), text("(2)")),
        given("Adresse", ""),
        field("1 Artikel", text("4471Z / Laufschuh; Farbe:"), gap("f3"), text("; Größe: 42 (3)")),
        field("Wie möchten Sie bezahlen?", gap("f4"), text("(4)")),
        given("", "☐ Mit Karte."),
        given("", "☐ Bar bei Abholung."),
        field("2. Lieferung", gap("f5"), text("(5)")),
      ],
    });
    expect(rawMarkers(layout)).toEqual([]);
  });

  it("gives a line with two markers two fields, and a line that starts with its marker an empty label", () => {
    const layout = formLayout("Füllen Sie aus.\n\nUrlaub: vom {{a}} bis {{b}}\n{{c}} Personen");
    expect(layout.rows).toEqual([field("Urlaub", text("vom"), gap("a"), text("bis"), gap("b")), field("", gap("c"), text("Personen"))]);
  });

  it("takes the first line as the instruction when no blank line separates it from the form", () => {
    expect(formLayout("Füllen Sie das Formular aus.\nName: Ada\nAlter: {{f1}}")).toEqual({
      instruction: "Füllen Sie das Formular aus.",
      rows: [given("Name", "Ada"), field("Alter", gap("f1"))],
    });
  });

  it("has no instruction when the form starts at the first line", () => {
    expect(formLayout("Name: {{name}}\nBitte genau schreiben.\nAlter: {{a}} Jahre")).toEqual({
      instruction: "",
      rows: [field("Name", gap("name")), given("", "Bitte genau schreiben."), field("Alter", gap("a"), text("Jahre"))],
    });
  });

  it("does not split a web address or a time at its colon, and drops blank lines at the edges", () => {
    expect(formLayout("Bitte ausfüllen.\n\nhttps://kurs.example\nBeginn 9:30 Uhr\n\n\nKurs: {{k}}\n\n").rows).toEqual([
      given("", "https://kurs.example"),
      given("", "Beginn 9:30 Uhr"),
      BREAK,
      field("Kurs", gap("k")),
    ]);
  });
});
