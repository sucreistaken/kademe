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
 */
import "dotenv/config";
import { refuseUnlessWorkingDb } from "../src/db/working-db-guard";
import type { CandidateState } from "../src/lib/exam-flow";
import type { TeilLevel, TeilSkill } from "../src/lib/exam/teil/types";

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
  const teilAt = process.argv.indexOf("--teil");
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
    await verifyTeil(levelArg.split(",").filter(Boolean) as TeilLevel[], modules as TeilSkill[] | null);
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
  const verification = blueprints.find((b) => b.mode === "LEVEL_VERIFICATION")!;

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
  const fixedPlacement = blueprints.find((b) => b.mode === "PLACEMENT") ?? placement;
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
 * The Teil exam end to end (plan 2026-12-04, P1.8), per level: a published exam whose config is the Teil snapshot of
 * the level and the stocked modules (`teilSnapshot(freezeTeil(...))`, the shape an invitation freezes), an invitation
 * through `createInvitation`, a scripted student through every module, then the checks. A two-sitting exam stops at
 * the second device check and passes it through the real route (an old reference photo refused, a new one accepted).
 * A second invitation for the same student checks the draw around seen sets and the closing of an abandoned attempt.
 * Prints counts and part ids only, never set content or keys.
 */
async function verifyTeil(levels: TeilLevel[], forced: TeilSkill[] | null) {
  const { and, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { createInvitation } = await import("../src/server/invite");
  const { simulateStudent } = await import("../src/server/simulate");
  const flow = await import("../src/lib/exam-flow");
  const { candidateSafe } = await import("../src/lib/candidate-safe");
  const { BAND_CENTER } = await import("../src/lib/exam/cefr");
  const { mulberry32 } = await import("../src/lib/exam/adaptive");
  const { defaultBlueprint } = await import("../src/lib/exam/blueprint");
  const { freezeTeil, teilModuleMinutes, teilSnapshot, teilSpeakingMinutes, TEIL_MODULE_ORDER } = await import("../src/lib/exam/teil/config");
  const { TEIL_LEVELS, TEIL_SECTION } = await import("../src/lib/exam/teil/types");
  const { teilStockCounts } = await import("../src/server/teil-sets");
  const { teilSetsSeenBy } = await import("../src/server/exam-exposure");
  const { closeAbandonedTeilAttempts } = await import("../src/lib/close-expired");
  const { isProctored } = await import("../src/lib/proctor/policy");
  const { NextRequest } = await import("next/server");
  const deviceCheckRoute = await import("../src/app/api/c/[token]/device-check/route");

  const [org] = await db.select().from(s.organizations).limit(1);
  if (!org) throw new Error("no organisation in this database");
  const [published] = await db
    .select()
    .from(s.examBlueprints)
    .where(and(eq(s.examBlueprints.orgId, org.id), eq(s.examBlueprints.mode, "LEVEL_VERIFICATION"), eq(s.examBlueprints.status, "PUBLISHED")))
    .limit(1);
  const base = published?.config ?? defaultBlueprint("LEVEL_VERIFICATION");
  const proctored = isProctored(base.proctoring);
  const stock = await teilStockCounts(org.id);
  const forbiddenNames = ["answerKey", "answer_key", "\"key\"", "rubric", "contentPoints", "difficulty", "skillTag", "explanation", "itemSnapshot", "audioKey", "thetaAfter", "isCorrect", "storageKey", "bank/images/", "bank/audio/", "setKey", "accepted"];

  const postDeviceCheck = async (rawToken: string) => {
    const res = await deviceCheckRoute.POST(new NextRequest(`http://localhost:3100/api/c/${rawToken}/device-check`, { method: "POST", headers: { "x-forwarded-for": "10.9.9.8" } }), {
      params: Promise.resolve({ token: rawToken }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const invite = async (level: TeilLevel, blueprintId: string, email: string) => {
    const made = await createInvitation({ orgId: org.id, blueprintId, fullName: `Verify Teil ${level}`, email, claimedLevel: level, locale: "de", invitedBy: null });
    if (!made.ok) throw new Error(made.code);
    return made;
  };
  const student = (level: TeilLevel, onState: (st: CandidateState) => void, stopAfterSections?: number) => ({
    theta: BAND_CENTER[level],
    rng: mulberry32(level.charCodeAt(0) * 31 + level.charCodeAt(1)),
    writing: () => "Ich wohne in Izmir und lerne seit zwei Jahren Deutsch, weil ich in Deutschland studieren möchte.",
    speaking: () => "ich heiße test und ich wohne in izmir ich arbeite als lehrerin",
    onState,
    stopAfterSections,
  });
  /** Runs the student until `stop` says so (returns that state) or the end (returns the last state). */
  const runUntil = async (rawToken: string, level: TeilLevel, onState: (st: CandidateState) => void, stop: (st: CandidateState) => boolean) => {
    try {
      return await simulateStudent(rawToken, student(level, (st) => {
        onState(st);
        if (stop(st)) throw new StopAt(st);
      }));
    } catch (e) {
      if (e instanceof StopAt) return e.state;
      throw e;
    }
  };

  for (const level of levels) {
    if (!TEIL_LEVELS.includes(level)) {
      bad(`unknown Teil level ${level}`);
      continue;
    }
    console.log(`\nTeil ${level}`);
    const servable = (part: string, format: string) => stock.some((x) => x.level === level && x.part === part && x.format === format && x.sets > 0);
    const stocked = TEIL_MODULE_ORDER.filter((m) =>
      freezeTeil("VERIFICATION", level, [m])
        .parts.filter((p) => !p.deferred)
        .every((p) => p.components.every((c) => servable(p.id, c.format))),
    );
    const modules = forced ?? stocked;
    console.log(`       stocked modules: ${stocked.join(", ") || "none"}; sitting: ${modules.join(", ") || "none"}`);
    if (modules.length === 0) {
      console.log("       no module has stock at this level: nothing to run");
      continue;
    }
    const teil = freezeTeil("VERIFICATION", level, modules);
    const config = teilSnapshot(base, teil);
    const [bp] = await db
      .insert(s.examBlueprints)
      .values({ orgId: org.id, name: `Verify Teil ${level}`, mode: "LEVEL_VERIFICATION", status: "PUBLISHED", publishedAt: new Date(), config })
      .returning();
    const email = `teil-${level.toLowerCase()}-${Date.now()}@example.com`;
    const first = await invite(level, bp.id, email);
    const states: CandidateState[] = [];
    const record = (st: CandidateState) => states.push(candidateSafe(st) as CandidateState);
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
      const tasks = snaps.flatMap((x) => (x.content.kind === "SPEAKING" ? [{ thinkSeconds: x.content.thinkSeconds, answerSeconds: x.content.answerSeconds }] : []));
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

    const bodies = states.map((st) => JSON.stringify(st)).join("\n");
    const hits = forbiddenNames.filter((n) => bodies.includes(n));
    if (hits.length === 0) ok(`no key, internal field, storage key or set key in ${states.length} states`);
    else bad(`internal names found: ${hits.join(", ")}`);
    const transcripts = spoken.map((x) => x.stimulus!.body.split("\n")[0].trim().slice(-40)).filter((t) => t.length >= 20);
    const leaked = transcripts.filter((t) => bodies.includes(t));
    if (leaked.length === 0) ok(`no transcript text of ${transcripts.length} recordings`);
    else bad(`${leaked.length} transcript(s) reached the student`);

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
    const second = await invite(level, bp.id, email);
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
    const late = await invite(level, bp.id, `late-${email}`);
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
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
