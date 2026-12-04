/**
 * Coverage of the Teil template by the sets in the database: per level and part (and format), how many live sets
 * there are and how many of them are SCHOOL sets (teil:audit), parts with no set marked. Sets whose format is not a
 * component of their part are listed apart as unserved and never count as coverage. A dialogue part (DIALOG) says
 * "n set(s), m voiced": a dialogue is served only once `pnpm bank:tts` has voiced every partner line, and the sets
 * still without audio are listed by key. With --root, also lists the set files that would be refused, with reasons.
 *
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:report [--root <dir>] [--markdown <file>]
 *
 *   --org <id or name>    the organisation (default: the only one)
 *   --root <dir>          also check the set files under <dir> (a dry run; nothing is written)
 *   --markdown <file>     write the same report as a markdown table
 *   --allow-working-db    read a local database not named *_teil / *_check
 *   --production --confirm-db=<host:port/db>   read production (the go-live), as for teil:import
 */
import "dotenv/config";
import fs from "node:fs";
import { teilDbMode, teilImportRefusal } from "../src/server/teil-import";

async function main() {
  const args = process.argv.slice(2);
  const flagValue = (name: string) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (!v || v.startsWith("--")) {
      console.error(`${name} needs a value.`);
      process.exit(2);
    }
    return v;
  };
  const root = flagValue("--root");
  const markdown = flagValue("--markdown");
  const orgArg = flagValue("--org");
  const refusal = teilImportRefusal(process.env.DATABASE_URL, teilDbMode(args));
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
  }

  const { db } = await import("../src/db");
  const { organizations } = await import("../src/db/schema");
  const { coverageCounts, coverageMarkdown, coverageRows, coverageText, coverageVoicedCounts, importTeilSets, loadLiveSets, unservedSets, unvoicedSets } = await import(
    "../src/server/teil-import"
  );
  const orgs = await db.select({ id: organizations.id, name: organizations.name }).from(organizations);
  const matching = orgArg ? orgs.filter((o) => o.id === orgArg || o.name === orgArg) : orgs;
  if (matching.length !== 1) {
    console.error(matching.length === 0 ? "No such organisation." : `${matching.length} organisations: pass --org <id or name>.`);
    process.exit(2);
  }
  const org = matching[0];

  const live = await loadLiveSets(org.id);
  const rows = coverageRows(coverageCounts(live), coverageCounts(live, "SCHOOL"), coverageVoicedCounts(live));
  const unserved = unservedSets(live);
  const unvoiced = unvoicedSets(live);
  const refused = root ? (await importTeilSets(root, { orgId: org.id, dryRun: true, allowUnverified: false })).refused : [];
  console.log(coverageText(rows, refused, unserved, unvoiced));
  if (markdown) {
    fs.writeFileSync(markdown, coverageMarkdown(rows, refused, unserved, unvoiced));
    console.log(`\nWrote ${markdown}`);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
