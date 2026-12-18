import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { makeAudio, setItemStatus } from "@/app/(manager)/exam/bank/actions";
import { bankItem } from "@/app/(manager)/exam/bank/bank-scope";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dot } from "@/components/panel/bits";
import { GapPromptPreview } from "@/components/panel/gap-prompt-preview";
import { problemSentence, type BankT } from "@/components/panel/bank-copy";
import { bankTypeKey } from "@/components/panel/bank-type";
import { keyText } from "@/components/panel/result/format";
import { pickedTextKind } from "@/components/panel/result/review-cards";
import { db } from "@/db";
import { items, stimuli } from "@/db/schema";
import { can } from "@/lib/authorize";
import { withinOf } from "@/lib/exam/difficulty";
import { imageRefsOf } from "@/lib/exam/image-refs";
import { itemProblems } from "@/lib/exam/validate";
import { wordBankWords, type ImageRef, type ItemSnapshot } from "@/lib/exam/types";
import { writingLength, writingLengthLabel } from "@/lib/exam/writing-length";
import { getStorage } from "@/lib/storage";
import { requireUser } from "@/server/session";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

/**
 * One bank item: the student's view on the left, the teacher-only facts on
 * the right (key, explanation, difficulty, rubric, the listening script). The
 * one filled button is Approve, and it says why when it cannot be pressed.
 */
