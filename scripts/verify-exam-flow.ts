/**
 * End to end check of the student runtime, in process, against the local
 * database (run `pnpm db:seed` first). It adds its own invitations and leaves
 * everything else alone.
 *
 * Checks:
 *  1. A scripted B1 student finishes a placement exam; the engine places each
 *     objective skill within one level of B1.
 *  2. The same for a B1 verification exam.
 *  3. Nothing the student is sent carries a key, a rubric, a difficulty, a
 *     listening transcript, a picture's storage key or the text of an accepted
 *     answer the student could not see anyway.
 *  3b. When the bank has picture items, a served picture comes back from the
 *     candidate image route as image/webp (the route handler, called in process).
 *  4. A section's deadline does not move on re-reads and restarts.
 *  5. A write after the deadline is refused (SECTION_EXPIRED).
 *  6. A listening clip cannot be played more often than allowed.
 *  7. A finished link is dead, and there is still exactly one attempt.
 *  8. A fixed form is navigable: any item takes a draft, moves go back and
 *     forward, flags stick, the section closes only from the review step and
 *     every saved draft is scored then. An adaptive section refuses all of it.
 *  9. The end-of-exam survey (route called in process): refused while the exam
 *     runs, validated, stored once per invitation, a second answer absorbed,
 *     the result untouched, the school's overview scoped to its organisation,
 *     the database CHECKs and the (assessment, organisation) key hold.
 *
 * Run with (local working database only; it refuses the shared `kademe`):
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_platform pnpm verify:exam
 *
 * `--teil [levels]` runs only the Teil exam scenario (plan 2026-12-04, P1.8), per level (default all five; a list
 * such as `--teil B1,B2` picks levels), with the modules the database has stock for (or `--modules L,H`). Only on a
 * throw-away copy whose name ends in `_teil` or `_check`:
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_p1_check pnpm verify:exam --teil B2
 * The picture check reads the bank's pictures from storage (`LOCAL_STORAGE_DIR`, default `./.storage`); in a git
 * worktree point it at the main checkout's `.storage`. Nothing is written there.
 *
 * `--teil-paths [levels]` runs only two Teil paths, on the same kind of copy: a two-sitting exam whose second sitting
 * is never sat, ended by the close-expired cron route and closed by the teacher (partial, weak partial, not passed),
 * and the short-answer list on an Abschlusstest with every module (it blocks finalize while it decides the outcome,
 * band or course; accepted answers and the 200-point total recomputed from the part tallies):
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_paths_check pnpm verify:exam --teil-paths B2,C1
 *
 * `--teil-placement` runs only the placement on Teil sets (plan 2026-12-04-teil-placement, P1.7), on the same kind of
 * copy, whatever `TEIL_PLACEMENT` says: a B1 and an A1 student through every section, and today's placement beside it:
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_pp1_check pnpm verify:exam --teil-placement
 */
import "dotenv/config";
import { refuseUnlessWorkingDb } from "../src/db/working-db-guard";
import type { CandidateState } from "../src/lib/exam-flow";
import type { TeilLevel, TeilSkill } from "../src/lib/exam/teil/types";
import type { ItemAnswer, ItemSnapshot, ResultLevel, Section } from "../src/lib/exam/types";
import type { InviteInput } from "../src/server/invite";

const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const OFF = "\x1b[0m";
let failed = 0;
const ok = (m: string) => console.log(`  ${GREEN}ok${OFF}   ${m}`);
const bad = (m: string) => {
  failed++;
  console.log(`  ${RED}FAIL${OFF} ${m}`);
};

async function main() {
  // It writes invitations (and the guard a draft opening): never the shared `kademe`
  // that .env names, never anything but the local database on 5434. Checked before
  // the database module is loaded, so a refused url is never connected to.
  const refusal = refuseUnlessWorkingDb(process.env.DATABASE_URL);
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
    return;
  }
  if (process.argv.includes("--teil-placement")) {
    const name = new URL(process.env.DATABASE_URL!).pathname;
    if (!name.endsWith("_teil") && !name.endsWith("_check")) {
      console.error(`Refusing: --teil-placement runs only on a copy whose name ends in _teil or _check (${name}).`);
      process.exit(2);
      return;
    }
    await verifyTeilPlacement();
    console.log(failed === 0 ? `\n${GREEN}All Teil placement checks passed.${OFF}` : `\n${RED}${failed} Teil placement check(s) failed.${OFF}`);
    process.exit(failed === 0 ? 0 : 1);
    return;
  }
  const pathsAt = process.argv.indexOf("--teil-paths");
  const teilAt = pathsAt !== -1 ? pathsAt : process.argv.indexOf("--teil");
  if (teilAt !== -1) {
    const name = new URL(process.env.DATABASE_URL!).pathname;
    if (!name.endsWith("_teil") && !name.endsWith("_check")) {
      console.error(`Refusing: --teil runs only on a copy whose name ends in _teil or _check (${name}).`);
      process.exit(2);
      return;
    }
    const levelArg = process.argv[teilAt + 1] && !process.argv[teilAt + 1].startsWith("--") ? process.argv[teilAt + 1] : "A1,A2,B1,B2,C1";
    const modulesAt = process.argv.indexOf("--modules");
    const modules = modulesAt !== -1 ? (process.argv[modulesAt + 1] ?? "").split(",").filter(Boolean) : null;
    await verifyTeil(levelArg.split(",").filter(Boolean) as TeilLevel[], modules as TeilSkill[] | null, pathsAt !== -1);
    console.log(failed === 0 ? `\n${GREEN}All Teil checks passed.${OFF}` : `\n${RED}${failed} Teil check(s) failed.${OFF}`);
    process.exit(failed === 0 ? 0 : 1);
    return;
  }
  const { and, eq, isNull } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { createInvitation } = await import("../src/server/invite");
  const { simulateStudent } = await import("../src/server/simulate");
  const flow = await import("../src/lib/exam-flow");
  const { candidateSafe } = await import("../src/lib/candidate-safe");
  const { BAND_CENTER, levelFromTheta } = await import("../src/lib/exam/cefr");
  const { mulberry32 } = await import("../src/lib/exam/adaptive");
  const { CEFR_LEVELS, textGapKindOf } = await import("../src/lib/exam/types");
  const { buildCTestPool, buildWordBankPool } = await import("../src/lib/exam/ctest-pool");
  const { imageRefsOf } = await import("../src/lib/exam/image-refs");

  const [org] = await db.select().from(s.organizations).limit(1);
  if (!org) throw new Error("no organisation: run pnpm db:seed first");
  const blueprints = await db.select().from(s.examBlueprints).where(eq(s.examBlueprints.status, "PUBLISHED"));
  // The default placement blueprint is a fixed form now, so the adaptive path
  // gets its own explicit adaptive blueprint (src/lib/exam/blueprint.ts).
  const { adaptivePlacementBlueprint } = await import("../src/lib/exam/blueprint");
  const [placement] = await db
    .insert(s.examBlueprints)
    .values({
      orgId: org.id,
      name: "Verify adaptive placement",
      mode: "PLACEMENT",
      status: "PUBLISHED",
      publishedAt: new Date(),
      config: adaptivePlacementBlueprint(),
    })
    .returning();
  // The old engine's verification: never the published Teil exam, which is sat only with a frozen level and modules.
  const verification = blueprints.find((b) => b.mode === "LEVEL_VERIFICATION" && !b.config.teil)!;

  const sent: string[] = [];
  const record = (state: unknown) => sent.push(JSON.stringify(candidateSafe(state)));

  // The end-of-exam survey route, called in process like the image route below.
  const postFeedback = async (rawToken: string, body: unknown) => {
    const { NextRequest } = await import("next/server");
    const route = await import("../src/app/api/c/[token]/exam/feedback/route");
    const res = await route.POST(
      new NextRequest(`http://localhost:3100/api/c/${rawToken}/exam/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ token: rawToken }) },
    );
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  /** The Postgres error code of a failed write (drizzle wraps the driver's error in `cause`). */
  const pgCode = (e: unknown): string => (e as { cause?: { code?: string }; code?: string } | null)?.cause?.code ?? (e as { code?: string } | null)?.code ?? "unknown";
  const feedbackRows = (assessmentId: string) => db.select().from(s.examFeedback).where(eq(s.examFeedback.assessmentId, assessmentId));

  /** Survey checks on a finished exam: validation, one answer, no effect on the result. */
  async function feedbackChecks(rawToken: string, assessmentId: string, attemptId: string) {
    const { feedbackOverview, hasExamFeedback } = await import("../src/server/exam-feedback");
    const [resultBefore] = await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attemptId));
    const noRating = await postFeedback(rawToken, { clarity: 3 });
    if (noRating.status === 400 && noRating.body.error === "SURVEY_INVALID") ok("survey: no rating is refused (SURVEY_INVALID) and stores nothing");
    else bad(`survey without rating answered ${noRating.status} ${JSON.stringify(noRating.body)}`);
    const tooLong = await postFeedback(rawToken, { overall: 4, comment: "x".repeat(1001) });
    if (tooLong.status === 400 && tooLong.body.error === "REQUEST_INVALID" && (await feedbackRows(assessmentId)).length === 0) ok("survey: a comment over 1000 characters is refused");
    else bad(`survey with a long comment answered ${tooLong.status}`);
    if (!(await hasExamFeedback(org.id, assessmentId))) ok("survey: not answered yet, so the finished screen offers it");
    else bad("survey reads as answered before any answer");

    const first = await postFeedback(rawToken, { overall: 4, clarity: 5, usability: null, technicalProblem: true, comment: "  Der Ton war leise.  " });
    const rows = await feedbackRows(assessmentId);
    if (first.status === 200 && first.body.alreadyAnswered === false && rows.length === 1) ok("survey: the first answer is stored");
    else bad(`first survey answer: ${first.status} ${JSON.stringify(first.body)} rows ${rows.length}`);
    const row = rows[0];
    if (row && row.orgId === org.id && row.overall === 4 && row.clarity === 5 && row.usability === null && row.technicalProblem === true && row.comment === "Der Ton war leise." && row.locale === "tr")
      ok("survey: organisation, ratings, skipped question, technical flag, trimmed comment and the student's language are as sent");
    else bad(`survey row differs: ${JSON.stringify(row)}`);

    const second = await postFeedback(rawToken, { overall: 1, comment: "second try" });
    const after = await feedbackRows(assessmentId);
    if (second.status === 200 && second.body.alreadyAnswered === true && after.length === 1 && after[0].overall === 4 && after[0].comment === "Der Ton war leise.")
      ok("survey: a second answer is absorbed, the first one stands");
    else bad(`second survey answer: ${second.status} ${JSON.stringify(second.body)} rows ${after.length} overall ${after[0]?.overall}`);
    if (await hasExamFeedback(org.id, assessmentId)) ok("survey: the server now knows it is answered (the card does not come back on reload)");
    else bad("survey not known as answered");

    const [resultAfter] = await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attemptId));
    if (JSON.stringify(resultBefore) === JSON.stringify(resultAfter)) ok("survey: the exam result is untouched");
    else bad("the result changed when the survey was answered");

    // The school's overview names its organisation: another one sees nothing of it.
    const own = await feedbackOverview(org.id);
    const [other] = await db.insert(s.organizations).values({ name: "Verify feedback other org" }).returning();
    const withoutAnswer = (await db.select({ id: s.assessments.id }).from(s.assessments).where(eq(s.assessments.orgId, org.id))).find((a) => a.id !== assessmentId);
    try {
      const foreign = await feedbackOverview(other.id);
      if (own.count >= 1 && own.comments.some((c) => c.assessmentId === assessmentId && c.comment === "Der Ton war leise.") && foreign.count === 0 && foreign.comments.length === 0 && foreign.averageOverall === null)
        ok(`survey: the overview counts ${own.count} answer(s) for its own organisation and none for another`);
      else bad(`overview scoping: own ${own.count}, other ${foreign.count}`);
      // The database refuses a row that names an invitation under another organisation (the (assessment_id, org_id) key).
      if (withoutAnswer) {
        const crossOrg = await db.insert(s.examFeedback).values({ assessmentId: withoutAnswer.id, orgId: other.id, overall: 3, locale: "tr" }).then(() => null, (e: unknown) => pgCode(e));
        if (crossOrg === "23503") ok("survey: the database refuses a row under another organisation than its invitation's (23503)");
        else bad(`cross-organisation row: ${crossOrg ?? "accepted"}`);
      }
    } finally {
      await db.delete(s.organizations).where(eq(s.organizations.id, other.id));
    }
    // A rating outside 1-5 or a comment over 1000 characters is refused by the CHECKs even when written around the route.
    if (withoutAnswer) {
      const tryInsert = (v: Partial<typeof s.examFeedback.$inferInsert>) =>
        db.insert(s.examFeedback).values({ assessmentId: withoutAnswer.id, orgId: org.id, overall: 3, locale: "tr", ...v }).then(
          async () => {
            await db.delete(s.examFeedback).where(eq(s.examFeedback.assessmentId, withoutAnswer.id));
            return "accepted";
          },
          (e: unknown) => pgCode(e),
        );
      const checks = [await tryInsert({ overall: 6 }), await tryInsert({ overall: 0 }), await tryInsert({ clarity: 7 }), await tryInsert({ usability: 0 }), await tryInsert({ comment: "y".repeat(1001) })];
      if (checks.every((c) => c === "23514")) ok("survey: the database CHECKs refuse a rating outside 1-5 and a comment over 1000 characters");
      else bad(`database checks answered ${checks.join(", ")}`);
    }
  }

  async function run(label: string, blueprintId: string, claimed: "B1" | null) {
    console.log(`\n${label}`);
    const invite = await createInvitation({
      orgId: org.id,
      blueprintId,
      fullName: `Verify ${label}`,
      email: `verify-${Date.now()}@example.com`,
      claimedLevel: claimed,
      locale: "tr",
      invitedBy: null,
    });
    if (!invite.ok) throw new Error(invite.code);
    const final = await simulateStudent(invite.rawToken, {
      theta: BAND_CENTER.B1,
      rng: mulberry32(label.length * 97),
      writing: () => "Ich wohne in Izmir und lerne seit zwei Jahren Deutsch, weil ich in Deutschland studieren möchte.",
      speaking: () => "ich heiße test und ich wohne in izmir ich arbeite als lehrerin",
      onState: record,
    });
    if (final.step === "DONE") ok("reached the end of the exam");
    else bad(`ended on ${final.step}`);

    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, invite.assessmentId));
    const runs = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, attempt.id));
    // One section is a small sample: on the real bank a single skill lands
    // within one level 90-100% of the time, so a lone miss is information,
    // not a failure. The pooled estimate over all objective skills is the
    // number the result stands on, and that one must be within a level.
    const objective = runs.filter((x) => x.thetaMean !== null);
    for (const r of objective) {
      const level = levelFromTheta(r.thetaMean!).level;
      const answered = (
        await db.select().from(s.itemResponses).where(eq(s.itemResponses.sectionRunId, r.id))
      ).filter((x) => x.answeredAt).length;
      console.log(`       ${r.section}: ${level} (theta ${r.thetaMean!.toFixed(2)}, sd ${r.thetaSd!.toFixed(2)}, ${answered} answered, ${r.stopReason ?? r.completion})`);
    }
    const { poolPosteriors } = await import("../src/lib/exam/result");
    const pooled = poolPosteriors(objective.map((r) => ({ mean: r.thetaMean!, sd: r.thetaSd! })));
    if (pooled) {
      const level = levelFromTheta(pooled.mean).level;
      const diff = Math.abs(CEFR_LEVELS.indexOf(level) - CEFR_LEVELS.indexOf("B1"));
      const line = `pooled objective level ${level} (theta ${pooled.mean.toFixed(2)}, sd ${pooled.sd.toFixed(2)}) for a B1 student`;
      if (diff <= 1) ok(line);
      else bad(line);
    } else bad("no objective section finished");
    const [result] = await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attempt.id));
    if (result) ok(`result row: ${result.status}${result.computed?.verification ? `, verification ${result.computed.verification.outcome}` : ""}`);
    else bad("no result row");

    const gradings = await db
      .select({ status: s.responseGradings.status })
      .from(s.responseGradings)
      .innerJoin(s.itemResponses, eq(s.itemResponses.id, s.responseGradings.itemResponseId))
      .innerJoin(s.sectionRuns, eq(s.sectionRuns.id, s.itemResponses.sectionRunId))
      .where(eq(s.sectionRuns.attemptId, attempt.id));
    if (gradings.length > 0) ok(`${gradings.length} writing/speaking answer(s) opened for grading (${gradings.map((g) => g.status).join(", ")})`);
    else bad("no grading rows for writing/speaking");

    const resolved = await flow.resolveExamToken(invite.rawToken);
    if (!resolved.ok && resolved.problem === "COMPLETED") ok("finished link no longer opens the exam");
    else bad("finished link still resolves");
    const again = await flow.workingAttempt(invite.assessmentId);
    if (again.attempt.id === attempt.id && again.finished) ok("still exactly one attempt, marked finished");
    else bad("a second attempt appeared");
    await feedbackChecks(invite.rawToken, invite.assessmentId, attempt.id);
    return { invite, attempt };
  }

  await run("placement", placement.id, null);
  await run("verification", verification.id, "B1");

  // The bank only: course test rows (course_form set) are never served by a placement or level check.
  const items = await db.select().from(s.items).where(isNull(s.items.courseForm));

  console.log("\nPictures");
  // A fresh placement at A2, stopped on the first state that shows a picture, so the exam is still
  // running and the route still answers for the link (a finished link is refused like an unknown one).
  const pictureItems = items.filter((i) => imageRefsOf(i.content).length > 0).length;
  const fixedPlacement = blueprints.find((b) => b.mode === "PLACEMENT" && !b.config.teilPlacement) ?? placement;
  const picInvite = await createInvitation({
    orgId: org.id, blueprintId: fixedPlacement.id, fullName: "Verify pictures", email: `pictures-${Date.now()}@example.com`, claimedLevel: null, locale: "en", invitedBy: null,
  });
  if (!picInvite.ok) throw new Error(picInvite.code);
  const shown = (st: CandidateState): { position: number; sequence: number; slot: string } | null => {
    const cur = st.current;
    if (st.step !== "ITEM" || !cur) return null;
    for (const item of [cur.item, ...(cur.group ?? [])]) {
      if (!item) continue;
      const c = item.content;
      const slots =
        c.kind === "CHOICE" ? c.options.map((o) => o.image?.slot)
        : c.kind === "MATCHING" ? c.right.map((r) => r.image?.slot)
        : c.kind === "WRITING" || c.kind === "SPEAKING" ? (c.images ?? []).map((im) => im.slot)
        : [];
      const slot = slots.find((x): x is string => !!x);
      if (slot) return { position: cur.position, sequence: item.sequence, slot };
    }
    return null;
  };
  class PictureShown extends Error {
    constructor(readonly at: { position: number; sequence: number; slot: string }) {
      super("picture shown");
    }
  }
  let picture: { position: number; sequence: number; slot: string } | null = null;
  try {
    await simulateStudent(picInvite.rawToken, {
      theta: BAND_CENTER.A2,
      rng: mulberry32(11),
      writing: () => "Ich wohne in Izmir und lerne Deutsch.",
      speaking: () => "ich wohne in izmir",
      onState: (st) => {
        record(st);
        const at = shown(st);
        if (at) throw new PictureShown(at);
      },
    });
  } catch (e) {
    if (e instanceof PictureShown) picture = e.at;
    else throw e;
  }
  if (!picture) {
    if (pictureItems === 0) ok("the bank has no picture items: route check skipped");
    else bad(`the bank has ${pictureItems} picture items but a whole placement served none`);
  } else {
    const { NextRequest } = await import("next/server");
    const route = await import("../src/app/api/c/[token]/exam/image/[position]/[sequence]/[slot]/route");
    const call = async (slot: string) => {
      const params = { token: picInvite.rawToken, position: String(picture!.position), sequence: String(picture!.sequence), slot };
      const url = `http://localhost:3100/api/c/${params.token}/exam/image/${params.position}/${params.sequence}/${slot}`;
      return route.GET(new NextRequest(url), { params: Promise.resolve(params) });
    };
    const res = await call(picture.slot);
    const bytes = Buffer.from(await res.arrayBuffer());
    const webp = bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
    const where = `section ${picture.position}, item ${picture.sequence}, slot ${picture.slot}`;
    if (res.status === 200 && res.headers.get("content-type") === "image/webp" && webp) ok(`image route serves a picture item as image/webp (${where}, ${bytes.length} bytes)`);
    else bad(`image route for ${where}: ${res.status} ${res.headers.get("content-type")} webp bytes ${webp}`);
    const missing = await call("zz9");
    if (missing.status === 404) ok("an unknown slot is a plain 404");
    else bad(`unknown slot answered ${missing.status}`);
  }

  console.log("\nEnd-of-exam survey, before the end");
  // The pictures invitation is still running (its screen was stopped on a picture): the survey opens only at the end.
  const early = await postFeedback(picInvite.rawToken, { overall: 5 });
  if (early.status === 409 && early.body.error === "NOT_FINISHED" && (await feedbackRows(picInvite.assessmentId)).length === 0) ok("an exam that is still running gets NOT_FINISHED and stores nothing");
  else bad(`survey on a running exam: ${early.status} ${JSON.stringify(early.body)}`);

  console.log("\nLeak scan over every state sent to the student");
  const bodies = sent.join("\n");
  const stimuliRows = await db.select().from(s.stimuli).where(and(eq(s.stimuli.section, "LISTENING"), isNull(s.stimuli.courseForm)));
  const forbiddenNames = ["answerKey", "answer_key", "\"key\"", "rubric", "contentPoints", "difficulty", "skillTag", "explanation", "itemSnapshot", "audioKey", "thetaAfter", "isCorrect", "storageKey", "bank/images/"];
  const hits = forbiddenNames.filter((n) => bodies.includes(n));
  if (hits.length === 0) ok(`no internal field names, storage keys or picture paths in ${sent.length} states`);
  else bad(`internal names found: ${hits.join(", ")}`);
  const transcriptHits = stimuliRows.filter((st) => bodies.includes(st.body.split("\n")[0].slice(-40)));
  if (transcriptHits.length === 0) ok("no listening transcript text");
  else bad(`listening transcripts leaked: ${transcriptHits.map((t) => t.seedKey).join(", ")}`);
  // Typed gaps only, and only answers the student cannot see on that item anyway: a drop-down gap shows its
  // options, a word bank or C-test shows its pool (the answers included, on purpose). The student's own saved
  // answers come back in "answer" fields of later states, so those fields are left out of this scan.
  const visibleOn = (i: (typeof items)[number]): Set<string> => {
    const words = new Set<string>();
    if (i.content.kind !== "GAP" || i.answerKey.kind !== "GAP") return words;
    for (const g of i.content.gaps) for (const c of g.choices ?? []) words.add(c);
    const gapIds = i.content.gaps.map((g) => g.id);
    const kind = textGapKindOf(i);
    const pool =
      kind === "WORDBANK" ? buildWordBankPool(gapIds, i.answerKey.answers, 0, i.answerKey.distractors)
      : kind === "CTEST" ? buildCTestPool(gapIds, i.answerKey.answers, 0, i.answerKey.distractors)
      : [];
    for (const w of pool) words.add(w);
    return words;
  };
  const typedKeys = items
    .flatMap((i) => {
      if (i.answerKey.kind !== "GAP" || i.content.kind !== "GAP") return [];
      const key = i.answerKey;
      const visible = visibleOn(i);
      return i.content.gaps.filter((g) => !g.choices).flatMap((g) => (key.answers[g.id] ?? []).filter((a) => !visible.has(a)));
    })
    .filter((a) => a.length >= 7);
  const withoutOwnAnswers = sent
    .map((body) => JSON.stringify(JSON.parse(body), (k, v) => (k === "answer" ? undefined : v)))
    .join("\n");
  // An option, drop-down choice or pool word of another item can spell the same words ("um 14.30 Uhr",
  // "gelesen"): shown there it reveals nothing about the typed gap, so such an exact string is not a hit.
  const optionTexts = new Set(
    items.flatMap((i) => (i.content.kind === "CHOICE" ? i.content.options.map((o) => o.text) : [...visibleOn(i)])),
  );
  const keyHits = typedKeys.filter((k) => !optionTexts.has(k) && withoutOwnAnswers.includes(`"${k}"`));
  if (keyHits.length === 0) ok(`no hidden typed gap answers among ${typedKeys.length} checked`);
  else bad(`accepted answers appear in student bodies: ${keyHits.slice(0, 5).join(", ")}`);

  console.log("\nClock and limits");
  const invite = await createInvitation({
    orgId: org.id, blueprintId: placement.id, fullName: "Verify clock", email: `clock-${Date.now()}@example.com`, claimedLevel: null, locale: "en", invitedBy: null,
  });
  if (!invite.ok) throw new Error(invite.code);
  const ctxResolved = await flow.resolveExamToken(invite.rawToken);
  if (!ctxResolved.ok) throw new Error("fresh link does not resolve");
  const ctx = ctxResolved.ctx;
  const skipped = await flow.startSection(ctx, 1);
  if (!skipped.ok && skipped.code === "NOT_READY") ok("a section cannot start before consent and the system check");
  else bad("section started without consent / system check");
  const consent = await flow.getConsentText(ctx);
  await flow.recordConsent(ctx, consent.id, null, null);
  const { attempt } = await flow.workingAttempt(ctx.assessment.id);
  await flow.recordDeviceCheck(attempt.id);
  const intro = await flow.loadState(ctx);
  if (intro.step === "SECTION_INTRO") ok("a new exam opens on the first section's introduction");
  else bad(`expected SECTION_INTRO, got ${intro.step}`);
  await flow.startSection(ctx, 1);
  const a = await flow.loadState(ctx);
  await flow.startSection(ctx, 1);
  const b = await flow.loadState(ctx);
  if (a.current?.deadlineAt && a.current.deadlineAt === b.current?.deadlineAt) ok(`deadline stable across re-reads and a second start (${a.current.deadlineAt})`);
  else bad(`deadline moved: ${a.current?.deadlineAt} -> ${b.current?.deadlineAt}`);
  if (a.current?.item?.sequence === b.current?.item?.sequence) ok("the same item comes back on reload");
  else bad("reload served a different item");
  const wrong = await flow.checkWrite(ctx, 2, a.current?.item?.sequence);
  if (!wrong.ok && wrong.code === "SECTION_MISMATCH") ok("a write for the wrong section is refused");
  else bad("wrong-section write accepted");

  // Listening play limit: jump the attempt to its listening section by closing the others.
  const [run1] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, attempt.id));
  await db.update(s.sectionRuns).set({ deadlineAt: new Date(Date.now() - 60_000) }).where(eq(s.sectionRuns.id, run1.id));
  const expired = await flow.checkWrite(ctx, 1, a.current?.item?.sequence);
  if (!expired.ok && (expired.code === "SECTION_EXPIRED" || expired.code === "SECTION_MISMATCH"))
    ok(`a write after the deadline is refused (${expired.code})`);
  else bad("write after deadline accepted");

  for (let guard = 0; guard < 6; guard++) {
    const st = await flow.loadState(ctx);
    if (st.step === "SECTION_INTRO" && st.current?.section === "LISTENING") {
      await flow.startSection(ctx, st.current.position);
      break;
    }
    if (st.step === "SECTION_INTRO") {
      await flow.startSection(ctx, st.current!.position);
      const [r] = await db
        .select()
        .from(s.sectionRuns)
        .where(and(eq(s.sectionRuns.attemptId, attempt.id), eq(s.sectionRuns.section, st.current!.section)));
      await flow.closeSectionRun(r.id, "SUBMIT");
    }
  }
  const listening = await flow.loadState(ctx);
  if (listening.current?.section === "LISTENING" && listening.current.item?.stimulus?.kind === "LISTENING") {
    const check = await flow.checkWrite(ctx, listening.current.position, listening.current.item.sequence);
    if (!check.ok) bad(`listening write check failed: ${check.code}`);
    else {
      const stimulusId = check.response.itemSnapshot.stimulusId!;
      const max = ctx.assessment.config.listening.maxPlays;
      const results = [];
      for (let i = 0; i < max + 1; i++) results.push((await flow.recordPlay(ctx, check.run, stimulusId)).ok);
      if (results.slice(0, max).every(Boolean) && results[max] === false) ok(`listening allows ${max} plays and refuses the next`);
      else bad(`play results: ${results.join(",")}`);
      const reloaded = await flow.loadState(ctx);
      const left = reloaded.current?.item?.stimulus?.kind === "LISTENING" ? reloaded.current.item.stimulus.playsLeft : -1;
      if (left === 0) ok("plays left survives a reload (0)");
      else bad(`plays left after reload: ${left}`);
    }
  } else bad(`could not reach a listening item (step ${listening.step}, section ${listening.current?.section})`);

  console.log("\nEnding an adaptive section at once");
  const quitter = await createInvitation({
    orgId: org.id, blueprintId: placement.id, fullName: "Verify quitter", email: `quit-${Date.now()}@example.com`, claimedLevel: null, locale: "tr", invitedBy: null,
  });
  if (!quitter.ok) throw new Error(quitter.code);
  const qr = await flow.resolveExamToken(quitter.rawToken);
  if (!qr.ok) throw new Error("quitter link");
  const qctx = qr.ctx;
  await flow.recordConsent(qctx, (await flow.getConsentText(qctx)).id, null, null);
  const q = await flow.workingAttempt(qctx.assessment.id);
  await flow.recordDeviceCheck(q.attempt.id);
  await flow.startSection(qctx, 1);
  const [qrun] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, q.attempt.id));
  await flow.closeSectionRun(qrun.id, "SUBMIT");
  const [closedRun] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.id, qrun.id));
  const quitLevel = levelFromTheta(closedRun.thetaMean ?? 0).level;
  if (CEFR_LEVELS.indexOf(quitLevel) <= CEFR_LEVELS.indexOf("A2") && closedRun.stopReason === "INSUFFICIENT")
    ok(`quitting at once lands low (${quitLevel}, theta ${closedRun.thetaMean?.toFixed(2)}) and is flagged INSUFFICIENT`);
  else bad(`quitting at once gave ${quitLevel} (${closedRun.stopReason})`);

  console.log("\nNavigable fixed form (verification exam)");
  const { canFinish } = await import("../src/lib/exam/navigation");
  const navInvite = await createInvitation({
    orgId: org.id, blueprintId: verification.id, fullName: "Verify navigation", email: `nav-${Date.now()}@example.com`, claimedLevel: "B1", locale: "tr", invitedBy: null,
  });
  if (!navInvite.ok) throw new Error(navInvite.code);
  const nr = await flow.resolveExamToken(navInvite.rawToken);
  if (!nr.ok) throw new Error("navigation link");
  const nctx = nr.ctx;
  await flow.recordConsent(nctx, (await flow.getConsentText(nctx)).id, null, null);
  const na = await flow.workingAttempt(nctx.assessment.id);
  await flow.recordDeviceCheck(na.attempt.id);
  await flow.startSection(nctx, 1);
  const first = await flow.loadState(nctx);
  record(first);
  const nav = first.current?.nav;
  const [nrun] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, na.attempt.id));
  if (nav && nrun.navigable && nav.entries.length === nrun.itemPlan?.length && first.current?.item?.sequence === 1)
    ok(`${first.current!.section} serves its whole plan (${nav.entries.length} items) and opens on item 1`);
  else bad(`fixed form did not open navigable: navigable ${nrun.navigable}, entries ${nav?.entries.length}, plan ${nrun.itemPlan?.length}`);
  const anyAnswer = async (sequence: number) => {
    const [row] = await db.select().from(s.itemResponses).where(and(eq(s.itemResponses.sectionRunId, nrun.id), eq(s.itemResponses.sequence, sequence)));
    const c = row.itemSnapshot.content;
    const al = (id: string) => row.presentation.alias?.[id] ?? id;
    if (c.kind === "CHOICE") return { choiceIds: [al(c.options[0].id)] };
    if (c.kind === "GAP") return { gaps: { [c.gaps[0].id]: "x" } };
    if (c.kind === "TFNG") return { tfng: { [c.statements[0].id]: "R" as const } };
    if (c.kind === "MATCHING") return { matches: { [c.left[0].id]: al(c.right[0].id) } };
    return { text: "x" };
  };
  const pos = first.current!.position;
  const jump = await flow.checkWrite(nctx, pos, 3);
  if (jump.ok) {
    await flow.saveDraft(nctx, jump.response, await anyAnswer(3));
    ok("a draft lands on item 3 while item 1 is on screen");
  } else bad(`draft on item 3 refused: ${jump.code}`);
  const sectionNow = await flow.checkSection(nctx, pos);
  if (!sectionNow.ok) throw new Error(sectionNow.code);
  if ((await flow.moveTo(sectionNow.run, 3)) && (await flow.loadState(nctx)).current?.item?.sequence === 3) ok("moving forward to item 3 shows item 3");
  else bad("move to item 3 failed");
  const back = await flow.loadState(nctx);
  if ((await flow.moveTo(sectionNow.run, 1)) && (await flow.loadState(nctx)).current?.item?.sequence === 1) ok("moving back to item 1 works");
  else bad("move back to item 1 failed");
  const reload3 = await flow.moveTo(sectionNow.run, 3).then(() => flow.loadState(nctx));
  if (reload3.current?.item?.answer && Object.keys(reload3.current.item.answer).length > 0) ok("item 3 still shows its draft after moving away and back");
  else bad("item 3 lost its draft");
  record(back);
  const backWrite = await flow.checkWrite(nctx, pos, 1);
  if (backWrite.ok) {
    await flow.saveDraft(nctx, backWrite.response, await anyAnswer(1));
    ok("a back-write to item 1 is accepted as a draft");
  } else bad(`back-write refused: ${backWrite.code}`);
  if (await flow.setFlag(sectionNow.run, 2, true)) {
    const flagged = await flow.loadState(nctx);
    if (flagged.current?.nav?.entries.find((e) => e.sequence === 2)?.flagged) ok("a flag on item 2 sticks across a reload");
    else bad("flag did not show in the state");
  } else bad("flag refused");
  const [beforeReview] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.id, nrun.id));
  if (!canFinish({ navigable: beforeReview.navigable, review: beforeReview.navReview })) ok("finishing is refused before the review step");
  else bad("finish allowed without the review step");
  await flow.moveTo(sectionNow.run, "REVIEW");
  const review = await flow.loadState(nctx);
  record(review);
  const [inReview] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.id, nrun.id));
  if (review.current?.nav?.review && review.current.item === null && canFinish({ navigable: true, review: inReview.navReview })) ok("the review step opens and allows finishing");
  else bad("review step did not open");
  await flow.closeSectionRun(nrun.id, "SUBMIT");
  const closed = await db.select().from(s.itemResponses).where(eq(s.itemResponses.sectionRunId, nrun.id));
  const hasDraft = (r: (typeof closed)[number]) => Object.keys(r.answer ?? {}).length > 0;
  const scoredDrafts = closed.filter((r) => r.answeredAt && hasDraft(r) && r.score !== null).map((r) => r.sequence).sort((x, y) => x - y);
  if (scoredDrafts.join(",") === "1,3") ok("the two saved drafts (items 1 and 3) are scored at the close");
  else bad(`scored at close: ${scoredDrafts.join(",")}`);
  const blanks = closed.filter((r) => !hasDraft(r));
  if (blanks.length > 0 && blanks.every((r) => !r.notReached && r.answeredAt && r.score === 0)) ok("blank items of a navigable section close as answered blank, score 0 (not 'not reached')");
  else bad(`blank items: ${blanks.map((r) => `${r.sequence}:${r.notReached}/${r.score}`).join(" ")}`);
  if (closed.every((r) => r.thetaAfter !== null)) ok("the trajectory is written for every scored item");
  else bad("trajectory missing on some items");
  const navBodies = [first, back, reload3, review].map((x) => JSON.stringify(candidateSafe(x))).join("\n");
  const navHits = forbiddenNames.filter((n) => navBodies.includes(n));
  if (navHits.length === 0) ok("no internal field names in the navigation states");
  else bad(`internal names in navigation states: ${navHits.join(", ")}`);
  const afterClose = await flow.loadState(nctx);
  if (afterClose.step === "SECTION_INTRO" && afterClose.current?.position === pos + 1) ok("the next section's introduction follows");
  else bad(`after closing: ${afterClose.step} ${afterClose.current?.position}`);

  console.log("\nAdaptive sections stay one way");
  const oneWay = await createInvitation({
    orgId: org.id, blueprintId: placement.id, fullName: "Verify one way", email: `oneway-${Date.now()}@example.com`, claimedLevel: null, locale: "tr", invitedBy: null,
  });
  if (!oneWay.ok) throw new Error(oneWay.code);
  const or = await flow.resolveExamToken(oneWay.rawToken);
  if (!or.ok) throw new Error("one-way link");
  const octx = or.ctx;
  await flow.recordConsent(octx, (await flow.getConsentText(octx)).id, null, null);
  const oa = await flow.workingAttempt(octx.assessment.id);
  await flow.recordDeviceCheck(oa.attempt.id);
  await flow.startSection(octx, 1);
  const o1 = await flow.loadState(octx);
  if (o1.current?.nav === null) ok("an adaptive section has no navigation in its state");
  else bad("adaptive state carries navigation");
  const oc = await flow.checkWrite(octx, 1, o1.current?.item?.sequence);
  if (!oc.ok) throw new Error(oc.code);
  await flow.commitAnswer(octx, oc.run, oc.response, {});
  const o2 = await flow.loadState(octx);
  const backAdaptive = await flow.checkWrite(octx, 1, o1.current?.item?.sequence);
  if (!backAdaptive.ok && backAdaptive.code === "ITEM_MISMATCH" && o2.current?.item?.sequence !== o1.current?.item?.sequence) ok("a write back to the answered item is refused (ITEM_MISMATCH)");
  else bad("adaptive back-write accepted");
  const oSection = await flow.checkSection(octx, 1);
  if (!oSection.ok) throw new Error(oSection.code);
  if (!(await flow.moveTo(oSection.run, o1.current!.item!.sequence)) && !(await flow.moveTo(oSection.run, "REVIEW")) && !(await flow.setFlag(oSection.run, o2.current?.item?.sequence, true)))
    ok("moves, the review step and flags are refused");
  else bad("adaptive section accepted a move or a flag");

  console.log(failed === 0 ? `\n${GREEN}All checks passed.${OFF}` : `\n${RED}${failed} check(s) failed.${OFF}`);
  process.exit(failed === 0 ? 0 : 1);
}

