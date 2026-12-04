/**
 * A form's prompt (Teil format FORM, A1 Schreiben 1) as display blocks: each "Label: {{f1}}" line is one field row,
 * every other run of lines is text (the situation before the form, a note between fields). Display only: the prompt
 * stays the single source and the markers are turned into inputs by the renderer. Any gap id is allowed
 * ({{f1}}, {{name}}), unlike the generic gap layout, which knows only {{gN}}.
 */

export type FormBlock = { kind: "text"; text: string } | { kind: "field"; label: string; rest: string };

const FIELD_LINE = /^([^:{}\n]{1,40}):\s*(.*\{\{[A-Za-z0-9_-]+\}\}.*)$/;

export function formBlocks(prompt: string): FormBlock[] {
  const blocks: FormBlock[] = [];
  let text: string[] = [];
  const flush = () => {
    const joined = text.join("\n").trim();
    if (joined) blocks.push({ kind: "text", text: joined });
    text = [];
  };
  for (const line of prompt.split("\n")) {
    const m = FIELD_LINE.exec(line.trim());
    if (m) {
      flush();
      blocks.push({ kind: "field", label: m[1].trim(), rest: m[2].trim() });
    } else text.push(line);
  }
  flush();
  return blocks;
}

/** A field's line split into text and gap markers, in order. */
export function fieldPieces(rest: string): Array<{ kind: "text"; text: string } | { kind: "gap"; id: string }> {
  return rest
    .split(/(\{\{[A-Za-z0-9_-]+\}\})/g)
    .filter((p) => p !== "")
    .map((p) => {
      const m = /^\{\{([A-Za-z0-9_-]+)\}\}$/.exec(p);
      return m ? { kind: "gap" as const, id: m[1] } : { kind: "text" as const, text: p };
    });
}