export default async function BankItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const t = managerT(await managerLocale());
  const { id } = await params;
  const sp = await searchParams;
  const [row] = await db
    .select({ item: items, stimulus: stimuli })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .where(and(eq(items.id, id), bankItem(user.orgId)));
  if (!row) notFound();
  const { item, stimulus } = row;
  const bt: BankT = (key, values) => t(`bankTools.${key}` as never, values as never);
  const problems = itemProblems({ type: item.type, prompt: item.prompt, content: item.content, key: item.answerKey, rubric: item.rubric, skillTag: item.skillTag }).map((p) => problemSentence(bt, p));
  const within = withinOf(item.level, item.difficulty);
  const needsAudio = item.section === "LISTENING" && !stimulus?.audioKey;
  const audioUrl = stimulus?.audioKey ? await getStorage().getSignedUrl(stimulus.audioKey, 3600) : null;
  // Pictures are shown to the teacher from signed URLs, like the listening audio above.
  const imageUrls = new Map<string, string>();
  for (const ref of imageRefsOf(item.content)) {
    if (!imageUrls.has(ref.storageKey)) imageUrls.set(ref.storageKey, await getStorage().getSignedUrl(ref.storageKey, 3600));
  }
  const pictureOf = (ref: ImageRef | undefined, className: string) =>
    ref && imageUrls.get(ref.storageKey) ? (
      // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, sized by the stored width and height
      <img src={imageUrls.get(ref.storageKey)} alt={ref.alt} width={ref.w} height={ref.h} loading="lazy" className={className} />
    ) : null;
  const snap = { ...item, key: item.answerKey, stimulus: null } as unknown as ItemSnapshot;
  const c = item.content;
  // An MC cloze or word-bank text names its kind; a word bank also shows its pool and distractors.
  const textKind = pickedTextKind(item);
  const gapKey = item.answerKey.kind === "GAP" ? item.answerKey : null;
  const distractors = textKind === "WORDBANK" ? (gapKey?.distractors ?? []) : [];
  const pool = textKind === "WORDBANK" && c.kind === "GAP" && gapKey ? wordBankWords(c.gaps.map((g) => g.id), gapKey.answers, gapKey.distractors).sort((a, b) => a.localeCompare(b, "de")) : [];
  const canApprove = can(user, "bank:approve");
  const canWrite = can(user, "bank:write");
  const blocked = problems.length > 0 ? `${t("bankTools.invalidLead")} ${problems.join(" ")}` : needsAudio ? t("bank.needsAudio") : null;
  const notice =
    sp.error === "tts"
      ? t("bank.audioFailed", { reason: sp.reason ?? "" })
      : sp.error === "invalid"
        ? t("bankTools.errorInvalid")
        : sp.error === "audio"
          ? t("bankTools.errorAudio")
          : sp.saved === "1"
            ? item.status === "APPROVED"
              ? t("bankTools.savedApproved")
              : t("bankTools.saved")
            : null;

  return (
    <main className="mx-auto w-full max-w-[1360px] px-6 py-8">
      <Link href="/exam/bank" className="text-[13px] text-muted hover:text-ink">
        {t("bank.backToBank")}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <h1 className="text-headline text-ink">
          {t(`sectionName.${item.section}`)} · {item.level} · {t(`bankTools.within${within}`)} · {t(bankTypeKey(item))}
        </h1>
        <Dot tone={item.status === "APPROVED" ? "done" : "neutral"}>{t(`bank.status${item.status}`)}</Dot>
        <span className="text-[12.5px] text-muted">{item.origin === "SEED" ? t("bank.seedLabel") : t(`bank.origin${item.origin}`)}</span>
        {canWrite ? (
          <Link href={`/exam/bank/${item.id}/edit`} className="ml-auto inline-flex h-10 items-center rounded-[10px] border border-line bg-surface px-4 text-[14px] font-medium text-ink hover:bg-canvas">
            {t("bankTools.edit")}
          </Link>
        ) : null}
      </div>
      {notice ? (
        <p role="status" className={sp.error ? "mt-2 text-[13px] text-danger" : "mt-2 text-[13px] text-ink"}>
          {notice}
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_420px]">
        <section className="flex min-w-0 flex-col gap-4">
          <div className="text-[12px] font-medium uppercase tracking-[0.04em] text-muted">{t("bank.preview")}</div>
          {stimulus ? (
            <Card className="p-5">
              <div lang="de" className="text-[12px] uppercase tracking-[0.04em] text-muted">
                {stimulus.title}
              </div>
              {item.section === "READING" ? (
                <p lang="de" className="mt-2 whitespace-pre-line text-[15px] leading-[1.7] text-ink">
                  {stimulus.body}
                </p>
              ) : audioUrl ? (
                <audio controls src={audioUrl} className="mt-3 w-full" />
              ) : (
                <p className="mt-2 text-[13.5px] text-muted">{t("bank.needsAudio")}</p>
              )}
            </Card>
          ) : null}
          <Card className="p-5">
            <GapPromptPreview prompt={item.prompt} />
            {c.kind === "CHOICE" ? (
              <ol className="mt-3 flex flex-col gap-1.5">
                {c.options.map((o, i) => (
                  <li key={o.id} lang="de" className="rounded-[8px] border border-line px-3 py-2 text-[14px] text-ink-2">
                    {String.fromCharCode(65 + i)}. {o.text}
                    {pictureOf(o.image, "mt-2 h-auto max-h-[180px] w-auto max-w-full rounded-[6px]")}
                  </li>
                ))}
              </ol>
            ) : null}
            {c.kind === "TFNG" ? (
              <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] text-ink-2">
                {c.statements.map((s) => (
                  <li key={s.id} lang="de">
                    {s.text}
                  </li>
                ))}
              </ol>
            ) : null}
            {c.kind === "TFNG" && c.wording === "JA_NEIN" ? <p className="mt-3 text-[13px] text-muted">{t("bank.wordingJaNein")}</p> : null}
            {c.kind === "CHOICE" && c.pick !== undefined ? <p className="mt-3 text-[13px] text-muted">{t("bank.pickCount", { n: c.pick })}</p> : null}
            {c.kind === "MATCHING" ? (
              <div className="mt-3 grid grid-cols-2 gap-4 text-[14px] text-ink-2">
                <ol className="list-decimal pl-5">
                  {c.left.map((l) => (
                    <li key={l.id} lang="de">
                      {l.text}
                    </li>
                  ))}
                </ol>
                <ul className="list-disc pl-5">
                  {c.right.map((r) => (
                    <li key={r.id} lang="de">
                      {r.text}
                      {pictureOf(r.image, "mt-1 h-auto max-h-[140px] w-auto max-w-full rounded-[6px]")}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {c.kind === "GAP" && textKind === "WORDBANK" ? (
              <p lang="de" className="mt-3 text-[13px] text-muted">
                <span className="font-medium">{t("bank.pool")}:</span> {pool.join(" · ")}
              </p>
            ) : c.kind === "GAP" ? (
              <p className="mt-3 text-[13px] text-muted">{c.gaps.map((g) => `[${g.id}] ${g.choices ? g.choices.join(" / ") : "…"}`).join("   ")}</p>
            ) : null}
            {(c.kind === "WRITING" || c.kind === "SPEAKING") && c.images?.length ? (
              <div className="mt-3 flex flex-wrap gap-3">{c.images.map((im, i) => <span key={i}>{pictureOf(im, "h-auto max-h-[220px] w-auto max-w-full rounded-[8px]")}</span>)}</div>
            ) : null}
            {c.kind === "WRITING" && writingLengthLabel(writingLength(c)) ? <p className="mt-3 text-[13px] text-muted">{writingLengthLabel(writingLength(c))}</p> : null}
            {c.kind === "SPEAKING" ? (
              <p className="tnum mt-3 text-[13px] text-muted">
                {c.thinkSeconds}s / {c.answerSeconds}s · {c.maxTakes}×
              </p>
            ) : null}
          </Card>
        </section>

        <aside className="flex flex-col gap-4 rounded-[14px] bg-vault p-5 text-vault-text">
          <div>
            <div className="text-[11.5px] text-vault-label">{t("bank.key")}</div>
            <p lang="de" className="mt-1 text-[14px]">
              {keyText(snap) || "-"}
            </p>
          </div>
          {distractors.length ? (
            <div>
              <div className="text-[11.5px] text-vault-label">{t("bank.distractors")}</div>
              <p lang="de" className="mt-1 text-[14px]">
                {distractors.join(" · ")}
              </p>
            </div>
          ) : null}
          {item.explanation ? (
            <div>
              <div className="text-[11.5px] text-vault-label">{t("bank.explanation")}</div>
              <p className="mt-1 text-[13.5px]">{item.explanation}</p>
            </div>
          ) : null}
          {item.rubric ? (
            <div>
              <div className="text-[11.5px] text-vault-label">{t("bank.rubric")}</div>
              <ul className="mt-1 list-disc pl-5 text-[13.5px]">
                {item.rubric.contentPoints.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              {item.rubric.register ? <p className="mt-1 text-[12.5px] text-vault-label">{item.rubric.register}</p> : null}
            </div>
          ) : null}
          {item.rubric?.studentPoints?.length ? (
            <div>
              <div className="text-[11.5px] text-vault-label">{t("bankTools.studentPoints")}</div>
              <ul lang="de" className="mt-1 list-disc pl-5 text-[13.5px]">
                {item.rubric.studentPoints.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="tnum grid grid-cols-2 gap-2 text-[12.5px]">
            <div>
              <div className="text-vault-label">{t("bankTools.difficulty")}</div>
              <span className="text-[14px] font-semibold">
                {item.level} · {t(`bankTools.within${within}`)}
              </span>
              <div className="text-[11.5px] text-vault-label">{t("bankTools.logit", { value: item.difficulty.toFixed(2) })}</div>
            </div>
            <div>
              <div className="text-vault-label">{t("bank.skill")}</div>
              {item.skillTag}
            </div>
            <div className="col-span-2 text-vault-label">{t("bank.exposure", { n: item.exposureCount })}</div>
            {item.section === "LISTENING" && stimulus ? (
              <div className="col-span-2 text-vault-label">{stimulus.maxPlays ? t("bank.plays", { n: stimulus.maxPlays }) : t("bank.playsExamSetting")}</div>
            ) : null}
          </div>
          {item.section === "LISTENING" && stimulus ? (
            <div>
              <div className="text-[11.5px] text-vault-label">{t("bank.transcript")}</div>
              <p lang="de" className="mt-1 whitespace-pre-line text-[13px] leading-[1.6]">
                {stimulus.body}
              </p>
              {canWrite ? (
                <form action={makeAudio} className="mt-2">
                  <input type="hidden" name="id" value={item.id} />
                  <button type="submit" className="h-8 rounded-[6px] border border-vault-line px-3 text-[12.5px] hover:bg-vault-box">
                    {stimulus.audioKey ? t("bank.audioReady") : t("bank.makeAudio")}
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}

          <div className="mt-2 flex flex-col gap-2 border-t border-vault-line pt-4">
            {item.status !== "APPROVED" && canApprove ? (
              <form action={setItemStatus}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="status" value="APPROVED" />
                <button type="submit" disabled={!!blocked} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-10 w-full disabled:border-vault-line disabled:bg-vault-box disabled:text-vault-label")}>
                  {t("bank.approve")}
                </button>
                {blocked ? <p className="mt-1.5 text-[12px] text-vault-label">{blocked}</p> : null}
              </form>
            ) : null}
            {canWrite ? (
              <div className="flex gap-2">
                {item.status !== "REJECTED" ? (
                  <form action={setItemStatus}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="status" value={item.status === "APPROVED" ? "RETIRED" : "REJECTED"} />
                    <button type="submit" className="h-8 rounded-[6px] border border-vault-line px-3 text-[12.5px] hover:bg-vault-box">
                      {item.status === "APPROVED" ? t("bank.retire") : t("bank.reject")}
                    </button>
                  </form>
                ) : null}
                {item.status !== "DRAFT" ? (
                  <form action={setItemStatus}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="status" value="DRAFT" />
                    <button type="submit" className="h-8 rounded-[6px] border border-vault-line px-3 text-[12.5px] hover:bg-vault-box">
                      {t("bank.restore")}
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </main>
  );
}