/** Thrown from `onState` to stop a scripted student on a given screen. */
class StopAt extends Error {
  constructor(readonly state: CandidateState) {
    super("stopped");
  }
}

/**
 * The Teil exam end to end (plan 2026-12-04, P1.8), per level, with the stocked modules (or `--modules`):
 *  - invitations made the way the invite wizard's action makes them (P6: route on the stock, the published Teil exam,
 *    `createInvitation` with the frozen config), checked to be exactly the snapshot the engine plans from;
 *  - a scripted student through every module (a two-sitting exam stops at the second device check and passes it
 *    through the real route: an old reference photo refused, a new one accepted), with the candidate payload checked
 *    against the served snapshots (parts, form layout, speaking steps, picture slots, part dividers);
 *  - a second invitation for the same student: the draw around seen sets and the closing of an abandoned attempt;
 *  - an Abschlusstest with nothing written or said: rule proposals, the teacher's confirm and short-answer check
 *    through the P4 cores, finalize (never by the engine), then the German report, the student's copy and finished
 *    page, the CRM result and the student list from the final row;
 *  - a text with pictures through the candidate image route;
 *  - at B2 and C1, a verification whose second sitting is never sat: ended by the teacher, closed as partial,
 *    finalized and reported over the modules sat;
 *  - a dialogue part with stock (step 6, P1.6; e.g. the DIALOG example set imported and voiced at A2): served in
 *    the speaking module, every dialogue with exactly its shape's turns, each with one stored decision, served once
 *    and closed, no turn body carrying a line or an internal field, one grading row per dialogue, the clock with the
 *    partner audio.
 * Prints counts and part ids only, never set content or keys.
 */
