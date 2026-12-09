/**
 * Imports Teil set files (docs/TEIL-SETS.md) into the bank.
 *
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:import <root> [--dry-run]
 *
 * Walks <root> for *.set.json, checks every file against the part template, the bank's item rules and its media
 * folder, and writes the sets that are new or changed (a changed file becomes a new version, the old one is
 * retired; nothing is edited in place). --dry-run does all the checking, converts pictures and reads recording
 * lengths, and uploads and writes nothing.
 *
 * Refuses a database whose name does not end in `_teil` or `_check` unless --allow-working-db (like the bank
 * top-up); the shared `kademe` database is refused, except on production with --production --confirm-db.
 *
 *   --org <id or name>    the organisation (default: the only one, an error when there are several)
 *   --allow-unverified    import OFFICIAL / PUBLISHER sets that have no agreed blind solve
 *   --allow-working-db    write to a local database not named *_teil / *_check
 *   --production --confirm-db=<host:port/db>
 *                         write to production (the go-live); the confirmation must equal DATABASE_URL's target
 *   --revive              bring back a key a teacher retired on the review list: its changed file becomes a new,
 *                         unreviewed version (without the flag such a file is refused RETIRED_BY_TEACHER)
 *   --overwrite-panel-edits
 *                         replace a version the owner wrote in the panel (set editor) with the changed file; without
 *                         the flag such a file is refused EDITED_IN_PANEL, and a file unchanged since the import the
 *                         edit started from is kept (KEEP)
 */
import "dotenv/config";
import { teilDbMode, teilImportRefusal } from "../src/server/teil-import";

async function main() {
  const args = process.argv.slice(2);
  const flagValue = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const orgFlag = args.indexOf("--org");
  const orgArg = flagValue("--org");
  if (orgFlag >= 0 && !orgArg) {
    console.error("--org needs an organisation id or name.");
    process.exit(2);
  }
  const consumed = new Set(orgFlag >= 0 ? [orgFlag, orgFlag + 1] : []);
  const root = args.find((a, i) => !a.startsWith("--") && !consumed.has(i));
  if (!root) {
    console.error(
      "Usage: pnpm teil:import <root> [--dry-run] [--org <id or name>] [--allow-unverified] [--allow-working-db | --production --confirm-db=<host:port/db>] [--revive] [--overwrite-panel-edits]",
    );
    process.exit(2);
  }
  const refusal = teilImportRefusal(process.env.DATABASE_URL, teilDbMode(args));
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
  }
  const dryRun = args.includes("--dry-run");

  const { db } = await import("../src/db");
  const { organizations } = await import("../src/db/schema");
  const { importTeilSets } = await import("../src/server/teil-import");
  const orgs = await db.select({ id: organizations.id, name: organizations.name }).from(organizations);
  const matching = orgArg ? orgs.filter((o) => o.id === orgArg || o.name === orgArg) : orgs;
  if (matching.length !== 1) {
    console.error(matching.length === 0 ? `No organisation ${orgArg ?? ""}.`.trim() : `${matching.length} organisations: pass --org <id or name> (${matching.map((o) => `${o.name} ${o.id}`).join(", ")}).`);
    process.exit(2);
  }
  const org = matching[0];
  console.log(`${dryRun ? "DRY RUN " : ""}Teil import from ${root} into ${org.name} (${new URL(process.env.DATABASE_URL!).pathname.slice(1)})`);

  const report = await importTeilSets(root, {
    orgId: org.id,
    dryRun,
    allowUnverified: args.includes("--allow-unverified"),
    revive: args.includes("--revive"),
    overwritePanelEdits: args.includes("--overwrite-panel-edits"),
  });
  const verb = dryRun ? "would " : "";
  for (const k of report.created) console.log(`  ${verb}CREATE      ${k}`);
  for (const k of report.newVersions) console.log(`  ${verb}NEW_VERSION ${k}`);
  for (const k of report.skipped) console.log(`  SKIP        ${k} (unchanged)`);
  for (const k of report.kept) console.log(`  KEEP        ${k} (edited in the panel; the file is unchanged since)`);
  for (const r of report.refused) {
    console.log(`  REFUSE      ${r.key}`);
    for (const reason of r.reasons) console.log(`      - ${reason}`);
  }
  console.log(
    `${report.created.length} created, ${report.newVersions.length} new versions, ${report.skipped.length} skipped, ${report.kept.length} kept (panel edits), ${report.refused.length} refused.`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
