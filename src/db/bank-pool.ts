import { and, isNull, or, sql, type SQL } from "drizzle-orm";
import { items, stimuli, teilSets } from "@/db/schema";

/**
 * A row is in a SCHOOL set: existing bank content tagged for Teil draws still
 * serves the old engines. A SCHOOL set version written in the panel (the set
 * editor, `edited_at` set) holds Teil-only copies, never bank rows, so it is
 * left out. Written with qualified columns so a join or alias in the caller
 * cannot make `teil_set_id` or `id` ambiguous.
 */
const inSchoolSet = (setId: SQL): SQL =>
  sql`${setId} in (select ${teilSets.id} from ${teilSets} where ${teilSets.source} = 'SCHOOL' and ${teilSets.editedAt} is null)`;

/**
 * Items the pre-Teil engines, the bank screen and the seed top-up may see: not
 * a course row, and not in a set unless the set is a SCHOOL set. Every pool
 * query uses this instead of `isNull(items.courseForm)` (bank-pool.test.ts).
 */
export const inBankPool = (): SQL =>
  and(isNull(items.courseForm), or(isNull(items.teilSetId), inSchoolSet(sql`${items.teilSetId}`)))!;

/** The same condition on `stimuli`. */
export const stimulusInBankPool = (): SQL =>
  and(isNull(stimuli.courseForm), or(isNull(stimuli.teilSetId), inSchoolSet(sql`${stimuli.teilSetId}`)))!;