async function verifyTeil(levels: TeilLevel[], forced: TeilSkill[] | null, pathsOnly = false) {
  const { and, asc, eq, inArray, sql } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { createInvitation } = await import("../src/server/invite");
  const { simulateStudent } = await import("../src/server/simulate");
  const flow = await import("../src/lib/exam-flow");
  const { candidateSafe } = await import("../src/lib/candidate-safe");
  const { BAND_CENTER } = await import("../src/lib/exam/cefr");
  const { mulberry32 } = await import("../src/lib/exam/adaptive");
  const { freezeTeil, resolvedTeil, teilModuleMinutes, teilSnapshot, teilSpeakingMinutes, TEIL_MODULE_ORDER } = await import("../src/lib/exam/teil/config");
  const { TEIL_LEVELS, TEIL_SECTION } = await import("../src/lib/exam/teil/types");
  const { teilStockCounts } = await import("../src/server/teil-sets");
  const { teilSetsSeenBy } = await import("../src/server/exam-exposure");
  const { closeAbandonedTeilAttempts } = await import("../src/lib/close-expired");
  const { isProctored } = await import("../src/lib/proctor/policy");
  const { NextRequest } = await import("next/server");
  const deviceCheckRoute = await import("../src/app/api/c/[token]/device-check/route");
  const { teilLevelPlans, teilRowLevel, teilTargetOf } = await import("../src/app/(manager)/exam/students/new/teil-plan");
  const { teilDeferredParts, teilLevelStock, teilLevelsStock } = await import("../src/lib/exam/teil/stock");
  const { teilExamTemplate, TEIL_FINAL_TEMPLATE_KEY } = await import("../src/lib/exam/teil/templates");
  const { ensureTemplateBlueprint, canonicalJson } = await import("../src/server/template-blueprint");
  const { COURSE_TESTS } = await import("../src/lib/exam/course/catalog");
  const { COURSE_KEYS } = await import("../src/lib/exam/course/types");
  const { courseTemplateKey } = await import("../src/lib/exam/course/template-keys");
  const { candidateExamName } = await import("../src/lib/exam/candidate-exam-name");
  const { dialogExtraSeconds, dialogShape, isDialogPart } = await import("../src/lib/exam/teil/dialog");
  const { dialogTurnClosed } = await import("../src/lib/exam/dialog-answer");
  /** Every dialogue turn body the scripted student was sent (serve and close results, through candidateSafe). */
  const dialogBodies: string[] = [];

  const [org] = await db.select().from(s.organizations).limit(1);
  if (!org) throw new Error("no organisation in this database");
  const [teacher] = await db.select().from(s.users).where(eq(s.users.orgId, org.id)).limit(1);
  if (!teacher) throw new Error("no user in this organisation");
  const stock = await teilStockCounts(org.id);

  /**
   * An invitation as the invite wizard's action makes it (plan P6.4, `inviteTeil`): the exam choice's Teil target, the
   * route on the server's own stock count, the published Teil exam of the purpose (`ensureTemplateBlueprint`), and
   * `createInvitation` with the frozen level and modules. The session, the mail and the page cache are left out.
   */
  const p6Invite = async (purpose: "VERIFICATION" | "FINAL", level: TeilLevel, modules: TeilSkill[], email: string, fullName: string) => {
    const finalCourse = COURSE_KEYS.find((k) => COURSE_TESTS[k].kind === "FINAL" && COURSE_TESTS[k].level === level);
    const choice = purpose === "VERIFICATION" ? "level-check" : finalCourse ? courseTemplateKey(finalCourse) : TEIL_FINAL_TEMPLATE_KEY;
    const target = teilTargetOf(choice, purpose === "FINAL" ? { level } : null);
    if (!target) throw new Error(`no Teil target for ${choice}`);
    const levels = [teilRowLevel(target, purpose === "VERIFICATION" ? level : null)];
    const levelStock = teilLevelsStock(await teilStockCounts(org.id));
    const [plan] = teilLevelPlans({ target, levels, request: { modules, preferOld: false }, stock: levelStock });
    if (plan.route.engine !== "TEIL") throw new Error(`${purpose} ${level}: routed to ${plan.route.engine}`);
    const ensured = await ensureTemplateBlueprint(org.id, teacher.id, teilExamTemplate(purpose), "tr");
    if (!ensured.ok) throw new Error(ensured.code);
    // As the action freezes it (step 6, D10): a dialogue part without a servable set is deferred.
    const teil = freezeTeil(purpose, level, plan.route.modules, { defer: teilDeferredParts(levelStock[level]) });
    const made = await createInvitation({ orgId: org.id, blueprintId: ensured.blueprint.id, fullName, email, claimedLevel: purpose === "VERIFICATION" ? level : null, locale: "de", invitedBy: teacher.id, teil });
    if (!made.ok) throw new Error(made.code);
    return { ...made, teil, blueprint: ensured.blueprint, plan, choice };
  };
  /** The student's copy is exactly what the engine plans from: `teilSnapshot` of the published Teil exam and the frozen config. */
  const checkInvitation = async (inv: Awaited<ReturnType<typeof p6Invite>>) => {
    const [exam] = await db.select().from(s.examAssessments).where(eq(s.examAssessments.assessmentId, inv.assessmentId));
    const snap = exam.blueprintSnapshot;
    const expectedMode = inv.teil.purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST";
    const sameSnapshot = canonicalJson(snap) === canonicalJson(teilSnapshot(inv.blueprint.config, inv.teil));
    const sameConfig = canonicalJson(resolvedTeil(snap)) === canonicalJson(inv.teil);
    const clocks = snap.sections.filter((x) => x.enabled).reduce((n, x) => n + x.durationMinutes, 0);
    const shown = candidateExamName(exam.blueprintName, "en");
    const line = `${inv.choice} -> ${inv.teil.purpose} ${inv.teil.level} [${inv.teil.modules.join(" ")}], ${exam.mode}, claim ${exam.claimedLevel ?? "-"}, "${exam.blueprintName}" (student reads "${shown}"), ${clocks} min (wizard said ${inv.plan.minutes})`;
    const nameOk = inv.teil.purpose === "FINAL" ? shown === `Abschlusstest ${inv.teil.level}` : exam.blueprintName.length > 0;
    if (sameSnapshot && sameConfig && exam.mode === expectedMode && exam.claimedLevel === (inv.teil.purpose === "VERIFICATION" ? inv.teil.level : null) && !snap.course && nameOk && clocks === inv.plan.minutes) ok(`invited as the wizard does: ${line}`);
    else bad(`invitation: ${line}; snapshot ${sameSnapshot}, frozen config ${sameConfig}, course ${!!snap.course}, name ${nameOk}`);
    return snap;
  };
  const forbiddenNames = ["answerKey", "answer_key", "\"key\"", "rubric", "contentPoints", "difficulty", "skillTag", "explanation", "itemSnapshot", "audioKey", "thetaAfter", "isCorrect", "storageKey", "bank/images/", "bank/audio/", "setKey", "accepted"];

  const postDeviceCheck = async (rawToken: string) => {
    const res = await deviceCheckRoute.POST(new NextRequest(`http://localhost:3100/api/c/${rawToken}/device-check`, { method: "POST", headers: { "x-forwarded-for": "10.9.9.8" } }), {
      params: Promise.resolve({ token: rawToken }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const invite = (level: TeilLevel, modules: TeilSkill[], email: string) => p6Invite("VERIFICATION", level, modules, email, `Verify Teil ${level}`);
  const student = (level: TeilLevel, onState: (st: CandidateState) => void, stopAfterSections?: number) => ({
    theta: BAND_CENTER[level],
    rng: mulberry32(level.charCodeAt(0) * 31 + level.charCodeAt(1)),
    writing: () => "Ich wohne in Izmir und lerne seit zwei Jahren Deutsch, weil ich in Deutschland studieren möchte.",
    speaking: () => "ich heiße test und ich wohne in izmir ich arbeite als lehrerin",
    onState,
    onDialogBody: (body: unknown) => dialogBodies.push(JSON.stringify(body)),
    stopAfterSections,
  });
  /** Runs the student until `stop` says so (returns that state) or the end (returns the last state). `stronger`: logits above the level's centre. */
  const runUntil = async (rawToken: string, level: TeilLevel, onState: (st: CandidateState) => void, stop: (st: CandidateState) => boolean, stronger = 0) => {
    try {
      const scripted = student(level, (st) => {
        onState(st);
        if (stop(st)) throw new StopAt(st);
      });
      return await simulateStudent(rawToken, { ...scripted, theta: scripted.theta + stronger });
    } catch (e) {
      if (e instanceof StopAt) return e.state;
      throw e;
    }
  };

  const { confirmTeilGradingAs, closeTeilResultAs, endTeilSittingAs, markTeilShortsCheckedAs } = await import("../src/server/teil-decisions");
  const { finalizeResult, recomputeResult } = await import("../src/lib/exam-results");
  const { RULE_MODEL } = await import("../src/lib/exam/grade-answer");
  const { finalizeBlockers, finalizeChecklist } = await import("../src/lib/exam/finalize-blockers");
  const { FORM_SKILL_TAG } = await import("../src/lib/exam/types");
  const { teilUnits } = await import("../src/lib/exam/teil/format");
  const { teilChecklistTasks, teilResultView, unmatchedShortAnswers } = await import("../src/components/panel/teil/model");
  const { buildTeilReport } = await import("../src/components/panel/report/teil-model");
  const { TeilReportSheet } = await import("../src/components/panel/report/teil-report-sheet");
  const { StudentSheet } = await import("../src/components/candidate/exam/student-sheet");
  const { studentTeilResult } = await import("../src/lib/exam/teil/student-view");
  const { atLeast, TEIL_PASS_SHARE } = await import("../src/lib/exam/teil/scoring");
  const { loadResultView, listStudents } = await import("../src/server/panel");
  const { loadAcceptances } = await import("../src/server/result-review");
  const { integrationResultOf } = await import("../src/lib/exam/integration");
  const { resolveSigningSecret } = await import("../src/lib/signing-secret");
  const { managerT } = await import("../src/i18n/manager");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const EM_DASH = String.fromCharCode(0x2014);
  const formOf = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };
  const resultOf = async (attemptId: string) => (await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attemptId)))[0];
  /** What the result page's rail reads: the blockers and the checklist from the same rows (teil-result-page.tsx). */
  /**
   * The teacher's Teil result page (the server component the result route returns for a Teil snapshot), rendered from
   * the real rows for each tab: it must render, name no em dash, and the summary must show the total the rail has.
   */
  const { TeilResultPage } = await import("../src/components/panel/teil/teil-result-page");
  const { NextIntlClientProvider } = await import("next-intl");
  const { managerMessagesFor } = await import("../src/i18n/manager");
  const pageFaults = async (assessmentId: string, tabs: readonly string[]): Promise<string[]> => {
    const view = (await loadResultView(org.id, assessmentId))!;
    const row = (await listStudents(org.id)).find((r) => r.assessmentId === assessmentId);
    const user = { id: teacher.id, orgId: org.id, email: teacher.email, name: teacher.name, role: "MANAGER" as const };
    const faults: string[] = [];
    for (const tab of tabs) {
      try {
        const element = await TeilResultPage({ user, locale: "de", view, teil: resolvedTeil(view.assessment.blueprintSnapshot)!, row, problems: [], feedback: null, sp: { tab }, id: assessmentId });
        const html = renderToStaticMarkup(createElement(NextIntlClientProvider as never, { locale: "de", timeZone: "Europe/Istanbul", messages: managerMessagesFor("de") }, element));
        if (html.includes(EM_DASH)) faults.push(`${tab}: em dash`);
        if (html.length < 2000) faults.push(`${tab}: ${html.length} characters`);
      } catch (e) {
        faults.push(`${tab}: ${String((e as Error).stack ?? e).split("\n").slice(0, 4).join(" | ").slice(0, 400)}`);
      }
    }
    return faults;
  };
  const railOf = async (assessmentId: string) => {
    const view = (await loadResultView(org.id, assessmentId))!;
    const ended = !!view.attempt?.completedAt || !!view.attempt?.terminatedAt;
    const computed = view.result?.computed ?? null;
    const blockers = finalizeBlockers(computed, ended);
    const checklist = finalizeChecklist({
      sections: view.sections,
      computed,
      submitted: new Set(view.runs.filter((r) => r.submittedAt).map((r) => r.section)),
      tasks: teilChecklistTasks(view.sections, view.responses, view.runs, view.gradings),
    });
    const acceptances = await loadAcceptances(org.id, view.responses.map((r) => r.id));
    const shorts = unmatchedShortAnswers(view.responses, acceptances);
    return { view, computed, blockers, checklist, shorts };
  };
  const codes = (bs: ReadonlyArray<{ code: string }>) => bs.map((b) => b.code).join(",") || "none";

  /** Finalized: the German report and the student's copy from the final row, the student's own finished page, the CRM and the list. */
  const afterFinal = async (inv: Awaited<ReturnType<typeof p6Invite>>, attemptId: string, expectPartial: boolean) => {
    const final = await resultOf(attemptId);
    const teilFinal = final.computed?.teil;
    const frozen = canonicalJson(final.computed);
    await recomputeResult(attemptId);
    if (canonicalJson((await resultOf(attemptId)).computed) === frozen) ok("a recompute after FINAL leaves the signed result as it was (D16)");
    else bad("a recompute rewrote a FINAL Teil result");
    await db.update(s.examResults).set({ releasedAt: new Date(), releasedBy: teacher.id, levelShown: true }).where(eq(s.examResults.id, final.id));

    const built = buildTeilReport(
      {
        status: final.status,
        schoolName: org.name,
        studentName: `Verify ${inv.teil.level}`,
        examDate: null,
        teacherName: teacher.name,
        finalizedAt: final.finalizedAt,
        attemptId,
        teil: teilFinal,
        finalOutcome: final.finalOutcome,
        skillOverrides: final.skillOverrides,
      },
      resolveSigningSecret(process.env),
    );
    if (!built.ok) {
      bad("the German report refused a FINAL Teil result");
    } else {
      const m = built.model;
      const sheet = renderToStaticMarkup(createElement(TeilReportSheet, { model: m, t: managerT("de"), locale: "de" }));
      const partialOk = expectPartial ? m.evaluation.partialModules?.join(",") === "Lesen,Sprachbausteine,Hören" && m.evaluation.closed?.as === "PARTIAL" : m.evaluation.partialModules === null;
      const line = `report: ${m.header.purpose} ${m.header.level}, ${m.skills.map((x) => `${x.name} ${x.points ?? "-"}/${x.weight}`).join(", ")}, total ${m.total.points}/${m.total.max}, ${m.evaluation.outcome}${m.evaluation.band ? ` ${m.evaluation.band}` : ""}${m.evaluation.recommendation ? `, next ${m.evaluation.recommendation}` : ""}${m.evaluation.partialModules ? `, partial over ${m.evaluation.partialModules.join(" + ")}` : ""}, ${m.parts.length} part rows`;
      if (m.evaluation.outcome === final.finalOutcome && partialOk && !sheet.includes(EM_DASH) && !JSON.stringify(m).includes(EM_DASH) && sheet.includes(m.total.points)) ok(line);
      else bad(`${line}; partial ${partialOk}, em-dash ${sheet.includes(EM_DASH)}`);
    }

    const [exam] = await db.select().from(s.examAssessments).where(eq(s.examAssessments.assessmentId, inv.assessmentId));
    const shown = studentTeilResult(teilFinal, final.finalOutcome, exam.blueprintSnapshot.resultVisibility);
    const resolved = await flow.resolveExamToken(inv.rawToken);
    const state = resolved.ctx ? await flow.loadState(resolved.ctx) : null;
    const safe = state ? (candidateSafe(state) as CandidateState) : null;
    const own = safe?.finished?.result.teil;
    if (shown && own && canonicalJson(own) === canonicalJson(shown) && shown.partial === expectPartial && safe?.finished?.result.levelShown === false && !!safe.teil)
      ok(`the student's finished page carries the Teil result the report has (${shown.outcome}, ${shown.total}/${shown.max}, ${shown.skills.length} module(s)${shown.partial ? ", partial" : ""}), every field through candidateSafe, no level`);
    else bad(`student view: own ${JSON.stringify(own)?.slice(0, 160)}, expected ${JSON.stringify(shown)?.slice(0, 160)}`);
    if (safe?.finished?.result) {
      const copy = renderToStaticMarkup(createElement(StudentSheet, { schoolName: org.name, studentName: "Verify", examName: "Abschlusstest", date: null, result: safe.finished.result, locale: "tr" }));
      if (copy.includes('data-role="teil-outcome"') && !copy.includes(EM_DASH)) ok("the student's printable copy (tr) draws the Teil box");
      else bad("the student's printable copy has no Teil box");
    }

    const crm = integrationResultOf({ mode: inv.teil.purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST", claimedLevel: inv.teil.purpose === "VERIFICATION" ? inv.teil.level : null, result: { ...final, finalSkills: final.finalSkills } });
    if (crm?.scores && crm.outcome === final.finalOutcome) ok(`CRM result: ${crm.outcome}, ${crm.scores.total}/${crm.scores.max}`);
    else bad(`CRM result: ${JSON.stringify(crm)?.slice(0, 200)}`);
    const row = (await listStudents(org.id)).find((r) => r.assessmentId === inv.assessmentId);
    if (row?.teil?.final && row.teil.outcome === final.finalOutcome && row.outcome === final.finalOutcome) ok(`the student list shows it final: ${row.teil.outcome}, ${row.teil.total}/${row.teil.max}`);
    else bad(`student list row: ${JSON.stringify(row?.teil)?.slice(0, 200)}, outcome ${row?.outcome}`);
  };

  /**
   * The teacher's path on a full Abschlusstest with nothing written or said: rule proposals (never a model call), the
   * teacher confirms every task's bands through the P4 core, checks the short answers if they decide anything,
   * finalizes, and everything after it is built from the final row.
   */
  const teacherRun = async (level: TeilLevel, modules: TeilSkill[]) => {
    console.log(`     Abschlusstest ${level}, teacher's path (nothing written or said)`);
    const inv = await p6Invite("FINAL", level, modules, `teil-final-${level.toLowerCase()}-${Date.now()}@example.com`, `Verify Abschluss ${level}`);
    await checkInvitation(inv);
    const end = await simulateStudent(inv.rawToken, { ...student(level, () => undefined), writing: () => "", speaking: () => "" });
    if (end.step !== "DONE") return bad(`the Abschlusstest ended on ${end.step}`);
    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));

    let rail = await railOf(inv.assessmentId);
    const tasks = rail.view.responses.filter((r) => r.itemSnapshot.type === "WRITING_PROMPT" || r.itemSnapshot.type === "SPEAKING_PROMPT");
    const forms = rail.view.responses.filter((r) => r.itemSnapshot.skillTag === FORM_SKILL_TAG);
    const gradingOf = (id: string) => rail.view.gradings.find((g) => g.itemResponseId === id);
    const byRule = tasks.filter((r) => gradingOf(r.id)?.status === "AI_PROPOSED" && gradingOf(r.id)?.teilProposal?.byRule === "EMPTY" && gradingOf(r.id)?.aiModel === RULE_MODEL);
    if (tasks.length > 0 && byRule.length === tasks.length && forms.every((r) => !gradingOf(r.id))) ok(`${tasks.length} empty task(s) got rule proposals (band 0, no model call)${forms.length ? `; the form (${forms.length}) has no grading row` : ""}`);
    else bad(`gradings: ${byRule.length} of ${tasks.length} by rule, forms graded ${forms.filter((r) => !!gradingOf(r.id)).length}`);
    const undecided = rail.blockers.find((b) => b.code === "UNDECIDED");
    if (rail.view.result?.status === "AWAITING_REVIEW" && undecided) ok(`before the teacher: ${rail.view.result.status}, finalize waits for ${codes(rail.blockers)}`);
    else bad(`before the teacher: ${rail.view.result?.status}, blockers ${codes(rail.blockers)}`);

    for (const r of tasks) {
      const g = gradingOf(r.id)!;
      const out = await confirmTeilGradingAs(teacher, formOf({ gradingId: g.id, tab: r.itemSnapshot.section }));
      if (out.assessmentId === null || out.error || !out.changed) bad(`confirm ${r.itemSnapshot.teil?.part}: ${JSON.stringify(out)}`);
    }
    const again = await confirmTeilGradingAs(teacher, formOf({ gradingId: gradingOf(tasks[0].id)!.id, tab: tasks[0].itemSnapshot.section }));
    rail = await railOf(inv.assessmentId);
    const decided = rail.view.gradings.filter((g) => g.status === "CONFIRMED" && g.decider === "TEACHER" && !!g.teilBands).length;
    const ws = (["WRITING", "SPEAKING"] as const).filter((x) => rail.computed?.skills[x]);
    if (decided === tasks.length && ws.every((x) => rail.computed?.skills[x]?.decider === "TEACHER") && again.assessmentId !== null && !again.changed)
      ok(`the teacher confirmed ${decided} task(s) through the P4 core; ${ws.join(", ")} decided by the teacher; a second confirm changes nothing`);
    else bad(`after confirming: ${decided} of ${tasks.length} decided, deciders ${ws.map((x) => rail.computed?.skills[x]?.decider).join(",")}`);

    // The Teil tallies and the item scores the engine stored at each answer (what the module tabs show) agree, unit by unit.
    const tallies = (rail.computed?.teil?.parts ?? []).filter((p) => p.kind === "OBJECTIVE" && p.served);
    const drift = tallies.flatMap((p) => {
      const rows = rail.view.responses.filter((r) => r.itemSnapshot.teil?.part === p.part);
      const scored = rows.reduce((n, r) => n + (r.score ?? 0) * teilUnits(r.itemSnapshot), 0);
      const units = rows.reduce((n, r) => n + teilUnits(r.itemSnapshot), 0);
      return Math.abs(scored - p.right) < 1e-6 && units === p.units ? [] : [`${p.part} tally ${p.right}/${p.units}, item scores ${scored}/${units}`];
    });
    if (drift.length === 0) ok(`the ${tallies.length} objective part tallies match the stored item scores unit by unit`);
    else bad(`tallies and item scores disagree: ${drift.join("; ")}`);

    const shortCheck = rail.computed?.teil?.shortCheck;
    if (shortCheck && rail.shorts.length === shortCheck.unmatched) ok(`the short-answer list shows exactly the ${shortCheck.unmatched} answer(s) the result counts (decisive ${shortCheck.decisive})`);
    else bad(`short answers: list ${rail.shorts.length}, result counts ${shortCheck?.unmatched}`);
    if (rail.blockers.some((b) => b.code === "SHORT_CHECK")) {
      const out = await markTeilShortsCheckedAs(teacher, { assessmentId: inv.assessmentId });
      rail = await railOf(inv.assessmentId);
      if (out.assessmentId !== null && out.changed && !rail.blockers.some((b) => b.code === "SHORT_CHECK")) ok("the decisive short answers marked checked: that blocker is gone");
      else bad(`marking short answers checked: ${JSON.stringify(out)}, blockers ${codes(rail.blockers)}`);
    }
    const notDone = rail.checklist.rows.filter((r) => r.state !== "done").map((r) => `${r.section}:${r.state}`);
    if (rail.blockers.length === 0 && notDone.length === 0) ok(`nothing blocks finalize; checklist ${rail.checklist.done}/${rail.checklist.total} done`);
    else bad(`before finalize: blockers ${codes(rail.blockers)}, checklist not done ${notDone.join(" ")}`);
    const tv = teilResultView({ computed: rail.computed, final: false, finalOutcome: null, locale: "de", config: inv.teil });
    // The writing and speaking tabs hold the band editor, a client component whose next-intl hooks do not run in this
    // script (render-tested in teil-screens.test.ts); they are rendered once the result is final and the editor is gone.
    const tabs = ["summary", ...rail.view.sections.filter((x) => x !== "WRITING" && x !== "SPEAKING"), "integrity"];
    const faults = await pageFaults(inv.assessmentId, tabs);
    if (faults.length === 0) ok(`the teacher's result page renders from these rows (${tabs.join(", ")})`);
    else bad(`result page: ${faults.join("; ")}`);
    // Nothing blocks now, and still the engine itself may not sign it (D9: a teacher finalizes every Teil result).
    const engine = await finalizeResult(attempt.id, null, null);
    if (!engine.ok && (await resultOf(attempt.id)).status !== "FINAL") ok(`with nothing blocking, the engine still cannot finalize a Teil result (${engine.code}, D9)`);
    else bad("the engine finalized a Teil result");
    const done = await finalizeResult(attempt.id, teacher.id, null);
    const final = await resultOf(attempt.id);
    if (done.ok && final.status === "FINAL" && final.finalOutcome === rail.computed?.teil?.outcome && Object.keys(final.finalSkills ?? {}).length === 0 && final.finalOverall === null)
      ok(`finalized by the teacher: ${final.finalOutcome} (panel headline ${tv.headline}, ${tv.total ?? "-"} / ${tv.max}), no level frozen`);
    else bad(`finalize: ${JSON.stringify(done)}, status ${final.status}, outcome ${final.finalOutcome}, skills ${JSON.stringify(final.finalSkills)}`);
    if (done.ok) {
      const finalTabs = ["summary", ...rail.view.sections];
      const finalFaults = await pageFaults(inv.assessmentId, finalTabs);
      if (finalFaults.length === 0) ok(`the result page renders the final result on every tab (${finalTabs.join(", ")})`);
      else bad(`final result page: ${finalFaults.join("; ")}`);
      await afterFinal(inv, attempt.id, false);
    }
  };

  /**
   * A two-sitting exam whose second sitting is never sat: the teacher ends it (P4 core), the result is open with
   * Schreiben and Sprechen not sat, the teacher closes it as partial, and the 70 % rule runs over the modules sat.
   */
  const partialRun = async (level: TeilLevel, modules: TeilSkill[]) => {
    console.log(`     ${level} verification, second sitting never sat, closed as partial`);
    const inv = await p6Invite("VERIFICATION", level, modules, `teil-partial-${level.toLowerCase()}-${Date.now()}@example.com`, `Verify Partial ${level}`);
    await checkInvitation(inv);
    // A strong student this time, so the partial result can pass and the band, the report and the CRM take that path.
    const stop = await runUntil(inv.rawToken, level, () => undefined, (st) => st.step === "CHECK" && st.teil?.sitting === 2, 2.5);
    if (stop.step !== "CHECK") return bad(`expected the second-sitting check, got ${stop.step}`);
    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));
    let rail = await railOf(inv.assessmentId);
    if (rail.blockers[0]?.code === "RUNNING") ok("between the sittings finalize waits (RUNNING)");
    else bad(`between the sittings: blockers ${codes(rail.blockers)}`);
    const ended = await endTeilSittingAs(teacher, { assessmentId: inv.assessmentId });
    const [link] = await db.select().from(s.assessmentLinks).where(eq(s.assessmentLinks.assessmentId, inv.assessmentId));
    rail = await railOf(inv.assessmentId);
    const teilNow = rail.computed?.teil;
    const notSat = teilNow?.notSat.join(",") ?? "";
    if (ended.assessmentId !== null && ended.changed && link.status === "COMPLETED" && teilNow?.open && notSat === "W,S" && codes(rail.blockers) === "OPEN_MODULES")
      ok(`the teacher ended the second sitting: link ${link.status}, result open, not sat ${notSat}, finalize waits for OPEN_MODULES`);
    else bad(`ending the sitting: ${JSON.stringify(ended)}, link ${link.status}, open ${teilNow?.open}, notSat ${notSat}, blockers ${codes(rail.blockers)}`);
    const openFaults = await pageFaults(inv.assessmentId, ["summary"]);
    if (openFaults.length === 0) ok("the result page renders the open result with its close form");
    else bad(`open result page: ${openFaults.join("; ")}`);
    const resolved = await flow.resolveExamToken(inv.rawToken);
    const state = resolved.ctx ? await flow.loadState(resolved.ctx) : null;
    if (state?.step === "DONE" && state.finished?.result.waitingFor) ok(`the student's link now shows the end, waiting for the teacher (${state.finished.result.waitingFor})`);
    else bad(`student after the sitting was ended: ${state?.step} ${state?.finished?.result.waitingFor}`);

    const short = await closeTeilResultAs(teacher, { assessmentId: inv.assessmentId, as: "PARTIAL", reason: "ab" });
    const closed = await closeTeilResultAs(teacher, { assessmentId: inv.assessmentId, as: "PARTIAL", reason: "Zweite Sitzung entfällt (Krankheit)" });
    rail = await railOf(inv.assessmentId);
    const t = rail.computed?.teil;
    const counted = t?.skills.filter((x) => x.sat) ?? [];
    const rule = t && t.total !== null ? (atLeast(t.total, TEIL_PASS_SHARE * t.max) && counted.every((x) => x.reached) ? "PASS" : "FAIL") : null;
    if (short.assessmentId !== null && short.error === "reason" && closed.assessmentId !== null && closed.changed && t && !t.open && t.closedAs === "PARTIAL" && t.max === 100 && t.outcome === rule)
      ok(`closed as partial (a two-letter reason refused): ${counted.map((x) => x.skill).join(" + ")} count, ${t.total?.toFixed(2)} of ${t.max}, ${t.outcome} by the 70 % rule${t.band ? ` (${t.band})` : ""}`);
    else bad(`closing: ${JSON.stringify(short)} / ${JSON.stringify(closed)}, open ${t?.open}, closedAs ${t?.closedAs}, max ${t?.max}, outcome ${t?.outcome} vs rule ${rule}`);
    if (rail.blockers.some((b) => b.code === "SHORT_CHECK")) await markTeilShortsCheckedAs(teacher, { assessmentId: inv.assessmentId });
    rail = await railOf(inv.assessmentId);
    const done = await finalizeResult(attempt.id, teacher.id, null);
    const final = await resultOf(attempt.id);
    if (done.ok && final.status === "FINAL" && final.finalOutcome === t?.outcome) ok(`finalized as a partial result: ${final.finalOutcome}`);
    else bad(`partial finalize: ${JSON.stringify(done)}, blockers ${codes(rail.blockers)}, status ${final.status}`);
    if (done.ok) await afterFinal(inv, attempt.id, true);
  };

  /**
   * A text with pictures (an official sign or chart, spec step 1): the same student is invited to the part's module
   * until the draw serves that set (unseen sets come first, so at most once per set), then the candidate payload's
   * picture slots are asked for through the candidate image route, in process.
   */
  /**
   * `--teil-paths`: a two-sitting exam whose second sitting is never sat and nobody ends it by hand. The link's last
   * day passes, the scheduler's close-expired route (its POST handler, with the cron secret) ends the attempt, the
   * result is open for the teacher (never a pass, no report, finalize refused), and the teacher closes it as `as`.
   * `stronger`: logits above the level's centre (a weak student closed as partial must fail by the 70 % rule).
   */
  const cronRoute = await import("../src/app/api/cron/close-expired/route");
  const callCron = async () => {
    const secret = process.env.CRON_SECRET ?? "verify-teil-paths";
    process.env.CRON_SECRET = secret;
    const res = await cronRoute.POST(new NextRequest("http://localhost/api/cron/close-expired", { method: "POST", headers: { authorization: `Bearer ${secret}` } }));
    return { status: res.status, body: (await res.json()) as { teil?: { scanned?: number; closed?: number; error?: string } } };
  };
  const cronPartialRun = async (level: TeilLevel, modules: TeilSkill[], as: "PARTIAL" | "NOT_PASSED", stronger: number) => {
    console.log(`     ${level} verification, second sitting never sat, ended by the close-expired cron, closed as ${as} (student ${stronger >= 0 ? "+" : ""}${stronger} logits)`);
    const inv = await p6Invite("VERIFICATION", level, modules, `teil-cron-${as.toLowerCase()}-${level.toLowerCase()}-${Date.now()}@example.com`, `Verify Cron ${level}`);
    await checkInvitation(inv);
    const stop = await runUntil(inv.rawToken, level, () => undefined, (st) => (st.step === "CHECK" || st.step === "SECTION_INTRO") && st.teil?.sitting === 2, stronger);
    if (stop.step === "DONE" || stop.teil?.sitting !== 2) return bad(`expected to stop before the second sitting, got ${stop.step}`);
    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));
    const handedIn = (await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, attempt.id))).filter((r) => r.submittedAt).map((r) => r.section);

    // While the link is still valid the sweep leaves the attempt alone (the student may still come back).
    const early = await callCron();
    const [stillOpen] = await db.select().from(s.attempts).where(eq(s.attempts.id, attempt.id));
    if (early.status === 200 && !stillOpen.completedAt) ok(`sitting 1 handed in (${handedIn.join(", ")}); the cron leaves the attempt open while the link is valid`);
    else bad(`cron before the link's last day: ${early.status} ${JSON.stringify(early.body.teil)}, completed ${stillOpen.completedAt}`);

    // The student never comes back: the last hand-in two hours ago, the link's last day yesterday.
    const longAgo = new Date(Date.now() - 2 * 60 * 60_000);
    await db.update(s.sectionRuns).set({ submittedAt: longAgo }).where(and(eq(s.sectionRuns.attemptId, attempt.id), sql`${s.sectionRuns.submittedAt} is not null`));
    await db.update(s.attempts).set({ startedAt: new Date(longAgo.getTime() - 3 * 60 * 60_000) }).where(eq(s.attempts.id, attempt.id));
    await db.update(s.assessmentLinks).set({ expiresAt: new Date(Date.now() - 24 * 60 * 60_000) }).where(eq(s.assessmentLinks.assessmentId, inv.assessmentId));
    const swept = await callCron();
    const [closedAttempt] = await db.select().from(s.attempts).where(eq(s.attempts.id, attempt.id));
    const [link] = await db.select().from(s.assessmentLinks).where(eq(s.assessmentLinks.assessmentId, inv.assessmentId));
    if (swept.status === 200 && closedAttempt.completedAt && !closedAttempt.terminatedAt && (swept.body.teil?.closed ?? 0) >= 1)
      ok(`the cron route ended the abandoned attempt (teil sweep ${swept.body.teil?.closed} of ${swept.body.teil?.scanned} closed), link ${link.status}`);
    else return bad(`cron after the link's last day: ${swept.status} ${JSON.stringify(swept.body)}, completed ${closedAttempt.completedAt}, terminated ${closedAttempt.terminatedAt}`);

    let rail = await railOf(inv.assessmentId);
    const open = rail.computed?.teil;
    const openLine = `status ${rail.view.result?.status}, open ${open?.open}, not sat ${open?.notSat.join(",")}, outcome ${open?.outcome}, band ${open?.band}, sat ${open?.total?.toFixed(2)} of ${open?.max}, blockers ${codes(rail.blockers)}`;
    if (open?.open && open.notSat.join(",") === "W,S" && open.outcome === null && open.band === null && rail.view.result?.status === "AWAITING_REVIEW" && codes(rail.blockers).startsWith("OPEN_MODULES"))
      ok(`the result is open for the teacher: ${openLine}`);
    else bad(`open result: ${openLine}`);
    const refused = await finalizeResult(attempt.id, teacher.id, null);
    if (!refused.ok && (await resultOf(attempt.id)).status !== "FINAL") ok(`finalize refused while open (${refused.code})`);
    else bad(`an open result was finalized: ${JSON.stringify(refused)}`);
    const openRow = await resultOf(attempt.id);
    const openReport = buildTeilReport(
      {
        status: openRow.status,
        schoolName: org.name,
        studentName: "Verify",
        examDate: null,
        teacherName: teacher.name,
        finalizedAt: openRow.finalizedAt,
        attemptId: attempt.id,
        teil: openRow.computed?.teil,
        finalOutcome: openRow.finalOutcome,
        skillOverrides: openRow.skillOverrides,
      },
      resolveSigningSecret(process.env),
    );
    const listOpen = (await listStudents(org.id)).find((r) => r.assessmentId === inv.assessmentId);
    const resolved = await flow.resolveExamToken(inv.rawToken);
    const state = resolved.ctx ? await flow.loadState(resolved.ctx) : null;
    const crmOpen = integrationResultOf({ mode: "LEVEL_VERIFICATION", claimedLevel: level, result: { ...openRow, finalSkills: openRow.finalSkills } });
    if (!openReport.ok && listOpen?.teil?.open && listOpen.teil.outcome === null && listOpen.outcome !== "PASS" && !listOpen.teil.final && state?.step === "DONE" && state.finished?.result.waitingFor && !state.finished.result.teil && crmOpen?.outcome === "INCONCLUSIVE" && !crmOpen.final)
      ok(`no report, no pass anywhere: the list reads open (${listOpen.teil.total}/${listOpen.teil.max}, no outcome), the CRM ${crmOpen.outcome}, the student's link shows the end waiting for the teacher (${state.finished?.result.waitingFor})`);
    else bad(`while open: report ${openReport.ok}, list ${JSON.stringify(listOpen?.teil)?.slice(0, 200)} outcome ${listOpen?.outcome}, CRM ${crmOpen?.outcome} final ${crmOpen?.final}, student ${state?.step} ${state?.finished?.result.waitingFor} teil ${!!state?.finished?.result.teil}`);
    const openFaults = await pageFaults(inv.assessmentId, ["summary"]);
    if (openFaults.length === 0) ok("the teacher's result page renders the open result");
    else bad(`open result page: ${openFaults.join("; ")}`);

    const closed = await closeTeilResultAs(teacher, { assessmentId: inv.assessmentId, as, reason: "Zweite Sitzung nicht erschienen" });
    rail = await railOf(inv.assessmentId);
    const t = rail.computed?.teil;
    const counted = t?.skills.filter((x) => x.sat) ?? [];
    const rule = t && t.total !== null ? (atLeast(t.total, TEIL_PASS_SHARE * t.max) && counted.every((x) => x.reached) ? "PASS" : "FAIL") : null;
    const expected = as === "NOT_PASSED" ? "FAIL" : rule;
    const skillsLine = counted.map((x) => `${x.skill} ${x.score?.toFixed(2)}/${x.weight}${x.reached ? "" : " below min"}`).join(", ");
    if (closed.assessmentId !== null && closed.changed && t && !t.open && t.closedAs === as && t.max === 100 && t.outcome === expected && (as === "PARTIAL" || (t.band === null && t.reasons.some((r) => r.code === "NOT_SAT"))))
      ok(`closed as ${as}: ${skillsLine}; ${t.total?.toFixed(2)} of ${t.max}, ${t.outcome}${t.band ? ` ${t.band}` : ""}${as === "PARTIAL" ? " by the 70 % rule" : " whatever the modules sat say"}`);
    else bad(`closing as ${as}: ${JSON.stringify(closed)}, open ${t?.open}, closedAs ${t?.closedAs}, max ${t?.max}, outcome ${t?.outcome} vs ${expected}, band ${t?.band}`);
    if (rail.blockers.some((b) => b.code === "SHORT_CHECK")) {
      await markTeilShortsCheckedAs(teacher, { assessmentId: inv.assessmentId });
      console.log("       (decisive short answers marked checked first)");
    }
    const done = await finalizeResult(attempt.id, teacher.id, null);
    const final = await resultOf(attempt.id);
    if (done.ok && final.status === "FINAL" && final.finalOutcome === expected) ok(`finalized: ${final.finalOutcome}`);
    else return bad(`finalize after closing: ${JSON.stringify(done)}, blockers ${codes((await railOf(inv.assessmentId)).blockers)}, status ${final.status}, outcome ${final.finalOutcome}`);
    if (as === "NOT_PASSED") {
      const built = buildTeilReport(
        {
          status: final.status,
          schoolName: org.name,
          studentName: "Verify",
          examDate: null,
          teacherName: teacher.name,
          finalizedAt: final.finalizedAt,
          attemptId: attempt.id,
          teil: final.computed?.teil,
          finalOutcome: final.finalOutcome,
          skillOverrides: final.skillOverrides,
        },
        resolveSigningSecret(process.env),
      );
      if (built.ok && built.model.evaluation.outcome === "FAIL" && !built.model.evaluation.band && built.model.evaluation.closed?.as === "NOT_PASSED")
        ok(`the report reads not passed (closed NOT_PASSED, reason kept): ${built.model.skills.map((x) => `${x.name} ${x.points ?? "-"}`).join(", ")}`);
      else bad(`NOT_PASSED report: ${built.ok ? JSON.stringify(built.model.evaluation).slice(0, 300) : "refused"}`);
    }
    await afterFinal(inv, attempt.id, as === "PARTIAL");
  };

  /**
   * `--teil-paths`: the short-answer list (plan D11) on an Abschlusstest with every module. The student answers every
   * objective unit right except the short answers, each typed with one stray letter (the key does not take it). The
   * teacher sets the writing and speaking bands (lowering them until the listed answers decide the outcome, band or
   * course), then the list blocks finalize, and `mode` ends it: MARK (checked while still decisive, all counted wrong)
   * or ACCEPT_ALL (half accepted as correct, each lifting the listening points by exactly one unit, then the rest: no
   * list left, no marker needed).
   * The 200-point total is recomputed here from the part tallies after every decision.
   */
  const { canAcceptAsCorrect } = await import("../src/lib/exam/review-rows");
  const { ACCEPT_ACTION, RESPONSE_SUBJECT } = await import("../src/server/result-review");
  const { reestimateRun } = await import("../src/lib/exam/reestimate-run");
  const { answerFor: keyedAnswer } = await import("../src/lib/exam/key-answer");
  const { setTeilGradingBandsAs } = await import("../src/server/teil-decisions");
  const { TEIL_RUBRIC_CRITERIA } = await import("../src/lib/exam/teil/rubric");
  const { TEIL_WEIGHTS } = await import("../src/lib/exam/teil/scoring");
  type TeilResultT = import("../src/lib/exam/teil/scoring").TeilResult;
  /**
   * "Accept as correct" exactly as the result page's action writes it (actions.ts `acceptAsCorrect`, which needs a
   * session and redirects, so it cannot run here): score 1, the audit row the acceptances are read from, the section
   * re-estimated and the result recomputed.
   */
  const acceptShort = async (responseId: string) => {
    const [row] = await db.select().from(s.itemResponses).where(eq(s.itemResponses.id, responseId));
    const [run] = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.id, row.sectionRunId));
    if (!canAcceptAsCorrect(row)) return false;
    await db.update(s.itemResponses).set({ score: 1, isCorrect: true, updatedAt: new Date() }).where(eq(s.itemResponses.id, row.id));
    await db.insert(s.auditLogs).values({
      orgId: org.id,
      actorId: teacher.id,
      action: ACCEPT_ACTION,
      subjectType: RESPONSE_SUBJECT,
      subjectId: row.id,
      meta: { originalScore: row.score, originalCorrect: row.isCorrect, section: run.section, sequence: row.sequence },
    });
    await reestimateRun(run.id);
    await recomputeResult(run.attemptId);
    return true;
  };
  /** The 200-point rule recomputed here from the stored part tallies: per module raw / raw max x weight, summed. */
  const totalFromParts = (t: TeilResultT) => {
    let total = 0;
    for (const skill of t.modules) {
      const parts = t.parts.filter((p) => p.skill === skill && p.served && !p.deferred);
      const raw = parts.reduce((n, p) => n + (p.points ?? Number.NaN), 0);
      const rawMax = parts.reduce((n, p) => n + p.max, 0);
      total += (raw / rawMax) * TEIL_WEIGHTS[skill];
    }
    return total;
  };
  const shortListRun = async (level: TeilLevel, modules: TeilSkill[], mode: "MARK" | "ACCEPT_ALL") => {
    console.log(`     Abschlusstest ${level}, short answers typed with a slip, ${mode === "MARK" ? "none accepted, marked checked" : "half accepted, then the rest"}`);
    const inv = await p6Invite("FINAL", level, modules, `teil-shorts-${mode.toLowerCase()}-${level.toLowerCase()}-${Date.now()}@example.com`, `Verify Shorts ${level}`);
    await checkInvitation(inv);
    const slip = (snap: ItemSnapshot): ItemAnswer => (snap.type === "SHORT_TEXT" && snap.key.kind === "SHORT_TEXT" ? { text: `${snap.key.accepted[0]}x` } : keyedAnswer(snap, true));
    const end = await simulateStudent(inv.rawToken, { ...student(level, () => undefined), writing: () => "", speaking: () => "", objective: slip });
    if (end.step !== "DONE") return bad(`the Abschlusstest ended on ${end.step}`);
    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));
    let rail = await railOf(inv.assessmentId);
    const shortRows = rail.view.responses.filter((r) => r.itemSnapshot.type === "SHORT_TEXT");
    if (shortRows.length === 0) return console.log("       no short answer was served at this level: nothing to check");

    // The teacher's bands: every criterion 4 first, then one band lower at a time until the listed answers decide something.
    const tasks = rail.view.responses.filter((r) => r.itemSnapshot.type === "WRITING_PROMPT" || r.itemSnapshot.type === "SPEAKING_PROMPT");
    const criteriaOf = (r: (typeof tasks)[number]): readonly string[] => {
      const scoring = inv.teil.parts.find((p) => p.id === r.itemSnapshot.teil?.part)?.scoring;
      return scoring && isTeilProductiveScoring(scoring) ? TEIL_RUBRIC_CRITERIA[scoring] : [];
    };
    const bandsOf = new Map(tasks.map((r) => [r.id, Object.fromEntries(criteriaOf(r).map((id) => [id, 4])) as Record<string, number>]));
    const setBands = async (r: (typeof tasks)[number]) => {
      const g = rail.view.gradings.find((x) => x.itemResponseId === r.id);
      if (!g) return { assessmentId: null, error: "no grading row" };
      const fields: Record<string, string> = { gradingId: g.id, tab: r.itemSnapshot.section, reason: "Bewertung nach Aufnahme" };
      for (const [id, b] of Object.entries(bandsOf.get(r.id)!)) fields[`band.${id}`] = String(b);
      return setTeilGradingBandsAs(teacher, formOf(fields));
    };
    for (const r of tasks) {
      const out = await setBands(r);
      if (out.assessmentId === null || ("error" in out && out.error)) bad(`bands for ${r.itemSnapshot.teil?.part}: ${JSON.stringify(out)}`);
    }
    rail = await railOf(inv.assessmentId);
    const steps = tasks.flatMap((r) => Object.keys(bandsOf.get(r.id)!).map((id) => ({ r, id })));
    let lowered = 0;
    for (let i = 0; i < 4 * steps.length && !rail.computed?.teil?.shortCheck.decisive; i++) {
      const { r, id } = steps[i % steps.length];
      const bands = bandsOf.get(r.id)!;
      if (bands[id] === 0) continue;
      bands[id] -= 1;
      lowered += 1;
      await setBands(r);
      rail = await railOf(inv.assessmentId);
    }
    let t = rail.computed?.teil;
    if (!t?.shortCheck.decisive || t.total === null) return bad(`no band setting made the short answers decisive (${t?.shortCheck.unmatched} listed, outcome ${t?.outcome} ${t?.band})`);
    const hBefore = t.skills.find((x) => x.skill === "H");
    const before = { total: t.total, outcome: t.outcome, band: t.band, recommendation: t.recommendation, hRaw: hBefore?.raw ?? 0, hMax: hBefore?.rawMax ?? 0 };
    const recomputed = totalFromParts(t);
    console.log(`       ${shortRows.length} short answer(s) served (${[...new Set(shortRows.map((r) => r.itemSnapshot.teil?.part))].join(", ")}); W/S bands lowered ${lowered} step(s) from all 4`);
    if (t.max === 200 && Math.abs(recomputed - t.total) < 1e-9 && t.skills.every((x) => x.sat && !x.pending))
      ok(`200-point total from the part tallies ${recomputed.toFixed(3)} = engine ${t.total.toFixed(3)} of ${t.max}: ${t.skills.map((x) => `${x.skill} ${x.raw}/${x.rawMax} -> ${x.score?.toFixed(2)}`).join(", ")}`);
    else bad(`total: engine ${t.total} of ${t.max}, from parts ${recomputed}`);
    const finalizeRefused = await finalizeResult(attempt.id, teacher.id, null);
    if (t.shortCheck.unmatched === shortRows.length && rail.shorts.length === shortRows.length && rail.blockers.some((b) => b.code === "SHORT_CHECK") && !finalizeRefused.ok && (await resultOf(attempt.id)).status !== "FINAL")
      ok(`${t.shortCheck.unmatched} listed answer(s) decide it (now ${t.outcome}${t.band ? ` ${t.band}` : ""}, next ${t.recommendation}, ${t.total.toFixed(2)}): finalize refused (${finalizeRefused.code}), blockers ${codes(rail.blockers)}`);
    else bad(`before the teacher looks: listed ${t.shortCheck.unmatched}/${rail.shorts.length} of ${shortRows.length}, blockers ${codes(rail.blockers)}, finalize ${JSON.stringify(finalizeRefused)}`);

    if (mode === "MARK") {
      // The teacher looked and takes none of them: marked checked while they still decide it, all counted wrong.
      const marked = await markTeilShortsCheckedAs(teacher, { assessmentId: inv.assessmentId });
      rail = await railOf(inv.assessmentId);
      t = rail.computed?.teil;
      if (marked.assessmentId !== null && marked.changed && t?.shortCheck.checked && t.shortCheck.decisive && t.shortCheck.unmatched === shortRows.length && !rail.blockers.some((b) => b.code === "SHORT_CHECK") && t.outcome === before.outcome && t.band === before.band && t.total === before.total)
        ok(`marked checked while still decisive: SHORT_CHECK gone (blockers ${codes(rail.blockers)}), the ${t.shortCheck.unmatched} answers stay wrong, still ${t.outcome}${t.band ? ` ${t.band}` : ""} ${t.total.toFixed(2)}`);
      else bad(`mark checked: ${JSON.stringify(marked)}, checked ${t?.shortCheck.checked}, blockers ${codes(rail.blockers)}, ${t?.outcome} ${t?.band} ${t?.total}`);
    } else {
      // Accept some first (half, rounded up): each lifts its listening part by exactly one unit.
      const some = shortRows.slice(0, Math.ceil(shortRows.length / 2));
      for (const r of some) if (!(await acceptShort(r.id))) bad(`accept ${r.id} refused`);
      rail = await railOf(inv.assessmentId);
      t = rail.computed?.teil;
      const h = t?.skills.find((x) => x.skill === "H");
      const lift = (some.length * TEIL_WEIGHTS.H) / before.hMax;
      if (t && t.total !== null && h && h.raw === before.hRaw + some.length && h.rawMax === before.hMax && Math.abs(t.total - before.total - lift) < 1e-9 && Math.abs(totalFromParts(t) - t.total) < 1e-9 && t.shortCheck.unmatched === shortRows.length - some.length && rail.shorts.length === t.shortCheck.unmatched)
        ok(`${some.length} accepted: H ${before.hRaw} -> ${h.raw} of ${h.rawMax}, total ${before.total.toFixed(2)} -> ${t.total.toFixed(2)} (+${lift.toFixed(2)}), ${t.shortCheck.unmatched} still listed, ${t.outcome}${t.band ? ` ${t.band}` : ""}, decisive ${t.shortCheck.decisive}, blockers ${codes(rail.blockers)}`);
      else bad(`after accepting ${some.length}: H ${h?.raw}/${h?.rawMax} (was ${before.hRaw}/${before.hMax}), total ${t?.total} vs ${before.total + lift}, listed ${t?.shortCheck.unmatched}/${rail.shorts.length}`);
      if (t?.shortCheck.decisive) {
        const still = await finalizeResult(attempt.id, teacher.id, null);
        if (!still.ok && rail.blockers.some((b) => b.code === "SHORT_CHECK")) ok(`the rest still decide it: finalize still refused (${still.code})`);
        else bad(`finalize with decisive answers left: ${JSON.stringify(still)}`);
      }
      for (const r of shortRows.slice(some.length)) if (!(await acceptShort(r.id))) bad(`accept ${r.id} refused`);
      rail = await railOf(inv.assessmentId);
      t = rail.computed?.teil;
      const hAll = t?.skills.find((x) => x.skill === "H");
      const changed = t && (t.outcome !== before.outcome || t.band !== before.band || t.recommendation !== before.recommendation);
      if (t && t.total !== null && hAll && hAll.raw === before.hRaw + shortRows.length && t.shortCheck.unmatched === 0 && !t.shortCheck.decisive && !t.shortCheck.checked && !rail.blockers.some((b) => b.code === "SHORT_CHECK") && changed)
        ok(`all accepted: nothing listed, no marker needed; H ${hAll.raw}/${hAll.rawMax}, ${t.total.toFixed(2)} of 200, ${before.outcome}${before.band ? ` ${before.band}` : ""} -> ${t.outcome}${t.band ? ` ${t.band}` : ""} (next ${before.recommendation} -> ${t.recommendation})`);
      else bad(`all accepted: H ${hAll?.raw}, listed ${t?.shortCheck.unmatched}, decisive ${t?.shortCheck.decisive}, blockers ${codes(rail.blockers)}, ${before.outcome} ${before.band} -> ${t?.outcome} ${t?.band}`);
    }
    if (t && t.total !== null && Math.abs(totalFromParts(t) - t.total) < 1e-9 && t.max === 200) ok(`200-point total after the decisions: ${t.total.toFixed(3)} (parts agree)`);
    else bad(`total after the decisions: engine ${t?.total}, parts ${t ? totalFromParts(t) : null}`);
    const notDone = rail.checklist.rows.filter((r) => r.state !== "done").map((r) => `${r.section}:${r.state}`);
    if (rail.blockers.length > 0 || notDone.length > 0) bad(`before finalize: blockers ${codes(rail.blockers)}, checklist ${notDone.join(" ")}`);
    const done = await finalizeResult(attempt.id, teacher.id, null);
    const final = await resultOf(attempt.id);
    const ft = final.computed?.teil;
    if (done.ok && final.status === "FINAL" && final.finalOutcome === t?.outcome && ft && t?.total !== null && t?.total !== undefined && ft.total !== null && Math.abs(ft.total - t.total) < 1e-9)
      ok(`finalized: ${final.finalOutcome}${ft.band ? ` ${ft.band}` : ""}, ${ft.total.toFixed(2)} of 200, next ${ft.recommendation}`);
    else return bad(`finalize: ${JSON.stringify(done)}, status ${final.status}, outcome ${final.finalOutcome} vs ${t?.outcome}`);
    await afterFinal(inv, attempt.id, false);
  };

  const imageRoute = await import("../src/app/api/c/[token]/exam/image/[position]/[sequence]/[slot]/route");
  const pictureRun = async (level: TeilLevel, modules: TeilSkill[]) => {
    const parts = await db
      .selectDistinct({ part: s.teilSets.part })
      .from(s.stimuli)
      .innerJoin(s.teilSets, eq(s.teilSets.id, s.stimuli.teilSetId))
      .where(and(eq(s.teilSets.level, level), eq(s.teilSets.status, "APPROVED"), sql`jsonb_array_length(coalesce(${s.stimuli.images}, '[]'::jsonb)) > 0`));
    const frozen = freezeTeil("VERIFICATION", level, TEIL_MODULE_ORDER);
    for (const { part } of parts) {
      const skill = frozen.parts.find((p) => p.id === part)?.skill;
      if (!skill || !modules.includes(skill)) continue;
      const email = `teil-pictures-${level.toLowerCase()}-${Date.now()}@example.com`;
      const sets = stock.filter((x) => x.level === level && x.part === part).reduce((n, x) => Math.max(n, x.sets), 0);
      let found: { token: string; st: CandidateState } | null = null;
      for (let i = 0; i <= sets && !found; i++) {
        const inv = await p6Invite("VERIFICATION", level, [skill], email, `Verify Pictures ${level}`);
        const st = await runUntil(inv.rawToken, level, () => undefined, (x) => x.step === "DONE" || (x.step === "ITEM" && !!x.current?.item?.stimulus?.images?.length));
        if (st.step === "ITEM") found = { token: inv.rawToken, st };
      }
      if (!found) {
        bad(`${part}: no text with pictures served over ${sets + 1} invitations of one student`);
        continue;
      }
      const cur = found.st.current!;
      const slots = cur.item!.stimulus!.images!.map((x) => x.slot);
      const call = (slot: string) => {
        const params = { token: found!.token, position: String(cur.position), sequence: String(cur.item!.sequence), slot };
        return imageRoute.GET(new NextRequest(`http://localhost:3100/api/c/${params.token}/exam/image/${params.position}/${params.sequence}/${slot}`), { params: Promise.resolve(params) });
      };
      const answers = await Promise.all(slots.map(async (slot) => {
        const res = await call(slot);
        const bytes = Buffer.from(await res.arrayBuffer());
        return res.status === 200 && res.headers.get("content-type") === "image/webp" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
      }));
      const unknown = await call(`s${slots.length}`);
      if (answers.every(Boolean) && unknown.status === 404) ok(`${part}: the text's ${slots.length} picture(s) reach the student as slots ${slots.join(" ")} and the image route serves each as image/webp (one more slot: 404)`);
      else bad(`${part}: picture slots ${slots.join(" ")} served ${answers.join(",")}, unknown slot ${unknown.status}`);
    }
  };

  /**
   * A split official task (lead 2026-12-07, src/lib/exam/teil/partner.ts): per part of the level whose bank holds a set
   * with a partner, the same student is invited to the part's module until the draw serves such a set (unseen sets
   * come first, so at most once per set). Then: the partner's questions follow the drawn set's question on the same
   * clip, the part page shows each shared clip once, both keys count as seen, and the part's maximum and points are
   * what `countedUnits` gives.
   */
  const { teilPromiseAudit } = await import("../src/server/teil-sets");
  const { countedUnits } = await import("../src/lib/exam/teil/computed");
  const partnerRun = async (level: TeilLevel, modules: TeilSkill[]) => {
    const { pairs } = await teilPromiseAudit(org.id);
    const frozen = freezeTeil("VERIFICATION", level, TEIL_MODULE_ORDER);
    for (const part of [...new Set(pairs.filter((p) => p.level === level).map((p) => p.part))]) {
      const fp = frozen.parts.find((p) => p.id === part);
      if (!fp || !modules.includes(fp.skill)) continue;
      const drawnKeys = new Set(pairs.filter((p) => p.level === level && p.part === part).map((p) => p.key));
      const email = `teil-partner-${level.toLowerCase()}-${part.toLowerCase()}-${Date.now()}@example.com`;
      const sets = stock.filter((x) => x.level === level && x.part === part).reduce((n, x) => Math.max(n, x.sets), 0);
      let found: { inv: Awaited<ReturnType<typeof p6Invite>>; states: CandidateState[] } | null = null;
      let tries = 0;
      for (; tries <= sets && !found; tries++) {
        const inv = await p6Invite("VERIFICATION", level, [fp.skill], email, `Verify Partner ${level}`);
        const states: CandidateState[] = [];
        const record = (st: CandidateState) => states.push(candidateSafe(st) as CandidateState);
        // Up to the part's page: its items are served then, so the next draw counts them as seen.
        const at = await runUntil(inv.rawToken, level, record, (st) => st.step === "DONE" || (st.step === "ITEM" && st.current?.item?.part?.id === part));
        if (at.step !== "ITEM") continue;
        const [att] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));
        const run = (await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, att.id))).find((r) => r.section === TEIL_SECTION[fp.skill]);
        const plan = run?.itemPlan ?? [];
        const planned = plan.length ? await db.select({ key: s.teilSets.key }).from(s.items).innerJoin(s.teilSets, eq(s.teilSets.id, s.items.teilSetId)).where(inArray(s.items.id, plan)) : [];
        if (!planned.some((r) => drawnKeys.has(r.key))) continue;
        await runUntil(inv.rawToken, level, record, () => false);
        found = { inv, states };
      }
      if (!found) {
        bad(`${level} ${part}: no set with a partner drawn over ${tries} invitations of one student`);
        continue;
      }
      const [att] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, found.inv.assessmentId));
      const rows = (
        await db
          .select({ sequence: s.itemResponses.sequence, snapshot: s.itemResponses.itemSnapshot })
          .from(s.itemResponses)
          .innerJoin(s.sectionRuns, eq(s.sectionRuns.id, s.itemResponses.sectionRunId))
          .where(eq(s.sectionRuns.attemptId, att.id))
      )
        .filter((r) => r.snapshot.teil?.part === part)
        .sort((a, b) => a.sequence - b.sequence);
      const formats = fp.components.map((c) => c.format as string);
      const own = rows.filter((r) => formats.includes(r.snapshot.teil!.format));
      const riders = rows.filter((r) => !formats.includes(r.snapshot.teil!.format));
      const keys = [...new Set(rows.map((r) => r.snapshot.teil!.setKey))];
      const clip = (r: (typeof rows)[number]) => `${r.snapshot.stimulus?.audioKey ?? ""}|${r.snapshot.stimulus?.body.replace(/\s+/gu, " ").trim() ?? ""}`;
      // The two halves' questions on one clip sit together, one after the other (in the book's order, printed here).
      const order = rows.map(clip);
      const scattered = [...new Set(order)].filter((c) => {
        const at = order.flatMap((x, i) => (x === c ? [i] : []));
        return at[at.length - 1] - at[0] !== at.length - 1;
      });
      const line = `${level} ${part}: ${keys.join(" + ")} served as one part, ${own.length} + ${riders.length} questions in the order ${rows.map((r) => r.snapshot.teil!.format).join(" ")}`;
      // A part with more components also serves its other sets (C1 H3: SHORT + MC3), so the pair is two of the keys.
      if (keys.length >= 2 && riders.length > 0 && scattered.length === 0) ok(line);
      else bad(`${line}; ${scattered.length} clip(s) with questions apart`);

      const page = found.states.find((st) => st.step === "ITEM" && st.current?.item?.part?.id === part && (st.current.blocks?.length ?? 0) > 0)?.current;
      const clips = new Set(rows.filter((r) => r.snapshot.stimulus).map(clip));
      const blockSizes = page?.blocks?.map((b) => b.sequences.length) ?? [];
      if (page && blockSizes.length === clips.size && blockSizes.reduce((n, x) => n + x, 0) === rows.length)
        ok(`${level} ${part}: the part page shows each of its ${clips.size} clip(s) once, with ${blockSizes.join("/")} question(s) under them`);
      else bad(`${level} ${part}: part page blocks ${blockSizes.join("/") || "none"} for ${clips.size} clip(s) and ${rows.length} questions`);

      const seen = await teilSetsSeenBy(org.id, email, "00000000-0000-0000-0000-000000000000");
      if (keys.every((k) => seen.has(k))) ok(`${level} ${part}: both halves count as seen by key`);
      else bad(`${level} ${part}: seen ${keys.filter((k) => seen.has(k)).length} of ${keys.length} halves`);

      const result = await resultOf(att.id);
      const tally = result?.computed?.teil?.parts.find((p) => p.part === part);
      const units = rows.reduce((n, r) => n + teilUnits(r.snapshot), 0);
      const partnerUnits = riders.reduce((n, r) => n + teilUnits(r.snapshot), 0);
      const templateUnits = fp.components.reduce((n, c) => n + c.units, 0);
      const ppu = fp.pointsPerUnit ?? 1;
      const max = countedUnits(units, partnerUnits, templateUnits) * ppu;
      const points = tally ? (tally.right * max) / units : null;
      const scoreLine = `${level} ${part}: ${tally?.right ?? "-"} of ${tally?.units ?? "-"} right = ${tally?.points ?? "-"} of ${tally?.max ?? "-"} points (template ${templateUnits}, drawn half ${units - partnerUnits}, partner ${partnerUnits})`;
      if (tally && tally.units === units && tally.max === max && tally.points !== null && points !== null && Math.abs(tally.points - points) < 1e-9) ok(scoreLine);
      else bad(`${scoreLine}; expected ${points} of ${max}`);
    }
  };

  /**
   * A dialogue the way the browser drives it (step 6): an invitation to Sprechen alone as the wizard makes it, then
   * every turn through the candidate routes in process: the turn route serves each line, recordings go through media
   * init (with the turn and an audio mime), part and complete, one turn is typed after a failed take, one is closed
   * empty, one is recorded again after a reload left its first take unfinished. A fake transcriber stands in for
   * Scribe (decisions and the transcription job) and a fake model for the grader: no provider is called. Then the
   * grading opens once and is proposed, the teacher confirms and finalizes, and the German report, the teacher's result
   * page and every candidate body are read for the exchange and for leaks.
   */
  const turnRoute = await import("../src/app/api/c/[token]/exam/dialog/turn/route");
  const closeRoute = await import("../src/app/api/c/[token]/exam/dialog/close/route");
  const mediaInitRoute = await import("../src/app/api/c/[token]/exam/media/init/route");
  const mediaPartRoute = await import("../src/app/api/c/[token]/media/part/route");
  const mediaCompleteRoute = await import("../src/app/api/c/[token]/media/complete/route");
  const { setTranscriber } = await import("../src/lib/transcription");
  const { runTranscription } = await import("../src/lib/transcribe-job");
  const { runGrading } = await import("../src/lib/exam-results");
  const { bandField, proposedBands } = await import("../src/components/panel/teil/grading-model");
  const { buildDetail, dialogReportLabels } = await import("../src/components/panel/report/detail-model");
  const { DetailSheet } = await import("../src/components/panel/report/detail-sheet");
  const { dialogRuleMatches, dialogLine } = await import("../src/lib/exam/teil/dialog");
  const { isTeilProductiveScoring } = await import("../src/lib/exam/teil/rubric");
  const unescape = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

  type Route = (req: InstanceType<typeof NextRequest>, ctx: { params: Promise<{ token: string }> }) => Promise<Response>;
  const dialogueRunOnce = async (level: TeilLevel, deferred: readonly string[]) => {
    const parts = freezeTeil("VERIFICATION", level, ["S"], { defer: deferred }).parts.filter((p) => !p.deferred && isDialogPart(p));
    if (parts.length === 0) {
      console.log(`     ${level}: no dialogue part with stock, no dialogue run (deferred: ${deferred.join(" ") || "none"})`);
      return;
    }
    console.log(`     ${level} dialogue through the candidate routes (${parts.map((p) => p.id).join(" ")}), Sprechen alone`);
    const inv = await p6Invite("VERIFICATION", level, ["S"], `teil-dialog-${level.toLowerCase()}-${Date.now()}@example.com`, `Verify Dialog ${level}`);
    await checkInvitation(inv);
    const token = inv.rawToken;
    /** Every candidate body of this run: the states and every route answer (turn, close, init, part, complete). */
    const bodies: string[] = [];
    const routeBodies: string[] = [];
    const send = async (route: Route, method: "POST" | "PUT", path: string, body: unknown, query = "") => {
      const bytes = body instanceof Uint8Array;
      const res = await route(
        new NextRequest(`http://localhost:3100/api/c/${token}${path}${query}`, {
          method,
          headers: { "content-type": bytes ? "application/octet-stream" : "application/json", "x-forwarded-for": "10.9.9.7" },
          body: bytes ? new Blob([body as Uint8Array<ArrayBuffer>]) : JSON.stringify(body),
        }),
        { params: Promise.resolve({ token }) },
      );
      const text = await res.text();
      routeBodies.push(text);
      return { status: res.status, text, body: JSON.parse(text) as Record<string, unknown> };
    };

    // The fake transcriber: what each recording "says", by storage key; every call is counted.
    const said = new Map<string, string>();
    const sttCalls: string[] = [];
    setTranscriber({
      name: "verify-scribe",
      available: true,
      async transcribe(input) {
        sttCalls.push(input.storageKey);
        const text = said.get(input.storageKey);
        if (text === undefined) throw new Error("the fake transcriber knows no such recording");
        await new Promise((r) => setTimeout(r, 30));
        const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ text: w, startMs: 300 + i * 450, endMs: 300 + i * 450 + 380 }));
        return { text, words, language: "deu", model: "verify-scribe", costUsd: null, durationMs: null };
      },
    });

    type Plan = { kind: "REC" | "TYPED" | "EMPTY"; reload?: boolean };
    const planFor = (n: number): Plan[] =>
      n >= 5
        ? [{ kind: "REC" }, { kind: "TYPED" }, { kind: "REC", reload: true }, { kind: "EMPTY", reload: true }, ...Array.from({ length: n - 4 }, (): Plan => ({ kind: "REC" }))]
        : n === 4
          ? [{ kind: "REC", reload: true }, { kind: "TYPED" }, { kind: "EMPTY" }, { kind: "REC" }]
          : [{ kind: "REC", reload: true }, { kind: "TYPED" }, { kind: "EMPTY" }, ...Array.from({ length: Math.max(0, n - 3) }, (): Plan => ({ kind: "REC" }))];
    const audio = new Uint8Array(new ArrayBuffer(6000)).map((_, i) => (i * 31) % 251);
    type Driven = { responseId: string; part: string; plans: Plan[]; answers: string[]; expected: Array<{ line: "DEFAULT" | "ALT"; reason: string }>; lastRecording: string | null; abandoned: string[]; failed: string[]; faults: string[] };
    const driven: Driven[] = [];

    const drive = async ({ position, sequence, responseId, snapshot }: { position: number; sequence: number; responseId: string; snapshot: (typeof s.itemResponses.$inferSelect)["itemSnapshot"] }) => {
      if (snapshot.key.kind !== "DIALOG") throw new Error("not a dialogue");
      const key = snapshot.key;
      const n = key.turns.length;
      const where = { sectionPosition: position, sequence };
      const plans = planFor(n);
      const run: Driven = { responseId, part: snapshot.teil?.part ?? "?", plans, answers: [], expected: [], lastRecording: null, abandoned: [], failed: [], faults: [] };
      driven.push(run);
      const fault = (m: string) => run.faults.push(m);
      /** What the answer to turn k says: the phrase that chooses the next turn's alternative, when it has one. */
      const answerTo = (k: number) => {
        const phrase = key.turns[k + 1]?.alt?.when.any[0]?.replace(/\*$/, "");
        return phrase ? `Hm, also ${phrase}, das meine ich wirklich.` : `Das ist meine Antwort auf Frage ${k + 1}, mit einem Beispiel aus meinem Alltag.`;
      };
      /** One take of turn k: init (turn, audio mime), one part, then complete; `abandon` stops before complete (a reload), `fail` sends no part. */
      const take = async (k: number, text: string, how: "DONE" | "ABANDON" | "FAIL") => {
        const init = await send(mediaInitRoute.POST as Route, "POST", "/exam/media/init", { ...where, turn: k, mime: "audio/webm;codecs=opus" });
        if (init.status !== 200) {
          fault(`turn ${k + 1}: media init ${init.status} ${String(init.body.error)}`);
          return null;
        }
        const ref = String(init.body.uploadRef);
        if (!String(init.body.mime).startsWith("audio/webm")) fault(`turn ${k + 1}: init answered mime ${String(init.body.mime)}`);
        const [asset] = await db.select().from(s.mediaAssets).where(eq(s.mediaAssets.id, ref));
        if (asset.dialogTurn !== k) fault(`turn ${k + 1}: the asset carries turn ${asset.dialogTurn}`);
        said.set(asset.storageKey, text);
        if (how === "FAIL") {
          const done = await send(mediaCompleteRoute.POST as Route, "POST", "/media/complete", { uploadRef: ref, durationMs: 1000 });
          if (done.body.error !== "NO_PARTS") fault(`turn ${k + 1}: a take without parts completed as ${done.status}`);
          run.failed.push(ref);
          return ref;
        }
        const part = await send(mediaPartRoute.PUT as Route, "PUT", "/media/part", audio, `?ref=${ref}&part=1`);
        if (part.status !== 200) fault(`turn ${k + 1}: part upload ${part.status}`);
        if (how === "ABANDON") {
          run.abandoned.push(ref);
          return ref;
        }
        const done = await send(mediaCompleteRoute.POST as Route, "POST", "/media/complete", { uploadRef: ref, durationMs: 9000 });
        if (done.status !== 200) fault(`turn ${k + 1}: complete ${done.status} ${String(done.body.error)}`);
        return ref;
      };
      const serve = async (k: number) => {
        const r = await send(turnRoute.POST as Route, "POST", "/exam/dialog/turn", { ...where, turn: k });
        if (r.status !== 200 || typeof r.body.src !== "string" || r.body.text !== null || r.body.turn !== k || r.body.turns !== n) fault(`turn ${k + 1}: served ${r.status} ${r.text.slice(0, 120)}`);
        return r;
      };
      /** A recording that no decision will transcribe goes to the transcription job at once, as the cron would. */
      const pendingBatch: string[] = [];

      for (let k = 0; k < n; k++) {
        const before = sttCalls.length;
        await serve(k);
        const prevPlan = plans[k - 1];
        const alt = !!key.turns[k].alt;
        run.expected.push(!alt ? { line: "DEFAULT", reason: "NO_ALT" } : prevPlan?.kind === "EMPTY" ? { line: "DEFAULT", reason: "NO_ANSWER" } : { line: "ALT", reason: "MATCH" });
        const wantCalls = alt && prevPlan?.kind === "REC" ? 1 : 0;
        if (sttCalls.length - before !== wantCalls) fault(`turn ${k + 1}: the decision called the transcriber ${sttCalls.length - before} time(s), expected ${wantCalls}`);
        // The recording the decision just transcribed: the job finds it done.
        for (const ref of pendingBatch.splice(0)) {
          const out = await runTranscription(ref);
          if (out.status === "SKIPPED" ? out.reason !== "already transcribed" : out.status !== "DONE") fault(`transcription job after the decision: ${JSON.stringify(out)}`);
        }
        const plan = plans[k];
        const text = answerTo(k);
        /** A reload: the line is served a second time from the stored decision, with no new transcription. */
        const reserve = async () => {
          const calls = sttCalls.length;
          const again = await serve(k);
          if (again.body.servesLeft !== 0 || sttCalls.length !== calls) fault(`turn ${k + 1}: the second serve left ${String(again.body.servesLeft)} serve(s) and called the transcriber ${sttCalls.length - calls} time(s)`);
        };
        if (plan.kind === "REC") {
          if (plan.reload) {
            // The page is reloaded while the answer is recorded: the take stays unfinished, the line is served again
            // and the turn is recorded once more.
            await take(k, text, "ABANDON");
            await reserve();
          }
          const ref = await take(k, text, "DONE");
          run.answers.push(text);
          if (!ref) continue;
          if (k === n - 1) run.lastRecording = ref;
          else if (key.turns[k + 1]?.alt) pendingBatch.push(ref);
          else {
            const out = await runTranscription(ref);
            if (out.status !== "DONE") fault(`turn ${k + 1}: transcription job ${JSON.stringify(out)}`);
          }
        } else if (plan.kind === "TYPED") {
          // The recording fails (no part arrives), the candidate types the answer instead.
          await take(k, text, "FAIL");
          const closed = await send(closeRoute.POST as Route, "POST", "/exam/dialog/close", { ...where, turn: k, text });
          if (closed.status !== 200) fault(`turn ${k + 1}: typed close ${closed.status} ${closed.text.slice(0, 100)}`);
          run.answers.push(text);
        } else {
          // The page is reloaded while the line plays (the line comes again), then the turn ends without an answer.
          if (plan.reload) await reserve();
          const closed = await send(closeRoute.POST as Route, "POST", "/exam/dialog/close", { ...where, turn: k });
          if (closed.status !== 200) fault(`turn ${k + 1}: empty close ${closed.status}`);
          run.answers.push("");
        }
      }
      // A turn after the last one is refused; a repeated close (a second tab, with text this time) changes nothing.
      const beyond = await send(turnRoute.POST as Route, "POST", "/exam/dialog/turn", { ...where, turn: n });
      if (beyond.body.error !== "TURN_OUT_OF_RANGE") fault(`a turn after the last: ${beyond.status} ${String(beyond.body.error)}`);
      const emptyTurn = plans.findIndex((p) => p.kind === "EMPTY");
      const again = await send(closeRoute.POST as Route, "POST", "/exam/dialog/close", { ...where, turn: emptyTurn, text: "Noch ein Satz aus dem zweiten Tab." });
      if (again.status !== 200) fault(`a repeated close: ${again.status} ${String(again.body.error)}`);
    };

    const end = await simulateStudent(token, { ...student(level, (st) => bodies.push(JSON.stringify(candidateSafe(st)))), dialogue: drive });
    if (end.step !== "DONE") return bad(`the dialogue run ended on ${end.step}`);
    if (driven.length !== parts.length) bad(`${driven.length} dialogue(s) driven, ${parts.length} part(s) expected`);
    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, inv.assessmentId));

    // The clock of the module: the drawn tasks' own time, a dialogue with its partner audio and overhead (D12).
    const [sRun] = await db.select().from(s.sectionRuns).where(and(eq(s.sectionRuns.attemptId, attempt.id), eq(s.sectionRuns.section, "SPEAKING")));
    const sRows = await db.select().from(s.itemResponses).where(eq(s.itemResponses.sectionRunId, sRun.id));
    const tasks = sRows.flatMap((r) => {
      const c = r.itemSnapshot.content;
      if (c.kind !== "SPEAKING") return [];
      const k = r.itemSnapshot.key;
      return [{ thinkSeconds: c.thinkSeconds, answerSeconds: c.answerSeconds, ...(c.dialog && k.kind === "DIALOG" ? { extraSeconds: dialogExtraSeconds(k) } : {}) }];
    });
    const template = teilModuleMinutes(inv.teil, "S");
    const minutes = (sRun.deadlineAt!.getTime() - sRun.startedAt!.getTime()) / 60_000;
    const extras = tasks.map((t) => t.extraSeconds).filter((x): x is number => x !== undefined);
    if (minutes === teilSpeakingMinutes(template, tasks)) ok(`Sprechen clock ${minutes} min (template ${template}; ${tasks.length} task(s), dialogue partner audio and overhead ${extras.join(", ")} s)`);
    else bad(`Sprechen clock ${minutes} min, expected ${teilSpeakingMinutes(template, tasks)}`);

    for (const d of driven) {
      const [row] = await db.select().from(s.itemResponses).where(eq(s.itemResponses.id, d.responseId));
      const key = row.itemSnapshot.key.kind === "DIALOG" ? row.itemSnapshot.key : null;
      if (!key) continue;
      const turns = row.answer?.turns ?? [];
      const decided = turns.map((t) => t?.partner);
      const decisions = decided.map((p) => (p ? `${p.line === "ALT" ? "alt" : "default"}/${p.reason}${p.from ? `/${p.from.toLowerCase()}` : ""}` : "none"));
      const want = d.expected.map((e) => `${e.line === "ALT" ? "alt" : "default"}/${e.reason}`);
      const serves = decided.map((p) => p?.serves ?? 0);
      const wantServes = d.plans.map((p) => (p.reload ? 2 : 1));
      const kinds = turns.map((t) => (t?.mediaAssetId ? "recording" : t?.text?.trim() ? "typed" : t?.closedEmpty ? "empty" : "open"));
      const wantKinds = d.plans.map((p) => (p.kind === "REC" ? "recording" : p.kind === "TYPED" ? "typed" : "empty"));
      const line = `${d.part}: ${turns.length} turns [${kinds.join(", ")}], decisions [${decisions.join(", ")}], serves [${serves.join(",")}]`;
      if (d.faults.length === 0 && turns.length === key.turns.length && JSON.stringify(decisions.map((x) => x.split("/").slice(0, 2).join("/"))) === JSON.stringify(want) && JSON.stringify(serves) === JSON.stringify(wantServes) && JSON.stringify(kinds) === JSON.stringify(wantKinds))
        ok(`dialogue ${line}: each decision stored once (a second serve kept it and called no transcriber)`);
      else bad(`dialogue ${line}; expected decisions [${want.join(", ")}], serves [${wantServes.join(",")}], kinds [${wantKinds.join(", ")}]; faults: ${d.faults.join("; ") || "none"}`);

      const assets = await db.select().from(s.mediaAssets).where(eq(s.mediaAssets.itemResponseId, d.responseId));
      const attached = new Set(turns.map((t) => t?.mediaAssetId).filter(Boolean));
      const leftOver = assets.filter((a) => d.abandoned.includes(a.id));
      const failedTakes = assets.filter((a) => d.failed.includes(a.id));
      if (
        assets.every((a) => a.mime.startsWith("audio/webm") && typeof a.dialogTurn === "number") &&
        leftOver.every((a) => a.status === "UPLOADING" && !attached.has(a.id)) &&
        failedTakes.every((a) => a.status === "FAILED" && !attached.has(a.id)) &&
        !row.answer?.mediaAssetId
      )
        ok(`${d.part}: ${assets.length} audio take(s) each tagged with its turn; the reload's unfinished take and the failed take stay off the answer; no monologue recording`);
      else bad(`${d.part}: takes ${assets.map((a) => `${a.status}:${a.mime}:${a.dialogTurn}`).join(" ")}, monologue recording ${row.answer?.mediaAssetId ?? "none"}`);
      const branchRuns = await db.select().from(s.aiRuns).where(and(eq(s.aiRuns.purpose, "DIALOG_BRANCH"), inArray(s.aiRuns.inputRef, assets.map((a) => a.storageKey))));
      const transcribed = d.expected.filter((e, k) => e.reason === "MATCH" && d.plans[k - 1]?.kind === "REC").length;
      if (branchRuns.length === transcribed && branchRuns.every((r) => !r.error && r.outputRef)) ok(`${d.part}: ${branchRuns.length} DIALOG_BRANCH ai_runs row(s), one per decision that transcribed, each with its transcript`);
      else bad(`${d.part}: ${branchRuns.length} DIALOG_BRANCH rows (${branchRuns.map((r) => r.error ?? "ok").join(", ")}), expected ${transcribed}`);

      // The grading: opened once when the module closed; queued at once unless the last turn's transcript is missing.
      const gradingsOf = () => db.select().from(s.responseGradings).where(eq(s.responseGradings.itemResponseId, d.responseId));
      const queued = async (id: string) => Number((await db.execute(sql`select count(*)::int as n from pgboss.job where name = 'grading' and data->>'gradingId' = ${id}`))[0]?.n ?? 0);
      const [g] = await gradingsOf();
      const atClose = g ? await queued(g.id) : 0;
      if (d.lastRecording) {
        const before = atClose;
        const out = await runTranscription(d.lastRecording);
        const after = g ? await queued(g.id) : 0;
        if (g && (await gradingsOf()).length === 1 && g.status === "PENDING" && before === 0 && out.status === "DONE" && after === 1)
          ok(`${d.part}: one grading row, PENDING and not queued while the last turn had no transcript; the transcription job's transcript queued it`);
        else bad(`${d.part}: grading ${g?.status}, queued ${before} then ${after}, last transcription ${JSON.stringify(out)}`);
      } else if (g && (await gradingsOf()).length === 1 && g.status === "PENDING" && atClose === 1) ok(`${d.part}: one grading row, queued when the module closed (the last turn was closed empty: nothing else would queue it)`);
      else bad(`${d.part}: grading ${g?.status ?? "missing"}, queued ${atClose}`);
    }

    // The grader: a fake model that answers every criterion with band 3 and quotes one candidate and one partner phrase.
    const prompts = new Map<string, string>();
    const gradings = await db
      .select({ grading: s.responseGradings, response: s.itemResponses })
      .from(s.responseGradings)
      .innerJoin(s.itemResponses, eq(s.itemResponses.id, s.responseGradings.itemResponseId))
      .where(eq(s.itemResponses.sectionRunId, sRun.id));
    for (const { grading, response } of gradings) {
      if (grading.status !== "PENDING") continue;
      const points = (response.itemSnapshot.rubric?.contentPoints ?? []).length;
      const dialogKey = response.itemSnapshot.key.kind === "DIALOG" ? response.itemSnapshot.key : null;
      const candidateQuote = driven.find((d) => d.responseId === response.id)?.answers.find((a) => a.trim()) ?? "";
      const partnerQuote = dialogKey ? dialogKey.turns[0].line.say.split(/[.?!]/)[0] : "";
      const outcome = await runGrading(grading.id, {
        provider: {
          name: "verify-fake",
          available: true,
          model: "verify-fake-model",
          async completeJson(req) {
            prompts.set(response.id, req.messages.map((m) => m.content).join("\n"));
            const ids = ((req.jsonSchema.properties as Record<string, { items: { properties: { id: { enum: string[] } } } }>).criteria.items.properties.id.enum) ?? [];
            const text = JSON.stringify({
              contentPoints: Array.from({ length: points }, (_, i) => ({ point: `p${i}`, done: "PARTLY", evidence: i === 0 ? candidateQuote.split(" ").slice(0, 4).join(" ") : i === 1 ? partnerQuote : "" })),
              criteria: ids.map((id) => ({ id, band: 3, rationale: "Begründung der Prüfung." })),
              advice: "Weiter so üben.",
            });
            return { text, model: "verify-fake-model", inputTokens: null, outputTokens: null, costUsd: null, attempts: 1, transientErrors: [], fellBackTo: null };
          },
        },
      });
      if (outcome.status !== "PROPOSED") bad(`grading of ${response.itemSnapshot.teil?.part}: ${JSON.stringify(outcome)}`);
    }
    for (const d of driven) {
      const [g] = await db.select().from(s.responseGradings).where(eq(s.responseGradings.itemResponseId, d.responseId));
      const [row] = await db.select().from(s.itemResponses).where(eq(s.itemResponses.id, d.responseId));
      const key = row.itemSnapshot.key.kind === "DIALOG" ? row.itemSnapshot.key : null;
      if (!key) continue;
      const prompt = prompts.get(d.responseId) ?? "";
      const played = (row.answer?.turns ?? []).map((t, k) => (t?.partner ? dialogLine(key, k, t.partner.line).say : ""));
      const unplayed = key.turns.flatMap((t, k) => [t.line.say, ...(t.alt ? [t.alt.line.say] : [])].filter((x) => x !== played[k]));
      const missing = played.filter((l) => !prompt.includes(l));
      const shown = unplayed.filter((l) => prompt.includes(l));
      const proposal = g?.teilProposal;
      const teacherOnly = proposal?.criteria.filter((c) => c.band === null).map((c) => c.id) ?? [];
      const partnerQuoteKept = proposal?.contentPoints?.some((p) => p.evidence && key.turns.some((t) => t.line.say.includes(p.evidence))) ?? false;
      const markers = ["Gesprächsverlauf", "Kandidat/in: (keine Antwort)", "Kandidat/in (getippt):"];
      if (g?.status === "AI_PROPOSED" && g.aiModel === "verify-fake-model" && proposal?.scoring === "S_DIALOGUE" && missing.length === 0 && shown.length === 0 && markers.every((m) => prompt.includes(m)) && teacherOnly.join(",") === "intelligibility_fluency" && !partnerQuoteKept)
        ok(`${d.part}: proposed once on the whole exchange (fake model, no provider call): the prompt holds the ${played.length} lines that played and none of the ${unplayed.length} that did not, the typed and the empty turn; intelligibility_fluency left to the teacher; a quote from a partner line dropped`);
      else bad(`${d.part}: grading ${g?.status} by ${g?.aiModel}, scoring ${proposal?.scoring}, lines missing ${missing.length}, unplayed shown ${shown.length}, markers ${markers.filter((m) => !prompt.includes(m)).join(" / ") || "all"}, teacher-only [${teacherOnly.join(",")}], partner quote kept ${partnerQuoteKept}`);
    }

    // The teacher sets what the model left open, confirms every task, and finalizes.
    let rail = await railOf(inv.assessmentId);
    for (const g of rail.view.gradings) {
      const r = rail.view.responses.find((x) => x.id === g.itemResponseId);
      const part = r ? inv.teil.parts.find((p) => p.id === r.itemSnapshot.teil?.part) : undefined;
      if (!r || !part || !isTeilProductiveScoring(part.scoring) || g.status !== "AI_PROPOSED") continue;
      const fields: Record<string, string> = { gradingId: g.id, tab: "SPEAKING" };
      for (const id of proposedBands(part.scoring, g.teilProposal).open) fields[bandField(id)] = "2";
      const out = await confirmTeilGradingAs(teacher, formOf(fields));
      if (out.assessmentId === null || out.error || !out.changed) bad(`confirm ${r.itemSnapshot.teil?.part}: ${JSON.stringify(out)}`);
    }
    rail = await railOf(inv.assessmentId);
    const decided = rail.view.gradings.filter((g) => g.status === "CONFIRMED" && g.decider === "TEACHER").length;
    if (decided === rail.view.gradings.length && rail.blockers.length === 0) ok(`the teacher confirmed all ${decided} Sprechen task(s), setting intelligibility_fluency on the dialogue(s); nothing blocks finalize`);
    else bad(`after the confirms: ${decided} of ${rail.view.gradings.length} decided, blockers ${codes(rail.blockers)}`);
    const done = await finalizeResult(attempt.id, teacher.id, null);
    const final = await resultOf(attempt.id);
    if (done.ok && final.status === "FINAL") ok(`finalized by the teacher: ${final.finalOutcome}`);
    else return bad(`finalize: ${JSON.stringify(done)}, blockers ${codes(rail.blockers)}`);
    await afterFinal(inv, attempt.id, false);

    // The German report's detail and the teacher's Sprechen tab show the exchange as it ran.
    const view = (await loadResultView(org.id, inv.assessmentId))!;
    const sheetT = managerT("de");
    const detail = buildDetail({
      sections: view.sections,
      skillLevels: {},
      runs: view.runs,
      responses: view.responses,
      gradings: view.gradings,
      acceptances: await loadAcceptances(org.id, view.responses.map((r) => r.id)),
      transcripts: Object.fromEntries(view.transcripts.map((x) => [x.mediaAssetId, x.text])),
      nameOf: view.nameOf,
      dialogLabels: dialogReportLabels(sheetT),
    });
    const sheet = unescape(renderToStaticMarkup(createElement(DetailSheet, { sections: detail, studentName: `Verify Dialog ${level}`, levels: false, t: sheetT, locale: "de" })));
    const tab = unescape(
      renderToStaticMarkup(
        createElement(NextIntlClientProvider as never, { locale: "de", timeZone: "Europe/Istanbul", messages: managerMessagesFor("de") }, await TeilResultPage({ user: { id: teacher.id, orgId: org.id, email: teacher.email, name: teacher.name, role: "MANAGER" as const }, locale: "de", view, teil: resolvedTeil(view.assessment.blueprintSnapshot)!, row: (await listStudents(org.id)).find((r) => r.assessmentId === inv.assessmentId), problems: [], feedback: null, sp: { tab: "SPEAKING" }, id: inv.assessmentId })),
      ),
    );
    for (const d of driven) {
      const [row] = await db.select().from(s.itemResponses).where(eq(s.itemResponses.id, d.responseId));
      const key = row.itemSnapshot.key.kind === "DIALOG" ? row.itemSnapshot.key : null;
      if (!key) continue;
      const partner = row.itemSnapshot.content.kind === "SPEAKING" ? (row.itemSnapshot.content.dialog?.partner ?? "") : "";
      const played = (row.answer?.turns ?? []).map((t, k) => (t?.partner ? dialogLine(key, k, t.partner.line).say : ""));
      const said2 = d.answers.filter((a) => a.trim());
      const reportLines = played.map((l) => `Partner/in (${partner}): ${l}`);
      const inReport = [...reportLines, ...said2].filter((x) => !sheet.includes(x));
      const inTab = [...played, ...said2].filter((x) => !tab.includes(x));
      if (inReport.length === 0 && sheet.includes("Gesprächsverlauf") && sheet.includes("Kandidat/in: (keine Antwort)") && sheet.includes("Kandidat/in (getippt):") && !sheet.includes(EM_DASH))
        ok(`${d.part}: the German report prints the exchange under "Gesprächsverlauf", ${played.length} partner lines and every answer (typed and empty marked)`);
      else bad(`${d.part}: German report misses ${inReport.length} line(s): ${inReport.slice(0, 2).join(" | ").slice(0, 160)}`);
      if (inTab.length === 0 && !tab.includes(EM_DASH)) ok(`${d.part}: the teacher's Sprechen tab of the final result shows every played line and every answer`);
      else bad(`${d.part}: Sprechen tab misses ${inTab.length}: ${inTab.slice(0, 2).join(" | ").slice(0, 160)}`);
    }

    // Leaks: no script line, no rule phrase the card does not show, no audio key of an unserved line, no decision.
    const finalState = await (async () => {
      const r = await flow.resolveExamToken(token);
      return r.ctx ? JSON.stringify(candidateSafe(await flow.loadState(r.ctx))) : "";
    })();
    const all = [...bodies, ...routeBodies, finalState].join("\n");
    const turnBodies = routeBodies.map((b) => JSON.stringify({ ...(JSON.parse(b) as Record<string, unknown>), src: undefined })).join("\n");
    // A rule phrase may well occur in another task's text ("Auto"): phrases are looked for in the dialogue's own payload
    // and the route answers; the lines and the audio keys in everything.
    const dialogPayloads = bodies
      .map((b) => (JSON.parse(b) as CandidateState).current?.item)
      .filter((item) => item?.content.kind === "SPEAKING" && !!item.content.dialog)
      .map((item) => JSON.stringify(item));
    const phraseScope = [...dialogPayloads, ...routeBodies].join("\n");
    const leaks: string[] = [];
    for (const d of driven) {
      const [row] = await db.select().from(s.itemResponses).where(eq(s.itemResponses.id, d.responseId));
      const key = row.itemSnapshot.key.kind === "DIALOG" ? row.itemSnapshot.key : null;
      if (!key) continue;
      const card = [row.itemSnapshot.prompt, row.itemSnapshot.teil?.instruction ?? "", row.itemSnapshot.teil?.title ?? "", ...(row.itemSnapshot.rubric?.studentPoints ?? [])].join(" ");
      for (const t of key.turns) for (const l of [t.line.say, ...(t.alt ? [t.alt.line.say] : [])]) if (all.includes(l)) leaks.push(`line "${l.slice(0, 30)}"`);
      const phrases = key.turns.flatMap((t) => (t.alt ? [...t.alt.when.any, ...(t.alt.when.none ?? [])] : [])).map((p) => p.replace(/\*$/, ""));
      const own = d.answers.join(" ");
      for (const p of phrases) if (!dialogRuleMatches({ any: [p] }, card) && !dialogRuleMatches({ any: [p] }, own) && dialogRuleMatches({ any: [p] }, phraseScope)) leaks.push(`phrase "${p}"`);
      key.turns.forEach((t, k) => {
        const chosen = row.answer?.turns?.[k]?.partner?.line;
        const other = chosen === "ALT" ? t.line.audioKey : t.alt?.line.audioKey;
        if (other && all.includes(other)) leaks.push(`audio key of an unserved line (turn ${k + 1})`);
      });
    }
    const names = forbiddenNames.filter((nm) => turnBodies.includes(nm));
    if (leaks.length === 0 && names.length === 0 && !/"(reason|from|line|serves|shownAsText)"/.test(turnBodies))
      ok(`${bodies.length + 1} states and ${routeBodies.length} route answers carry no script line, no rule phrase the card does not show, no audio key of an unserved line, no decision and no internal field`);
    else bad(`leaks: ${leaks.slice(0, 5).join(", ")}; names ${names.join(",")}`);
  };
  /** The run with the fake transcriber in place, and the configured one back afterwards whatever happened. */
  const dialogueRun = async (level: TeilLevel, deferred: readonly string[]) => {
    try {
      await dialogueRunOnce(level, deferred);
    } finally {
      setTranscriber(null);
    }
  };

  for (const level of levels) {
    if (!TEIL_LEVELS.includes(level)) {
      bad(`unknown Teil level ${level}`);
      continue;
    }
    console.log(`\nTeil ${level}`);
    const servable = (part: string, format: string) => stock.some((x) => x.level === level && x.part === part && x.format === format && x.sets > 0);
    const deferred = teilDeferredParts(teilLevelStock(stock, level));
    const stocked = TEIL_MODULE_ORDER.filter((m) =>
      freezeTeil("VERIFICATION", level, [m], { defer: deferred })
        .parts.filter((p) => !p.deferred)
        .every((p) => p.components.every((c) => servable(p.id, c.format))),
    );
    const modules = forced ?? stocked;
    console.log(`       stocked modules: ${stocked.join(", ") || "none"}; sitting: ${modules.join(", ") || "none"}`);
    if (modules.length === 0) {
      console.log("       no module has stock at this level: nothing to run");
      continue;
    }
    if (pathsOnly) {
      const both = modules.some((m) => m === "W" || m === "S") && modules.some((m) => m !== "W" && m !== "S");
      if (freezeTeil("VERIFICATION", level, modules, { defer: deferred }).sittings === 2 && both) {
        await cronPartialRun(level, modules, "PARTIAL", 2.5);
        await cronPartialRun(level, modules, "PARTIAL", -1.5);
        await cronPartialRun(level, modules, "NOT_PASSED", 2.5);
      } else console.log("       one sitting: no second sitting to abandon");
      if (TEIL_MODULE_ORDER.every((m) => modules.includes(m))) {
        await shortListRun(level, modules, "MARK");
        await shortListRun(level, modules, "ACCEPT_ALL");
      } else console.log("       not every module stocked: the 200-point short-answer check needs all five");
      continue;
    }
    const email = `teil-${level.toLowerCase()}-${Date.now()}@example.com`;
    const first = await invite(level, modules, email);
    const teil = first.teil;
    const proctored = isProctored((await checkInvitation(first)).proctoring);
    const states: CandidateState[] = [];
    const record = (st: CandidateState) => states.push(candidateSafe(st) as CandidateState);
    const dialogBodiesFrom = dialogBodies.length;
    const secondCheck = teil.sittings === 2 && proctored;

    let final = await runUntil(first.rawToken, level, record, (st) => secondCheck && st.step === "CHECK" && st.teil?.sitting === 2);
    if (secondCheck) {
      if (final.step === "CHECK" && final.teil?.sitting === 2) ok(`after the first sitting (${final.sections.filter((x) => x.done).map((x) => x.section).join(", ")}) the exam asks for the second device check`);
      else bad(`expected the second-sitting check, got ${final.step} sitting ${final.teil?.sitting}`);
      const [att] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, first.assessmentId));
      const blocked = await flow.resolveExamToken(first.rawToken);
      if (blocked.ok) {
        const position = final.sections.findIndex((x) => !x.done) + 1;
        const refused = await flow.startSection(blocked.ctx, position);
        if (!refused.ok && refused.code === "NOT_READY") ok("a second-sitting module refuses to start before that check (NOT_READY)");
        else bad(`second-sitting start before the check: ${JSON.stringify(refused)}`);
      }
      await db.insert(s.proctorSessions).values({ attemptId: att.id, clientSessionId: `verify-teil-${Date.now()}`, env: {}, lastSeenAt: new Date() });
      const evidence = (capturedAt: Date) => ({ orgId: org.id, attemptId: att.id, kind: "WEBCAM_FRAME" as const, trigger: "REFERENCE" as const, capturedAt, storageKey: "verify/teil/none.jpg", mime: "image/jpeg" });
      await db.insert(s.proctorEvidence).values(evidence(att.deviceCheckedAt ?? new Date(Date.now() - 86_400_000)));
      const old = await postDeviceCheck(first.rawToken);
      if (old.status === 409 && old.body.error === "EVIDENCE_INVALID") ok("the route refuses the second check with only the first sitting's reference photo (EVIDENCE_INVALID)");
      else bad(`second check with an old photo: ${old.status} ${JSON.stringify(old.body).slice(0, 200)}`);
      await db.insert(s.proctorEvidence).values(evidence(new Date()));
      const fresh = await postDeviceCheck(first.rawToken);
      const [checked] = await db.select().from(s.attempts).where(eq(s.attempts.id, att.id));
      if (fresh.status === 200 && fresh.body.step === "SECTION_INTRO" && checked.secondSittingCheckedAt) ok(`a new reference photo passes it; the second sitting opens (${(fresh.body.current as { section?: string } | undefined)?.section})`);
      else bad(`second check with a new photo: ${fresh.status} ${String(fresh.body.step)} checked ${checked.secondSittingCheckedAt}`);
      await postDeviceCheck(first.rawToken);
      const [again] = await db.select().from(s.attempts).where(eq(s.attempts.id, att.id));
      if (again.secondSittingCheckedAt?.getTime() === checked.secondSittingCheckedAt?.getTime()) ok("a repeated check leaves the recorded second check as it was");
      else bad("the second check moved on a repeated call");
      final = await runUntil(first.rawToken, level, record, () => false);
    }
    if (final.step === "DONE") ok(`reached the end over ${states.length} states`);
    else bad(`ended on ${final.step}`);

    const expectedSections = TEIL_MODULE_ORDER.filter((m) => modules.includes(m)).map((m) => TEIL_SECTION[m]);
    const shown = states[0]?.sections.map((x) => x.section) ?? [];
    if (JSON.stringify(shown) === JSON.stringify(expectedSections)) ok(`modules in order: ${shown.join(", ")}`);
    else bad(`module order ${shown.join(", ")} (expected ${expectedSections.join(", ")})`);
    if (states.every((st) => st.teil?.level === level && st.teil.sittings === teil.sittings)) ok(`every state names the Teil exam (${level}, ${teil.sittings} sitting(s))`);
    else bad("a state without its Teil fields");
    const sawSecondCheck = states.some((st) => st.step === "CHECK" && st.teil?.sitting === 2);
    if (sawSecondCheck === secondCheck) ok(secondCheck ? "the second-sitting check came exactly where expected" : "no second-sitting check (one sitting or not proctored)");
    else bad(`second-sitting check seen ${sawSecondCheck}, expected ${secondCheck}`);

    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, first.assessmentId));
    const runs = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, attempt.id));
    const responses = (
      await db
        .select({ runId: s.itemResponses.sectionRunId, sequence: s.itemResponses.sequence, snapshot: s.itemResponses.itemSnapshot })
        .from(s.itemResponses)
        .innerJoin(s.sectionRuns, eq(s.sectionRuns.id, s.itemResponses.sectionRunId))
        .where(eq(s.sectionRuns.attemptId, attempt.id))
    ).sort((a, b) => a.sequence - b.sequence);
    for (const m of TEIL_MODULE_ORDER.filter((x) => modules.includes(x))) {
      const section = TEIL_SECTION[m];
      const run = runs.find((r) => r.section === section);
      if (!run) {
        bad(`${section}: no run`);
        continue;
      }
      if (run.completion === "SKIPPED") {
        bad(`${section}: skipped (${run.stopReason}) although stocked`);
        continue;
      }
      const snaps = responses.filter((r) => r.runId === run.id).map((r) => r.snapshot);
      const template = teilModuleMinutes(teil, m);
      const tasks = snaps.flatMap((x) =>
        x.content.kind === "SPEAKING"
          ? [{ thinkSeconds: x.content.thinkSeconds, answerSeconds: x.content.answerSeconds, ...(x.content.dialog && x.key.kind === "DIALOG" ? { extraSeconds: dialogExtraSeconds(x.key) } : {}) }]
          : [],
      );
      const expected = section === "SPEAKING" ? teilSpeakingMinutes(template, tasks) : template;
      const minutes = (run.deadlineAt!.getTime() - run.startedAt!.getTime()) / 60_000;
      const parts = [...new Set(snaps.map((x) => x.teil?.part ?? "?"))];
      const wanted = teil.parts.filter((p) => p.skill === m && !p.deferred).map((p) => p.id);
      const line = `${section}: ${snaps.length} items over ${parts.join(" ")}; clock ${minutes} min (template ${template}${section === "SPEAKING" ? `, tasks need ${expected}` : ""})`;
      if (minutes === expected && JSON.stringify(parts) === JSON.stringify(wanted) && snaps.every((x) => !!x.teil)) ok(line);
      else bad(`${line}; expected parts ${wanted.join(" ")} and ${expected} min, every item tagged ${snaps.every((x) => !!x.teil)}`);
    }
    const spoken = responses.map((r) => r.snapshot).filter((x) => x.stimulus?.section === "LISTENING");
    const silent = spoken.filter((x) => !x.stimulus?.audioKey);
    if (silent.length === 0) ok(`${spoken.length} items with a recording, every one with its audio`);
    else bad(`${silent.length} items served as a recording without audio`);
    const hoeren = responses.map((r) => r.snapshot).filter((x) => x.teil && teil.parts.find((p) => p.id === x.teil!.part)?.skill === "H");
    // A clip without its own limit gets its part's plays (B2 / C1: one), never the exam default by omission.
    const playsMissing = hoeren.filter((x) => (x.stimulus?.maxPlays ?? null) === null && teil.parts.find((p) => p.id === x.teil!.part)?.plays !== null);
    if (playsMissing.length === 0) ok(`every Hören clip carries a play limit (part:plays ${[...new Set(hoeren.map((x) => `${x.teil!.part}:${x.stimulus?.maxPlays}`))].join(" ") || "none served"})`);
    else bad(`${playsMissing.length} Hören clips without a play limit`);

    // What the candidate screens read (plan P3) is what the engine and safe.ts sent: the part of every item, the form
    // layout, the speaking steps, the pictures of a text, the parts of every module and the part of every strip cell.
    const sectionOfRun = new Map(runs.map((r) => [r.id, r.section]));
    const snapAt = new Map(responses.map((r) => [`${sectionOfRun.get(r.runId)}#${r.sequence}`, r.snapshot]));
    const shownItems = states.flatMap((st) => [st.current?.item, ...(st.current?.group ?? [])].filter((x): x is NonNullable<typeof x> => !!x));
    const payloadFaults: string[] = [];
    const seenKinds = new Set<string>();
    for (const item of shownItems) {
      const snap = snapAt.get(`${item.section}#${item.sequence}`);
      if (!snap?.teil) continue;
      if (item.part?.id !== snap.teil.part || !item.part.label || item.part.title !== "") payloadFaults.push(`part of ${item.section} ${item.sequence}`);
      if (snap.skillTag === FORM_SKILL_TAG) {
        seenKinds.add("form");
        if (!(item.content.kind === "GAP" && item.content.layout === "FORM")) payloadFaults.push(`form layout ${item.sequence}`);
      }
      const steps = snap.content.kind === "SPEAKING" ? (snap.content.steps ?? []) : [];
      if (steps.length) {
        seenKinds.add("steps");
        if (!(item.content.kind === "SPEAKING" && item.content.steps?.length === steps.length)) payloadFaults.push(`speaking steps ${item.sequence}`);
      }
      const pictures = snap.stimulus?.images ?? [];
      if (pictures.length) {
        seenKinds.add("pictures");
        if (item.stimulus?.images?.map((x) => x.slot).join(",") !== pictures.map((_, i) => `s${i}`).join(",")) payloadFaults.push(`stimulus pictures ${item.sequence}`);
      }
    }
    const summaryOk = states[0]?.sections.every((sec) => {
      const want = teil.parts.filter((p) => TEIL_SECTION[p.skill] === sec.section);
      return JSON.stringify(sec.parts?.map((p) => p.id)) === JSON.stringify(want.filter((p) => !p.deferred).map((p) => p.id)) && (sec.omittedParts?.length ?? 0) === want.filter((p) => p.deferred).length;
    });
    const navCells = states.flatMap((st) => st.current?.nav?.entries ?? []);
    const navOk = navCells.length > 0 && navCells.every((e) => !!e.part);
    if (payloadFaults.length === 0 && summaryOk && navOk)
      ok(`the candidate payload names its parts: ${shownItems.length} items with their part${seenKinds.size ? ` (${[...seenKinds].join(", ")} checked)` : ""}, every module's parts and omitted parts, ${navCells.length} strip cells with a part`);
    else bad(`candidate payload: ${payloadFaults.slice(0, 5).join("; ")}; module parts ${summaryOk}; strip cells with a part ${navOk}`);

    const bodies = states.map((st) => JSON.stringify(st)).join("\n");
    const hits = forbiddenNames.filter((n) => bodies.includes(n));
    if (hits.length === 0) ok(`no key, internal field, storage key or set key in ${states.length} states`);
    else bad(`internal names found: ${hits.join(", ")}`);
    const transcripts = spoken.map((x) => x.stimulus!.body.split("\n")[0].trim().slice(-40)).filter((t) => t.length >= 20);
    const leaked = transcripts.filter((t) => bodies.includes(t));
    if (leaked.length === 0) ok(`no transcript text of ${transcripts.length} recordings`);
    else bad(`${leaked.length} transcript(s) reached the student`);

    // Dialogue parts (step 6, P1.6): turn by turn through the dialogue server, as the routes drive it.
    const dialogParts = teil.parts.filter((p) => !p.deferred && modules.includes(p.skill) && isDialogPart(p)).map((p) => p.id);
    if (dialogParts.length > 0) {
      const rows = await db
        .select({ id: s.itemResponses.id, snapshot: s.itemResponses.itemSnapshot, answer: s.itemResponses.answer })
        .from(s.itemResponses)
        .innerJoin(s.sectionRuns, eq(s.sectionRuns.id, s.itemResponses.sectionRunId))
        .where(eq(s.sectionRuns.attemptId, attempt.id))
        // Served order: without it the rows come back in heap order, which an update to a response reshuffles.
        .orderBy(asc(s.sectionRuns.orderIndex), asc(s.itemResponses.sequence));
      const dialogues = rows.filter((r) => r.snapshot.content.kind === "SPEAKING" && !!r.snapshot.content.dialog && r.snapshot.key.kind === "DIALOG");
      const servedParts = [...new Set(dialogues.map((r) => r.snapshot.teil?.part ?? "?"))];
      if (JSON.stringify(servedParts) === JSON.stringify(dialogParts)) ok(`the speaking module serves its dialogue part(s) ${dialogParts.join(" ")}`);
      else bad(`dialogue parts served ${servedParts.join(" ") || "none"}, expected ${dialogParts.join(" ")}`);
      for (const d of dialogues) {
        const shape = dialogShape(level, d.snapshot.teil?.part ?? "");
        const turns = d.answer?.turns ?? [];
        const decided = turns.filter((t) => !!t?.partner);
        const once = turns.every((t) => t?.partner?.serves === 1);
        const closed = turns.every((t) => dialogTurnClosed(t));
        const reasons = [...new Set(decided.map((t) => t.partner!.reason))].join(",");
        const line = `${d.snapshot.teil?.part}: ${turns.length} turn(s) (shape ${shape?.turns}), ${decided.length} decided (${reasons}), each served once ${once}, all closed ${closed}`;
        if (shape && turns.length === shape.turns && decided.length === shape.turns && once && closed) ok(`dialogue ${line}`);
        else bad(`dialogue ${line}`);
        const [{ n: gradings }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.responseGradings).where(eq(s.responseGradings.itemResponseId, d.id));
        if (gradings === 1) ok(`${d.snapshot.teil?.part}: one grading row for the whole exchange`);
        else bad(`${d.snapshot.teil?.part}: ${gradings} grading rows`);
      }
      // `src` is the storage's signed URL of the line, which names the object as a listening clip's URL does; the rest
      // of every body is checked.
      const turnBodies = dialogBodies
        .slice(dialogBodiesFrom)
        .map((b) => JSON.stringify({ ...(JSON.parse(b) as Record<string, unknown>), src: undefined }))
        .join("\n");
      const lines = dialogues.flatMap((d) => (d.snapshot.key.kind === "DIALOG" ? d.snapshot.key.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say] : [])]) : []));
      const leakedLines = lines.filter((l) => turnBodies.includes(l) || bodies.includes(l));
      const leakedNames = forbiddenNames.filter((n) => turnBodies.includes(n));
      const turnCount = dialogBodies.length - dialogBodiesFrom;
      if (turnCount > 0 && leakedLines.length === 0 && leakedNames.length === 0 && !/"(reason|partner|from)"/.test(turnBodies))
        ok(`${turnCount} dialogue turn bodies and ${states.length} states carry none of the ${lines.length} partner lines, no decision and no internal field`);
      else bad(`dialogue bodies: ${turnCount} bodies, ${leakedLines.length} line(s) leaked, names ${leakedNames.join(",")}`);
    }

    const [result] = await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attempt.id));
    if (result?.computed?.teil) ok(`result row ${result.status} with computed.teil (total ${result.computed.teil.total}, outcome ${result.computed.teil.outcome})`);
    else bad(`result row ${result ? result.status : "missing"} without computed.teil (the Teil result is computed by P2)`);
    const resolved = await flow.resolveExamToken(first.rawToken);
    const again = await flow.workingAttempt(first.assessmentId);
    if (!resolved.ok && resolved.problem === "COMPLETED" && again.attempt.id === attempt.id && again.finished) ok("the finished link is dead and there is exactly one attempt");
    else bad("finished link or attempt count wrong");

    const servedKeys = new Set(responses.map((r) => r.snapshot.teil?.setKey).filter(Boolean));
    const seen = await teilSetsSeenBy(org.id, email.toUpperCase(), "00000000-0000-0000-0000-000000000000");
    if ([...servedKeys].every((k) => seen.has(k!)) && seen.size === servedKeys.size) ok(`teilSetsSeenBy finds the ${servedKeys.size} sets served (e-mail in another case)`);
    else bad(`teilSetsSeenBy found ${seen.size} of ${servedKeys.size} served sets`);

    // The same student again: the first module draws around what was met, and walking away ends the attempt.
    const second = await invite(level, modules, email);
    const firstModule = TEIL_SECTION[TEIL_MODULE_ORDER.filter((m) => modules.includes(m))[0]];
    await runUntil(second.rawToken, level, () => undefined, (st) => st.step === "ITEM" && st.current?.section === firstModule);
    const [att2] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, second.assessmentId));
    const run2 = (await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, att2.id))).find((r) => r.section === firstModule);
    const served2 = run2 ? await db.select({ snapshot: s.itemResponses.itemSnapshot }).from(s.itemResponses).where(eq(s.itemResponses.sectionRunId, run2.id)) : [];
    const byPart = new Map<string, Set<string>>();
    for (const r of served2) if (r.snapshot.teil) byPart.set(`${r.snapshot.teil.part}|${r.snapshot.teil.format}`, (byPart.get(`${r.snapshot.teil.part}|${r.snapshot.teil.format}`) ?? new Set()).add(r.snapshot.teil.setKey));
    let avoidable = 0;
    let repeated = 0;
    for (const [partFormat, keys] of byPart) {
      const [part, format] = partFormat.split("|");
      const sets = stock.find((x) => x.level === level && x.part === part && x.format === format)?.sets ?? 0;
      const metBefore = responses.filter((r) => r.snapshot.teil?.part === part && r.snapshot.teil.format === format).map((r) => r.snapshot.teil!.setKey);
      if (sets > new Set(metBefore).size) {
        avoidable += 1;
        if ([...keys].some((k) => metBefore.includes(k))) repeated += 1;
      }
    }
    if (repeated === 0) ok(`the second exam draws ${avoidable} component(s) with spare sets around the sets met in the first`);
    else bad(`${repeated} of ${avoidable} components served a set met before although others were unseen`);

    await teacherRun(level, modules);
    await pictureRun(level, modules);
    await partnerRun(level, modules);
    if (modules.includes("S")) await dialogueRun(level, deferred);

    if (modules.length < 2) {
      console.log("       one module only: the abandoned-attempt check needs two");
      continue;
    }
    if (run2) await flow.closeSectionRun(run2.id, "SUBMIT");
    const longAgo = new Date(Date.now() - 2 * 60 * 60_000);
    await db.update(s.sectionRuns).set({ startedAt: new Date(longAgo.getTime() - 60 * 60_000), submittedAt: longAgo }).where(eq(s.sectionRuns.attemptId, att2.id));
    await db.update(s.attempts).set({ startedAt: new Date(longAgo.getTime() - 60 * 60_000) }).where(eq(s.attempts.id, att2.id));
    await db.update(s.assessmentLinks).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(s.assessmentLinks.assessmentId, second.assessmentId));
    const swept = await closeAbandonedTeilAttempts(new Date());
    const [closed] = await db.select().from(s.attempts).where(eq(s.attempts.id, att2.id));
    const [link2] = await db.select().from(s.assessmentLinks).where(eq(s.assessmentLinks.assessmentId, second.assessmentId));
    if (closed.completedAt && link2.status === "COMPLETED" && swept.closed >= 1) ok(`an attempt left after its first module past the link's last day is closed by the sweep (${swept.closed} of ${swept.scanned} closed)`);
    else bad(`abandoned attempt: completed ${closed.completedAt}, link ${link2.status}, sweep ${JSON.stringify(swept)}`);

    if (teil.sittings !== 2) continue;
    // A student who comes back for the second sitting after the link's last day: the attempt ends at the boundary.
    const late = await invite(level, modules, `late-${email}`);
    // Stopped in front of the second sitting: its check (proctored) or its first module's introduction.
    const boundary = await runUntil(late.rawToken, level, () => undefined, (st) => (st.step === "CHECK" || st.step === "SECTION_INTRO") && st.teil?.sitting === 2);
    const lateFirst = TEIL_MODULE_ORDER.filter((m) => modules.includes(m) && (m === "W" || m === "S")).map((m) => TEIL_SECTION[m])[0];
    let lateState: CandidateState | null = null;
    if (boundary.teil?.sitting === 2 && boundary.step !== "DONE") {
      await db.update(s.assessmentLinks).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(s.assessmentLinks.assessmentId, late.assessmentId));
      const lateCtx = await flow.resolveExamToken(late.rawToken);
      if (lateCtx.ctx) lateState = await flow.loadState(lateCtx.ctx);
    }
    const [lateAttempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, late.assessmentId));
    const lateRuns = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, lateAttempt.id));
    if (lateState?.step === "DONE" && lateAttempt.completedAt && !lateRuns.some((r) => r.section === lateFirst))
      ok(`a return after the link's last day ends the attempt at the sitting boundary (${lateFirst} not sat)`);
    else bad(`late return: step ${lateState?.step}, completed ${lateAttempt.completedAt}, runs ${lateRuns.map((r) => r.section).join(",")}`);

    if (proctored && modules.some((m) => m === "W" || m === "S") && modules.some((m) => m !== "W" && m !== "S")) await partialRun(level, modules);
  }
}

