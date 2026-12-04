/**
 * A form's prompt (Teil format FORM, A1 Schreiben 1) as the instruction and the rows of the form.
 *
 * - Instruction: the first paragraph (the lines before the first blank line) when it holds no marker. When no blank
 *   line comes before the first marker, only the first line, and nothing when the first line is already a field.
 * - Field row: every other line holding a marker ({{f1}}, any id). Its label is the text before the first marker, up to
 *   a colon when there is one ("Postleitzahl, Ort: 28195 {{f1}} (1)" is labelled "Postleitzahl, Ort"); the rest of the
 *   line stays beside it in order, text and one input per marker, so a line with two markers has two inputs.
 * - Given row: a line without a marker, read-only, split into label and value at a colon followed by a space
 *   ("Ankunft: 12.05."), whole otherwise (a site address, a checkbox line, "Vorname Mira").
 * - Break: one or more blank lines inside the form.
 *
 * Display only: the prompt stays the single source, answers are stored by gap id. Anything written as a marker is
 * a gap piece, so no marker text reaches the screen.
 */

export type FormPiece = { kind: "text"; text: string } | { kind: "gap"; id: string };
export type FormRow = { kind: "field"; label: string; pieces: FormPiece[] } | { kind: "given"; label: string; text: string } | { kind: "break" };
export type FormLayout = { instruction: string; rows: FormRow[] };

const MARKER = /\{\{([^{}]*)\}\}/;
const MARKERS = /(\{\{[^{}]*\}\})/g;
/** "Label: value" or "Label:": a colon followed by a space or the line's end, never "https://" or "9:30". */
const LABELLED = /^([^:]{1,40}):(?:\s+(.*))?$/;

function fieldRow(line: string): FormRow {
  const at = line.search(MARKER);
  const prefix = line.slice(0, at).trim();
  const labelled = LABELLED.exec(prefix);
  const label = (labelled ? labelled[1] : prefix).trim();
  const lead = labelled?.[2]?.trim() ?? "";
  const pieces: FormPiece[] = lead ? [{ kind: "text", text: lead }] : [];
  for (const part of line.slice(at).split(MARKERS)) {
    const m = /^\{\{([^{}]*)\}\}$/.exec(part);
    if (m) pieces.push({ kind: "gap", id: m[1].trim() });
    else if (part.trim()) pieces.push({ kind: "text", text: part.trim() });
  }
  return { kind: "field", label, pieces };
}

function givenRow(line: string): FormRow {
  const m = LABELLED.exec(line);
  return m ? { kind: "given", label: m[1].trim(), text: (m[2] ?? "").trim() } : { kind: "given", label: "", text: line };
}

export function formLayout(prompt: string): FormLayout {
  const lines = prompt.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  while (lines.length && !lines[0]) lines.shift();
  const firstMarker = lines.findIndex((l) => MARKER.test(l));
  const firstBlank = lines.indexOf("");
  let body: string[];
  let instruction = "";
  if (firstBlank > 0 && (firstMarker < 0 || firstBlank < firstMarker)) {
    instruction = lines.slice(0, firstBlank).join("\n");
    body = lines.slice(firstBlank + 1);
  } else if (firstMarker !== 0 && lines.length) {
    instruction = lines[0];
    body = lines.slice(1);
  } else body = lines;

  const rows: FormRow[] = [];
  for (const line of body) {
    if (!line) {
      if (rows.length && rows[rows.length - 1].kind !== "break") rows.push({ kind: "break" });
    } else rows.push(MARKER.test(line) ? fieldRow(line) : givenRow(line));
  }
  while (rows.length && rows[rows.length - 1].kind === "break") rows.pop();
  return { instruction, rows };
}
