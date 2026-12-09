import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { inBankPool, stimulusInBankPool } from "./bank-pool";

const root = path.resolve(__dirname, "../..");
const dialect = new PgDialect();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mts)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe("the shared bank pool condition", () => {
  it("is used instead of a bare course_form check by every pool query", () => {
    const files = [...walk(path.join(root, "src")), ...walk(path.join(root, "scripts"))].filter(
      (f) => f !== path.join(root, "src/db/bank-pool.ts"),
    );
    const offenders = files.filter((f) => /isNull\((items|stimuli)\.courseForm\)/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
  });

  it("keeps rows with no course form and no set, plus rows of SCHOOL sets", () => {
    const q = dialect.sqlToQuery(inBankPool()).sql;
    expect(q).toContain('"course_form" is null');
    expect(q).toContain('"teil_set_id" is null');
    expect(q).toContain("'SCHOOL'");
    const s = dialect.sqlToQuery(stimulusInBankPool()).sql;
    expect(s).toContain('"stimuli"."course_form" is null');
    expect(s).toContain('"stimuli"."teil_set_id" is null');
    expect(s).toContain("'SCHOOL'");
  });

  it("leaves out a SCHOOL set version written in the panel: its rows are Teil-only copies", () => {
    for (const q of [dialect.sqlToQuery(inBankPool()).sql, dialect.sqlToQuery(stimulusInBankPool()).sql]) {
      expect(q).toContain(`"teil_sets"."source" = 'SCHOOL' and "teil_sets"."edited_at" is null`);
    }
  });
});