/**
 * The placement on Teil sets end to end (plan 2026-12-04-teil-placement, P1.7), whatever `TEIL_PLACEMENT` says (the
 * scenario sets the switch itself and puts it back):
 *  - today's placement first, with the switch unset: the invite action's route is SWITCH_OFF and its placement card the
 *    ready placement template; today's scripted student runs on today's engine (no Teil tag, the config's clocks, a CEFR
 *    result without a cap), and gives the section order and the result shape;
 *  - with the switch on, the invite action's route (TEIL on the stock count, TEACHER_CHOICE by choice) and its
 *    invitation: `createInvitation` with the frozen `teilPlacement` on the published Teil placement, checked to be
 *    exactly `teilPlacementSnapshot` of it;
 *  - the stock as a candidate would meet it: per speaking part, how many sets fit the part's minutes (the draw prefers
 *    them); every item of every servable placement set, as a placement candidate is sent it, carries no CEFR level, no
 *    official part name or id, no set key or title;
 *  - a B1 and an A1 student who know each unit (gap, row, statement, question) with the Rasch probability at the item's
 *    difficulty and guess the rest at the format's floor (T6), through every section: today's order, grammar A1 SB2 then
 *    B1 SB2, reading and listening at the two levels bracketing the pooled estimate, writing and speaking at the placed
 *    level, every clock as T5 and as the intro and the running clock said (the intro counts parts, not questions),
 *    nothing the student was sent carrying a key, a CEFR level, an official part name or id, a set key or title;
 *  - the result after a stand-in for the AI proposes each writing and speaking task at the student's level: today's
 *    CEFR shape, no Teil points, nothing C2; a C2 proposal reads C1 (dry run).
 * Prints levels, part ids, minutes and counts only, never set content or keys.
 */
async function verifyTeilPlacement() {
  const { asc, eq, inArray } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { createInvitation } = await import("../src/server/invite");
  const { readyTemplateByKey } = await import("../src/lib/exam/templates");
  const { makePresentation, toCandidateItem } = await import("../src/lib/exam/safe");
  const { TEIL_TEMPLATE } = await import("../src/lib/exam/teil/template");
  const { teilPartLabel } = await import("../src/lib/exam/teil/labels");
  const { loadServableSets } = await import("../src/server/teil-sets");
  const { TEIL_LEVELS } = await import("../src/lib/exam/teil/types");
  const { simulateStudent } = await import("../src/server/simulate");
  const flow = await import("../src/lib/exam-flow");
  const { candidateSafe } = await import("../src/lib/candidate-safe");
  const { BAND_CENTER, levelFromTheta } = await import("../src/lib/exam/cefr");
  const { mulberry32, pWithGuess } = await import("../src/lib/exam/adaptive");
  const { answerFor } = await import("../src/lib/exam/key-answer");
  const { poolPosteriors } = await import("../src/lib/exam/result");
  const { enabledSections } = await import("../src/lib/exam/blueprint");
  const { CEFR_LEVELS, isObjectiveSection } = await import("../src/lib/exam/types");
  const P = await import("../src/lib/exam/teil/placement");
  const { teilPlacementObservation } = await import("../src/lib/exam/teil/placement-estimate");
  const { resolvedTeil, teilSpeakingMinutes } = await import("../src/lib/exam/teil/config");
  const { teilUnits } = await import("../src/lib/exam/teil/format");
  const { teilPlacementTemplate } = await import("../src/lib/exam/teil/templates");
  const { ensureTemplateBlueprint, canonicalJson } = await import("../src/server/template-blueprint");
  const { teilStockCounts } = await import("../src/server/teil-sets");
  const { recomputeResult } = await import("../src/lib/exam-results");

  const [org] = await db.select().from(s.organizations).limit(1);
  if (!org) throw new Error("no organisation in this database");
  const [teacher] = await db.select().from(s.users).where(eq(s.users.orgId, org.id)).limit(1);
  if (!teacher) throw new Error("no user in this organisation");
  const WRITING_TEXT = "Ich wohne in Izmir und lerne seit zwei Jahren Deutsch, weil ich in Deutschland studieren möchte.";
  const SPOKEN_TEXT = "ich heiße test und ich wohne in izmir ich arbeite als lehrerin";
  const minutesOf = (run: { startedAt: Date | null; deadlineAt: Date | null }) =>
    run.startedAt && run.deadlineAt ? Math.round((run.deadlineAt.getTime() - run.startedAt.getTime()) / 60_000) : null;
  const theta = (mean: number | null | undefined, sd?: number | null) => (mean === null || mean === undefined ? "none" : `${mean.toFixed(2)}${sd ? ` sd ${sd.toFixed(2)}` : ""}`);
  const resultOf = async (attemptId: string) => (await db.select().from(s.examResults).where(eq(s.examResults.attemptId, attemptId)))[0];

  // ---------------------------------------------------------------- today's placement, the switch off
  // The invite action's placement card with TEIL_PLACEMENT unset: the route is SWITCH_OFF, so the list gets the ready
  // placement template (published on first use) and `createInvitation` without `teilPlacement`.
  console.log("\nToday's placement with TEIL_PLACEMENT unset (the invite action's route and template, today's scripted student)");
  const stockCounts = await teilStockCounts(org.id);
  const switchWas = process.env.TEIL_PLACEMENT;
  delete process.env.TEIL_PLACEMENT;
  const offRoute = P.teilPlacementRoute({ counts: stockCounts, preferOld: false });
  if (offRoute.engine === "OLD" && offRoute.reason === "SWITCH_OFF" && offRoute.emptyParts.length === 0) ok("switch off: the route is today's placement (SWITCH_OFF), whatever the stock, and names no empty part");
  else bad(`switch off: route ${JSON.stringify(offRoute)}`);
  const todayTemplate = readyTemplateByKey("placement");
  if (!todayTemplate) throw new Error("no ready placement template");
  const todayEnsured = await ensureTemplateBlueprint(org.id, teacher.id, todayTemplate, "tr");
  if (!todayEnsured.ok) throw new Error(`today's placement template: ${todayEnsured.code}`);
  const old = todayEnsured.blueprint;
  if (old.config.teilPlacement || old.config.teil || old.templateKey !== "placement") bad(`switch off: the placement card published ${old.templateKey} with Teil fields`);
  const todayOrder = enabledSections(old.config).map((x) => x.section);
  const oldInvite = await createInvitation({ orgId: org.id, blueprintId: old.id, fullName: "Verify today's placement", email: `placement-today-${Date.now()}@example.com`, claimedLevel: null, locale: "tr", invitedBy: teacher.id });
  if (!oldInvite.ok) throw new Error(oldInvite.code);
  const oldStates: CandidateState[] = [];
  const oldEnd = await simulateStudent(oldInvite.rawToken, { theta: BAND_CENTER.B1, rng: mulberry32(2026), writing: () => WRITING_TEXT, speaking: () => SPOKEN_TEXT, onState: (st) => oldStates.push(st) });
  const [oldExam] = await db.select().from(s.examAssessments).where(eq(s.examAssessments.assessmentId, oldInvite.assessmentId));
  const [oldAttempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, oldInvite.assessmentId));
  const oldRuns = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, oldAttempt.id)).orderBy(asc(s.sectionRuns.orderIndex));
  const oldResponses = await db.select().from(s.itemResponses).where(inArray(s.itemResponses.sectionRunId, oldRuns.map((r) => r.id)));
  const durationOf = (section: Section) => old.config.sections.find((x) => x.section === section)!.durationMinutes;
  const oldClocks = oldRuns.filter((r) => r.completion !== "SKIPPED").map((r) => `${r.section} ${minutesOf(r)}/${durationOf(r.section)}`);
  const configMinutes = enabledSections(old.config).reduce((n, x) => n + x.durationMinutes, 0);
  const statesAsConfig = oldStates.every((st) => st.estimatedMinutes === configMinutes && st.sections.every((x) => x.minutes === durationOf(x.section)));
  if (
    oldEnd.step === "DONE" &&
    canonicalJson(oldExam.blueprintSnapshot) === canonicalJson(old.config) &&
    !oldExam.blueprintSnapshot.teilPlacement &&
    oldResponses.every((r) => !r.itemSnapshot.teil) &&
    oldRuns.filter((r) => r.completion !== "SKIPPED").every((r) => minutesOf(r) === durationOf(r.section)) &&
    statesAsConfig
  )
    ok(`"${old.name}" ran on today's engine: snapshot = the published config, no Teil tag on ${oldResponses.length} items, clocks as configured (${oldClocks.join(", ")}), ${configMinutes} min announced`);
  else bad(`today's placement: step ${oldEnd.step}, clocks ${oldClocks.join(", ")}, states as config ${statesAsConfig}, Teil tags ${oldResponses.filter((r) => r.itemSnapshot.teil).length}`);
  const oldObjective = oldRuns.filter((r) => r.thetaMean !== null && r.thetaSd !== null);
  const oldPooled = poolPosteriors(oldObjective.map((r) => ({ mean: r.thetaMean!, sd: r.thetaSd! })));
  for (const r of oldObjective) console.log(`       ${r.section}: ${levelFromTheta(r.thetaMean!).level} (theta ${theta(r.thetaMean, r.thetaSd)})`);
  const oldResult = await resultOf(oldAttempt.id);
  const oldComputed = oldResult?.computed;
  const oldLevel = oldPooled ? levelFromTheta(oldPooled.mean).level : null;
  if (oldComputed?.placement && !oldComputed.placement.cappedAtC1 && !oldComputed.teil && oldLevel && Math.abs(CEFR_LEVELS.indexOf(oldLevel) - CEFR_LEVELS.indexOf("B1")) <= 1)
    ok(`result: ${oldResult.status}, pooled ${oldLevel} (theta ${theta(oldPooled?.mean, oldPooled?.sd)}) for a B1 student, sublevel ${oldComputed.placement.sublevel}, no cap, no Teil points`);
  else bad(`today's result: ${JSON.stringify(oldComputed?.placement)}, pooled ${oldLevel}, teil ${!!oldComputed?.teil}`);

  // ---------------------------------------------------------------- the Teil placement invitation, the switch on
  // As the invite action does it (students/new/actions.ts): TEIL_PLACEMENT=on, the route on the server's own stock
  // count, the published Teil placement template, `createInvitation({ teilPlacement: freezeTeilPlacement() })`.
  console.log("\nTeil placement with TEIL_PLACEMENT=on: stock, route and invitation (as the invite action makes it)");
  process.env.TEIL_PLACEMENT = "on";
  const tp = P.freezeTeilPlacement();
  const stock = P.teilPlacementStock(stockCounts, tp);
  if (stock.stocked) ok(`all ${tp.parts.length} placement parts have a servable set`);
  else bad(`placement parts without a servable set: ${stock.emptyParts.map((p) => `${p.level} ${p.part}`).join(", ")} (the action would invite today's placement)`);
  const route = P.teilPlacementRoute({ counts: stockCounts, preferOld: false });
  const byChoice = P.teilPlacementRoute({ counts: stockCounts, preferOld: true });
  if (route.engine === "TEIL" && byChoice.engine === "OLD" && byChoice.reason === "TEACHER_CHOICE") ok("switch on: the route is the Teil placement; the previous placement test by the teacher's choice is today's");
  else bad(`switch on: route ${JSON.stringify(route)}, by choice ${JSON.stringify(byChoice)}`);
  if (route.engine !== "TEIL") throw new Error("the Teil placement is not routed here, so the invite action would invite today's placement");
  const ensured = await ensureTemplateBlueprint(org.id, teacher.id, teilPlacementTemplate(), "tr");
  if (!ensured.ok) throw new Error(`Teil placement template: ${ensured.code}`);
  const expectedSnapshot = P.teilPlacementSnapshot(ensured.blueprint.config, tp);

  const invite = async (who: string) => {
    const input: InviteInput = {
      orgId: org.id,
      blueprintId: ensured.blueprint.id,
      fullName: `Verify Teil placement ${who}`,
      email: `teil-placement-${who.toLowerCase()}-${Date.now()}@example.com`,
      claimedLevel: null,
      locale: "tr",
      invitedBy: teacher.id,
      teilPlacement: P.freezeTeilPlacement(),
    };
    const made = await createInvitation(input);
    if (!made.ok) throw new Error(made.code);
    const [exam] = await db.select().from(s.examAssessments).where(eq(s.examAssessments.assessmentId, made.assessmentId));
    const snap = exam.blueprintSnapshot;
    const sections = enabledSections(snap).map((x) => `${x.section} ${x.durationMinutes}`).join(", ");
    const line = `${who}: ${exam.mode}, claim ${exam.claimedLevel ?? "-"}, ${P.resolvedTeilPlacement(snap)?.parts.length ?? 0} frozen parts, sections ${sections}`;
    const same = canonicalJson(snap) === canonicalJson(expectedSnapshot);
    if (same && exam.mode === "PLACEMENT" && exam.claimedLevel === null && resolvedTeil(snap) === null && sections === "GRAMMAR 23, READING 30, LISTENING 22, WRITING 25, SPEAKING 10") ok(`invited ${line}`);
    else bad(`invitation ${line}; same snapshot ${same}, teil ${!!resolvedTeil(snap)}`);
    return made;
  };

  /** Each unit known with the Rasch probability at the item's difficulty, the rest guessed at the format's floor (T6). */
  const unitAnswer = (snap: ItemSnapshot, ability: number, rng: () => number): ItemAnswer => {
    const p = pWithGuess(ability, snap.difficulty, teilPlacementObservation(snap, 0).guess ?? 0);
    const right = answerFor(snap, true);
    const wrong = answerFor(snap, false);
    const mix = <T>(r: Record<string, T>, w: Record<string, T> | undefined) => Object.fromEntries(Object.keys(r).map((k) => [k, rng() < p || !w ? r[k] : w[k]]));
    if (right.gaps) return { gaps: mix(right.gaps, wrong.gaps) };
    if (right.tfng) return { tfng: mix(right.tfng, wrong.tfng) };
    if (right.matches) return { matches: mix(right.matches, wrong.matches) };
    return rng() < p ? right : wrong;
  };

  /** The student's whole sitting through the functions the routes call; every state it was shown, the consent first. */
  const sit = async (rawToken: string, ability: number, seed: number): Promise<CandidateState[]> => {
    const resolved = await flow.resolveExamToken(rawToken);
    if (!resolved.ok) throw new Error(`token: ${resolved.problem}`);
    const ctx = resolved.ctx;
    const states = [await flow.loadState(ctx)];
    await flow.recordConsent(ctx, (await flow.getConsentText(ctx)).id, "127.0.0.1", "kademe-verify");
    const { attempt } = await flow.workingAttempt(ctx.assessment.id);
    await flow.recordDeviceCheck(attempt.id);
    const rng = mulberry32(seed);
    for (let guard = 0; guard < 400; guard++) {
      const state = await flow.loadState(ctx);
      states.push(state);
      if (state.step === "DONE") return states;
      if (state.step === "SECTION_INTRO") {
        const started = await flow.startSection(ctx, state.current!.position);
        if (!started.ok) throw new Error(`section start refused: ${started.code}`);
        continue;
      }
      if (state.step === "ITEM" && state.current?.nav?.review) {
        const current = await flow.currentSection(ctx);
        if (!current?.run) throw new Error("review step without an open section");
        await flow.closeSectionRun(current.run.id, "SUBMIT");
        continue;
      }
      if (state.step !== "ITEM" || !state.current?.item) throw new Error(`unexpected step ${state.step}`);
      const check = await flow.checkWrite(ctx, state.current.position, state.current.item.sequence);
      if (!check.ok) throw new Error(`write refused: ${check.code}`);
      const snap = check.response.itemSnapshot;
      const answer: ItemAnswer =
        snap.content.kind === "WRITING" ? { text: WRITING_TEXT } : snap.content.kind === "SPEAKING" ? { text: SPOKEN_TEXT, usedTextAlternative: true } : unitAnswer(snap, ability, rng);
      const al = (id: string) => check.response.presentation.alias?.[id] ?? id;
      if (answer.choiceIds) answer.choiceIds = answer.choiceIds.map(al);
      if (answer.matches) answer.matches = Object.fromEntries(Object.entries(answer.matches).map(([k, v]) => [k, al(v)]));
      await flow.commitAnswer(ctx, check.run, check.response, answer);
    }
    throw new Error("the placement did not finish");
  };

  // The template minutes of the plan's T5, written out here so the engine is checked against the plan, not itself.
  const T5_PAIR: Record<"READING" | "LISTENING", Record<string, number>> = {
    READING: { "A1+A2": 18, "A2+B1": 22, "B1+B2": 27, "B2+C1": 30 },
    LISTENING: { "A1+A2": 16, "A2+B1": 21, "B1+B2": 22, "B2+C1": 20 },
  };
  const T5_WRITING: Record<TeilLevel, number> = { A1: 20, A2: 10, B1: 10, B2: 25, C1: 20 };
  const T5_PRODUCTIVE: Record<TeilLevel, number> = { A1: 27, A2: 19, B1: 20, B2: 33, C1: 28 };
  const forbiddenNames = ["answerKey", "answer_key", '"key"', '"pairs"', '"correct"', '"accepted"', "rubric", "contentPoints", "difficulty", "skillTag", "explanation", "itemSnapshot", "audioKey", "thetaAfter", "thetaMean", "isCorrect", "storageKey", "bank/images/", "bank/audio/", "setKey", "setId", "candidateLabel", "taskLevels", '"level"'];
  const LEVEL = /\b(?:A0|A1|A2|B1|B2|C1|C2)(?:\.[12])?\b/;
  const PART_ID = /\b(?:SB|[LHWS])[1-5]\b/;
  // The official part names of the template ("Lesen 2", "Sprachbausteine 1", also written "Lesen Teil 2").
  const moduleNames = [...new Set(TEIL_TEMPLATE.map((p) => teilPartLabel(p.id).replace(/\s*\d+$/, "")))];
  const PART_NAME = new RegExp(`(?:${moduleNames.join("|")})\\s*(?:Teil\\s*)?\\d`);
  // The words of a set itself (a question, its options, a reading text) may name a level as content ("Deutschkurs A2",
  // "DIN A2"); those are counted, not failed. Every other string (part header, labels, titles, instruction, strip,
  // section tiles) must name no level and no official part.
  const CONTENT_PATH = /\.(?:prompt|content|stimulus\.text)(?:\.|\[|$)/;
  /**
   * Every string the student was sent (their own answers left out) that names a CEFR level or an official part (by
   * name or id) outside a set's own words, or is a set key anywhere: "path ~ token". `mentions` collects the level
   * names inside a set's own words.
   */
  const leaksOf = (bodies: unknown[], setKeys: Set<string>, mentions?: Set<string>): string[] => {
    const out = new Set<string>();
    const walk = (value: unknown, path: string) => {
      if (typeof value === "string") {
        const where = path.replace(/\[\d+\]/g, "[]");
        if (setKeys.has(value)) out.add(`${where} ~ a set key`);
        const token = LEVEL.exec(value)?.[0] ?? PART_NAME.exec(value)?.[0] ?? PART_ID.exec(value)?.[0] ?? null;
        if (token && CONTENT_PATH.test(path)) mentions?.add(`${where} ~ ${token}`);
        else if (token) out.add(`${where} ~ ${token}`);
      } else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
      else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) if (k !== "answer") walk(v, `${path}.${k}`);
    };
    bodies.forEach((b) => walk(b, "state"));
    return [...out];
  };

  // ---------------------------------------------------------------- the stock as a placement candidate meets it
  console.log("\nTeil placement stock: speaking sets that fit their part, every servable item as a placement candidate is sent it");
  const { sets: stockSets, rows: stockRows } = await loadServableSets(org.id, tp.parts);
  const speakingParts = tp.parts.filter((p) => p.skill === "S");
  const isSpeakingSet = (x: { level: string; part: string }) => speakingParts.some((p) => p.level === x.level && p.id === x.part);
  const speakingSetIds = new Set(stockSets.filter(isSpeakingSet).map((x) => x.id));
  const speakingItemIds = stockRows.filter((r) => speakingSetIds.has(r.setId)).map((r) => r.id);
  const speakingContent = speakingItemIds.length ? await db.select({ setId: s.items.teilSetId, content: s.items.content }).from(s.items).where(inArray(s.items.id, speakingItemIds)) : [];
  const timersOfSet = (setId: string) =>
    speakingContent.filter((c) => c.setId === setId).flatMap((c) => (c.content.kind === "SPEAKING" ? [{ thinkSeconds: c.content.thinkSeconds, answerSeconds: c.content.answerSeconds }] : []));
  const fitLines: string[] = [];
  const noFit: string[] = [];
  for (const level of TEIL_LEVELS) {
    const parts = speakingParts.filter((p) => p.level === level).map((p) => {
      const own = stockSets.filter((x) => x.level === p.level && x.part === p.id);
      const fit = own.filter((x) => P.setFitsPart(p, timersOfSet(x.id))).length;
      if (fit === 0) noFit.push(`${p.level} ${teilPartLabel(p.id)}`);
      return `${teilPartLabel(p.id)} (${p.minutes} min) ${fit} of ${own.length}`;
    });
    fitLines.push(`${level} ${parts.join(", ")}`);
  }
  if (noFit.length === 0) ok(`every speaking part has a set whose own timers fit its minutes, so the draw keeps the template's clock at every level: ${fitLines.join("; ")}`);
  else bad(`speaking parts with no set that fits their minutes (the clock follows the drawn task there, past the announced ${P.teilPlacementMinutes(tp).max} min): ${noFit.join(", ")}; ${fitLines.join("; ")}`);

  // Every item of every servable placement set, labelled and made safe exactly as `serve` and `toCandidateItem` do.
  const stockLeaks = new Set<string>();
  const stockMentions = new Set<string>();
  let scanned = 0;
  for (const set of stockSets) {
    const snaps: ItemSnapshot[] = [];
    for (const r of stockRows.filter((x) => x.setId === set.id)) snaps.push(await flow.buildSnapshot(r.id, db, { parts: tp.parts }));
    P.withPlacementLabels(snaps).forEach((snap, i) => {
      const item = toCandidateItem(snap, makePresentation(snap, mulberry32(i + 1)), null, i + 1, { maxPlays: 2 });
      scanned++;
      const mentions = new Set<string>();
      for (const leak of leaksOf([item], new Set([set.key]), mentions)) stockLeaks.add(`${set.level} ${set.part} ${leak.replace(/^state/, "item")}`);
      for (const m of mentions) stockMentions.add(`${set.level} ${set.part} ${m.replace(/^state/, "item")}`);
      if (item.part?.label !== snap.teil?.candidateLabel || item.part?.title !== "") stockLeaks.add(`${set.level} ${set.part} item.part: label ${item.part?.label}, title shown ${item.part?.title !== ""}`);
    });
  }
  if (stockLeaks.size === 0)
    ok(
      `no CEFR level, official part name or id, or set key outside a set's own words in any of ${scanned} items of ${stockSets.length} servable placement sets, as a placement candidate is sent them; every part header reads "Teil n" without the set's title${stockMentions.size ? ` (a level named inside a set's own words, as content: ${[...stockMentions].join("; ")})` : ""}`,
    );
  else bad(`${stockLeaks.size} leak(s) in servable placement sets: ${[...stockLeaks].slice(0, 30).join("; ")}${stockLeaks.size > 30 ? " ..." : ""}`);

  type Sat = { who: string; level: TeilLevel; reading: string; overall: ResultLevel | null; lines: string[] };
  const sitAndCheck = async (who: string, level: TeilLevel, seed: number): Promise<Sat> => {
    console.log(`\nTeil placement: a ${level} student (theta ${BAND_CENTER[level].toFixed(2)})`);
    const made = await invite(level);
    const states = await sit(made.rawToken, BAND_CENTER[level], seed);
    const bodies = states.map((st) => candidateSafe(st));
    const consent = states[0];
    // The tiles count parts (objective sections) and tasks, never questions a drawn set may not hold.
    const tiles = consent.sections.map((x) => `${x.section} ${x.minutes} min ${x.parts ? `${x.parts.map((p) => p.label).join("+")}` : `${x.itemsLabel} task(s)`}`).join(", ");
    const tilesOk = consent.sections.every((x) => (isObjectiveSection(x.section) ? x.parts?.length === Number(x.itemsLabel) && x.parts.every((p, i) => p.label === `Teil ${i + 1}`) : !x.parts));
    if (consent.step === "CONSENT" && consent.estimatedMinutes === P.teilPlacementMinutes(tp).max && tilesOk && consent.sections.map((x) => x.section).join() === todayOrder.join())
      ok(`the consent overview announces up to ${consent.estimatedMinutes} min over ${consent.sections.length} sections (${tiles})`);
    else bad(`consent overview: ${consent.step}, ${consent.estimatedMinutes} min, ${tiles}`);
    const last = states[states.length - 1];
    if (last.step === "DONE") ok(`reached the end in ${states.length} states`);
    else bad(`ended on ${last.step}`);

    const [attempt] = await db.select().from(s.attempts).where(eq(s.attempts.assessmentId, made.assessmentId));
    const runs = await db.select().from(s.sectionRuns).where(eq(s.sectionRuns.attemptId, attempt.id)).orderBy(asc(s.sectionRuns.orderIndex));
    const responses = await db.select().from(s.itemResponses).where(inArray(s.itemResponses.sectionRunId, runs.map((r) => r.id))).orderBy(asc(s.itemResponses.sequence));
    const setIds = [...new Set(responses.flatMap((r) => (r.itemSnapshot.teil ? [r.itemSnapshot.teil.setId] : [])))];
    const sets = setIds.length ? await db.select({ id: s.teilSets.id, level: s.teilSets.level, part: s.teilSets.part, key: s.teilSets.key }).from(s.teilSets).where(inArray(s.teilSets.id, setIds)) : [];
    const setOf = new Map(sets.map((x) => [x.id, x]));

    const order = runs.map((r) => r.section);
    if (order.join() === todayOrder.join()) ok(`sections in today's order: ${order.join(", ")}`);
    else bad(`section order ${order.join(", ")}, today's ${todayOrder.join(", ")}`);
    const untagged = responses.filter((r) => !r.itemSnapshot.teil).length;
    if (untagged === 0) ok(`every one of ${responses.length} served items is a Teil set's item, tagged with its part`);
    else bad(`${untagged} served item(s) without a Teil tag`);

    const lines: string[] = [];
    let readingLevels = "";
    const labels = (parts: ReadonlyArray<{ label: string | undefined }>) => parts.map((p) => p.label ?? "no label").join(", ");
    for (const run of runs) {
      const rows = responses.filter((r) => r.sectionRunId === run.id);
      const parts: Array<{ setId: string; level: string; part: string; label: string | undefined }> = [];
      for (const r of rows) {
        const t = r.itemSnapshot.teil;
        if (t && !parts.some((p) => p.setId === t.setId)) parts.push({ setId: t.setId, level: setOf.get(t.setId)?.level ?? "?", part: t.part, label: t.candidateLabel });
      }
      const minutes = minutesOf(run);
      const pooled = poolPosteriors(runs.filter((r) => r.orderIndex < run.orderIndex && r.thetaMean !== null && r.thetaSd !== null).map((r) => ({ mean: r.thetaMean!, sd: r.thetaSd! })));
      const served = parts.map((p) => `${p.level} ${p.part}`).join(" + ");
      const levels = parts.map((p) => p.level);
      let expectedLevels: string[];
      let expectedMinutes: number;
      let route: string;
      if (run.section === "GRAMMAR") {
        expectedLevels = ["A1", "B1"];
        expectedMinutes = 23;
        route = "always A1 SB2 then B1 SB2";
      } else if (run.section === "READING" || run.section === "LISTENING") {
        expectedLevels = P.bracketLevels(pooled?.mean ?? BAND_CENTER.B1);
        expectedMinutes = T5_PAIR[run.section][expectedLevels.join("+")];
        route = `pooled ${theta(pooled?.mean, pooled?.sd)} bracketed by ${expectedLevels.join(" + ")}`;
        if (run.section === "READING") readingLevels = levels.join("+");
      } else {
        const placed = P.placementLevelOf(pooled?.mean ?? null);
        expectedLevels = [placed];
        const timers = rows.flatMap((r) => (r.itemSnapshot.content.kind === "SPEAKING" ? [{ thinkSeconds: r.itemSnapshot.content.thinkSeconds, answerSeconds: r.itemSnapshot.content.answerSeconds }] : []));
        // Speaking: the template's minutes when every part of the level has a set that fits them (the draw takes one),
        // else the drawn tasks' own timers.
        const fitsHere = speakingParts.filter((p) => p.level === placed).every((p) => !noFit.includes(`${p.level} ${teilPartLabel(p.id)}`));
        const speakingTemplate = T5_PRODUCTIVE[placed] - T5_WRITING[placed];
        expectedMinutes = run.section === "WRITING" ? T5_WRITING[placed] : fitsHere ? speakingTemplate : teilSpeakingMinutes(speakingTemplate, timers);
        route = `pooled ${theta(pooled?.mean, pooled?.sd)} placed ${placed}`;
        const taskLevels = run.taskLevels ?? [];
        if (taskLevels.length !== rows.length || taskLevels.some((l) => l !== placed)) bad(`${run.section} task levels ${taskLevels.join(",")} for ${rows.length} task(s), placed ${placed}`);
      }
      // Writing and speaking: every task at the one placed level (speaking may serve two parts of it).
      const partsOk = run.section === "GRAMMAR" ? served === "A1 SB2 + B1 SB2" : [...new Set(levels)].join() === expectedLevels.join();
      const labelsOk = parts.every((p, i) => p.label === `Teil ${i + 1}`);
      const position = run.orderIndex;
      const intro = [...states].reverse().find((st) => st.step === "SECTION_INTRO" && st.current?.position === position)?.sections[position - 1];
      const clock = states.find((st) => st.step === "ITEM" && st.current?.position === position);
      const units = isObjectiveSection(run.section) ? rows.reduce((n, r) => n + teilUnits(r.itemSnapshot), 0) : rows.length;
      // The intro is read before the draw: it announces the route's parts (objective sections, "Teil 1", "Teil 2") or
      // tasks, never a number of questions, since a drawn set can hold fewer units than its part's template.
      const route0 = P.teilPlacementStage(tp, run.section, pooled?.mean ?? null);
      const announced = String(route0.parts.length);
      const introParts = intro?.parts?.map((p) => p.label).join("+") ?? null;
      const partsAnnounced = isObjectiveSection(run.section) ? introParts === route0.parts.map((_, i) => `Teil ${i + 1}`).join("+") && route0.parts.length === parts.length : introParts === null;
      // Its minutes are the template's; only speaking can then run longer, to the drawn tasks' own timers (no set fits).
      const stretched = run.section === "SPEAKING" && minutes !== null && minutes > route0.minutes;
      const told = `intro ${intro?.minutes} min / ${introParts ?? `${intro?.itemsLabel} task(s)`}, running clock ${clock?.sections[position - 1]?.minutes} min${stretched ? ` (stretched from the template's ${route0.minutes} to the drawn tasks' timers)` : ""}, deadline ${clock?.current?.deadlineAt === run.deadlineAt?.toISOString() ? "same" : "differs"}`;
      const clockOk =
        intro?.minutes === (stretched ? route0.minutes : minutes) &&
        intro?.itemsLabel === announced &&
        partsAnnounced &&
        clock?.sections[position - 1]?.minutes === minutes &&
        clock?.current?.deadlineAt === run.deadlineAt?.toISOString();
      const estimate = run.thetaMean !== null ? `, estimate ${theta(run.thetaMean, run.thetaSd)} (${levelFromTheta(run.thetaMean).level})` : "";
      const line = `${run.section}: ${served} (${labels(parts)}), ${minutes} min, ${units} ${isObjectiveSection(run.section) ? "units" : "task(s)"}; ${route}${estimate}`;
      lines.push(line);
      if (partsOk && labelsOk && minutes === expectedMinutes && clockOk && run.completion !== "SKIPPED") ok(`${line}; ${told}`);
      else bad(`${line}; expected ${expectedLevels.join(" + ")} in ${expectedMinutes} min; ${told}; parts ${partsOk}, labels ${labelsOk}`);
    }

    const sent = bodies.map((b) => JSON.stringify(b)).join("\n");
    const names = forbiddenNames.filter((n) => sent.includes(n));
    if (names.length === 0) ok(`no key or internal field in ${bodies.length} states (${forbiddenNames.length} names checked)`);
    else bad(`internal names in the student's states: ${names.join(", ")}`);
    const mentions = new Set<string>();
    const leaks = leaksOf(bodies, new Set(sets.map((x) => x.key)), mentions);
    // The part header never carries the set's title (it can name the level or the part): checked on every served item.
    const titled = states.flatMap((st) => [st.current?.item, ...(st.current?.group ?? [])]).filter((it) => it?.part && it.part.title !== "");
    if (leaks.length === 0 && titled.length === 0)
      ok(`no CEFR level, official part name or id, or set key outside a set's own words in any string of the ${bodies.length} states the student was sent; no part header with the set's title${mentions.size ? ` (a level named inside a set's own words: ${[...mentions].join("; ")})` : ""}`);
    else bad(`the student was sent a level, an official part or a set key: ${leaks.join("; ")}${titled.length ? `; ${titled.length} part header(s) with the set's title` : ""}`);
    const total = runs.reduce((n, r) => n + (minutesOf(r) ?? 0), 0);
    const range = P.teilPlacementMinutes(tp);
    if (total >= range.min && total <= range.max) ok(`the whole placement took ${total} min of clock, within the announced ${range.min}-${range.max}`);
    else bad(`the whole placement took ${total} min of clock, outside the announced ${range.min}-${range.max}`);
    lines.push(`clock total: ${total} min`);

    // The result: a stand-in for the AI proposes each writing and speaking task at the student's own level.
    const gradings = await db
      .select({ id: s.responseGradings.id, status: s.responseGradings.status, taskLevel: s.responseGradings.taskLevel, section: s.sectionRuns.section })
      .from(s.responseGradings)
      .innerJoin(s.itemResponses, eq(s.itemResponses.id, s.responseGradings.itemResponseId))
      .innerJoin(s.sectionRuns, eq(s.sectionRuns.id, s.itemResponses.sectionRunId))
      .where(eq(s.sectionRuns.attemptId, attempt.id));
    const tasks = responses.filter((r) => r.itemSnapshot.type === "WRITING_PROMPT" || r.itemSnapshot.type === "SPEAKING_PROMPT").length;
    if (gradings.length === tasks && tasks > 0) ok(`${gradings.length} writing/speaking task(s) opened for the old CEFR grader (${gradings.map((g) => `${g.section} ${g.taskLevel} ${g.status}`).join(", ")})`);
    else bad(`${gradings.length} grading rows for ${tasks} task(s)`);
    if (gradings.length) {
      await db
        .update(s.responseGradings)
        .set({ status: "AI_PROPOSED", aiLevel: level, aiModel: "verify-stand-in", proposedAt: new Date(), updatedAt: new Date() })
        .where(inArray(s.responseGradings.id, gradings.map((g) => g.id)));
    }
    await recomputeResult(attempt.id);
    const result = await resultOf(attempt.id);
    const c = result?.computed;
    const skills = (["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"] as const).map((x) => `${x} ${c?.skills[x]?.level ?? "-"} (${c?.skills[x]?.decider ?? "-"})`);
    const final = c ? `${skills.join(", ")}; overall ${c.overall ?? "-"}, sublevel ${c.placement?.sublevel ?? "-"}, recommended ${c.placement?.recommended ?? "-"}, pooled ${theta(c.pooled?.mean, c.pooled?.sd)}; ${result.status}` : "no result";
    const shapeOk = !!c && Object.keys(oldComputed ?? {}).every((k) => k === "reviewReasons" || k in c) && Object.keys(c).every((k) => k === "reviewReasons" || k in (oldComputed ?? {}));
    const fiveSkills = !!c && (["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"] as const).every((x) => !!c.skills[x]?.level);
    if (c && shapeOk && fiveSkills && c.overall && c.placement && !c.teil && !JSON.stringify(c).includes('"C2"') && result.status === "AWAITING_REVIEW")
      ok(`result in today's shape, no Teil points, nothing C2: ${final}`);
    else bad(`result: ${final}; shape ${shapeOk}, five skills ${fiveSkills}, teil ${!!c?.teil}, C2 ${JSON.stringify(c ?? {}).includes('"C2"')}`);

    // The cap, end to end: a C2 proposal for the writing task reads C1 (a dry run, then the proposal is put back).
    const writingGrading = gradings.find((g) => g.section === "WRITING");
    if (writingGrading) {
      await db.update(s.responseGradings).set({ aiLevel: "C2" }).where(eq(s.responseGradings.id, writingGrading.id));
      const dry = await recomputeResult(attempt.id, { dryRun: true });
      await db.update(s.responseGradings).set({ aiLevel: level }).where(eq(s.responseGradings.id, writingGrading.id));
      const w = dry?.computed.skills.WRITING;
      if (w?.level === "C1" && w.decider === "AI" && dry?.computed.placement?.cappedAtC1 && !JSON.stringify(dry.computed).includes('"C2"')) ok("an AI proposal of C2 for the writing task reads C1, the placement is marked capped (dry run)");
      else bad(`C2 proposal: writing ${w?.level} (${w?.decider}), capped ${dry?.computed.placement?.cappedAtC1}`);
    }
    return { who, level, reading: readingLevels, overall: c?.overall ?? null, lines: [...lines, `result: ${final}`] };
  };

  const runsSat = [await sitAndCheck("B1", "B1", 2026), await sitAndCheck("A1", "A1", 7)];
  const [b1, a1] = runsSat;
  if (b1.reading && a1.reading && b1.reading !== a1.reading) ok(`reading served different levels to the two students (B1 student ${b1.reading}, A1 student ${a1.reading})`);
  else bad(`reading levels: B1 student ${b1.reading}, A1 student ${a1.reading}`);

  console.log("\nSummary");
  for (const r of runsSat) {
    console.log(`  ${r.who} student:`);
    for (const l of r.lines) console.log(`    ${l}`);
  }
  if (switchWas === undefined) delete process.env.TEIL_PLACEMENT;
  else process.env.TEIL_PLACEMENT = switchWas;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
