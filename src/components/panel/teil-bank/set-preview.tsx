import { Card } from "@/components/ui/card";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import type { ReviewCard } from "@/components/panel/result/review-cards";
import { TaskPrompt } from "@/components/panel/result/task-prompt";
import type { DialogLineView, DialogScriptView, ItemView, Picture, PreviewGroup, SetPageView, StimulusView, TaskView } from "./set-model";

type T = ReturnType<typeof managerT>;

function Img({ p, className }: { p: Picture; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, sized by the stored width and height
  return <img src={p.url} alt={p.alt} width={p.w} height={p.h} loading="lazy" className={className} />;
}

/** The key mark: a cyan tick and the word, so colour is never the only signal. */
function KeyMark({ t }: { t: T }) {
  return (
    <span className="whitespace-nowrap text-[12px] font-semibold text-accent">
      <span aria-hidden>✓ </span>
      {t("teilBank.keyLabel")}
    </span>
  );
}

function KeyGapText({ card, item, t }: { card: Extract<ReviewCard, { kind: "GAP" }>; item: ItemView; t: T }) {
  const gaps = card.segments.flatMap((s) => (s.kind === "gap" ? [s] : []));
  return (
    <>
      <p lang="de" className="whitespace-pre-line text-[15px] leading-[2] text-ink">
        {card.segments.map((s, i) =>
          s.kind === "text" ? (
            <span key={i}>{s.text}</span>
          ) : (
            <span key={i} className="whitespace-nowrap rounded-[6px] bg-accent-soft px-1">
              <sup className="tnum mr-0.5 text-[10.5px] font-semibold text-muted">{s.n}</sup>
              <span className="font-semibold">{s.expected}</span>
            </span>
          ),
        )}
      </p>
      {item.pool.length ? (
        <p lang="de" className="mt-2 text-[13px] text-ink-2">
          <span className="font-medium text-muted">{t("teilBank.pool")}: </span>
          {item.pool.join(" · ")}
        </p>
      ) : null}
      {card.textKind === "CLOZE" ? (
        <ol className="mt-2 flex flex-col divide-y divide-line border-t border-line">
          {gaps.map((g) => (
            <li key={g.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5 text-[12.5px]">
              <span className="tnum w-16 shrink-0 font-semibold text-muted">{t("resultReview.gapN", { n: g.n })}</span>
              <ul className="flex flex-wrap gap-1.5">
                {g.options.map((o, i) => (
                  <li key={i} lang="de" className={cn("rounded-[6px] border px-1.5 py-px text-[12.5px]", o.correct ? "border-accent bg-accent-soft font-semibold text-ink" : "border-line bg-surface text-ink-2")}>
                    {o.text}
                    {o.correct ? (
                      <span className="sr-only">
                        {" "}
                        ({t("teilBank.keyLabel")})
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : null}
      {item.spellings.length ? (
        <ul className="mt-2 flex flex-col gap-0.5 text-[12.5px] text-ink-2">
          {item.spellings.map((s) => (
            <li key={s.n} lang="de">
              <span className="text-muted">
                {t("resultReview.gapN", { n: s.n })} · {t("teilBank.accepted")}:{" "}
              </span>
              {s.accepted.join(" / ")}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function KeyBody({ item, t, listening }: { item: ItemView; t: T; listening: boolean }) {
  const card = item.card;
  if (card.kind === "GAP") return <KeyGapText card={card} item={item} t={t} />;
  if (card.kind === "CHOICE") {
    return (
      <ul className="flex flex-col gap-1.5">
        {card.options.map((o) => (
          <li key={o.id} className={cn("flex flex-wrap items-baseline gap-2 rounded-[10px] border px-3 py-1.5 text-[14px]", o.correct ? "border-accent bg-accent-soft" : "border-line bg-surface")}>
            <span className="tnum w-4 font-semibold text-muted">{o.letter}</span>
            <span lang="de" className="min-w-0 flex-1 text-ink">
              {o.text}
              {item.pictures[o.id] ? <Img p={item.pictures[o.id]} className="mt-2 h-auto max-h-[180px] w-auto max-w-full rounded-[6px]" /> : null}
            </span>
            {o.correct ? <KeyMark t={t} /> : null}
          </li>
        ))}
      </ul>
    );
  }
  if (card.kind === "TFNG") {
    const word = (code: string) => (code === "NG" && listening ? t("resultReview.tfNGListening") : t(`resultReview.tf${code as "R" | "F" | "NG"}`));
    return (
      <ul className="flex flex-col divide-y divide-line">
        {card.rows.map((row) => (
          <li key={row.id} className="grid grid-cols-[1fr_auto] items-baseline gap-3 py-1.5 text-[14px]">
            <span lang="de" className="text-ink">
              {row.text}
            </span>
            <span className="text-[13px] font-semibold text-ink">{row.key ? word(row.key) : "-"}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (card.kind === "MATCHING") {
    return (
      <ul className="flex flex-col divide-y divide-line">
        {card.rows.map((row) => (
          <li key={row.id} className="grid grid-cols-1 gap-1 py-1.5 text-[14px] sm:grid-cols-[1fr_minmax(0,1fr)] sm:gap-3">
            <span lang="de" className="text-ink">
              {row.text}
            </span>
            <span lang="de" className="text-ink-2">
              <span className="tnum mr-1.5 font-bold text-ink">{row.keyLetter || "?"}</span>
              {row.keyText}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (card.kind === "TEXT") {
    return (
      <p lang="de" className="text-[14px]">
        <span className="text-[12px] text-muted">{t("teilBank.accepted")}: </span>
        <span className="font-semibold text-ink">{card.accepted.join(" / ")}</span>
      </p>
    );
  }
  return null;
}

/** A partner line: the words, then its recording (or the note that it has none yet). */
function DialogLine({ line, t }: { line: DialogLineView; t: T }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p lang="de" className="text-[14px] leading-[1.55] text-ink">
        {line.say}
      </p>
      {line.audioUrl ? (
        <audio controls preload="none" src={line.audioUrl} className="h-9 w-full max-w-[420px]" />
      ) : (
        <p className="w-fit rounded-full bg-yellow-soft px-2.5 py-0.5 text-[12px] font-semibold text-ink">{t("teilBank.dialogLineNoAudio")}</p>
      )}
    </div>
  );
}

/**
 * A dialogue's script, turn by turn (plan 2026-12-04 step 6): the line every candidate may hear, and the alternative
 * with the phrases that choose it from the previous answer. The candidate never sees any of this.
 */
function DialogScript({ dialog, t }: { dialog: DialogScriptView; t: T }) {
  return (
    <div className="flex flex-col gap-2" data-role="dialog-script">
      <div className="text-[12px] font-medium text-muted">{t("teilBank.dialogPartner", { name: dialog.partner })}</div>
      <ol className="flex flex-col divide-y divide-line rounded-[10px] border border-line">
        {dialog.turns.map((turn) => (
          <li key={turn.n} className="flex flex-col gap-2 px-3 py-2.5">
            <div className="tnum text-[12px] font-semibold text-muted">{t("teilBank.dialogTurn", { n: turn.n, seconds: turn.answerSeconds })}</div>
            <DialogLine line={turn.line} t={t} />
            {turn.alt ? (
              <div className="flex flex-col gap-1.5 rounded-[8px] bg-canvas px-3 py-2">
                <div className="text-[12px] font-semibold text-ink-2">{t("teilBank.dialogAlt")}</div>
                <p className="text-[12.5px] text-ink-2">
                  {t("teilBank.dialogWhen")}{" "}
                  <span lang="de" className="font-medium text-ink">
                    {turn.alt.any.map((p) => `"${p}"`).join(", ")}
                  </span>
                  {turn.alt.none.length ? (
                    <>
                      {" · "}
                      {t("teilBank.dialogUnless")}{" "}
                      <span lang="de" className="font-medium text-ink">
                        {turn.alt.none.map((p) => `"${p}"`).join(", ")}
                      </span>
                    </>
                  ) : null}
                </p>
                <DialogLine line={turn.alt} t={t} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Task({ task, label, t }: { task: TaskView; label: string; t: T }) {
  return (
    <div className="flex flex-col gap-3">
      <TaskPrompt prompt={task.prompt} label={label} />
      {task.pictures.length ? (
        <div className="flex flex-wrap gap-3">
          {task.pictures.map((p, i) => (
            <Img key={i} p={p} className="h-auto max-h-[220px] w-auto max-w-full rounded-[8px]" />
          ))}
        </div>
      ) : null}
      {task.words ? <p className="tnum text-[13px] text-muted">{task.words}</p> : null}
      {task.times ? <p className="tnum text-[13px] text-muted">{t("teilBank.speakingTimes", { think: task.times.think, answer: task.times.answer })}</p> : null}
      {task.steps.length ? (
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-[14px] text-ink">
          {task.steps.map((s, i) => (
            <li key={i} lang="de">
              {s.text} <span className="tnum text-[12px] text-muted">({t("teilBank.stepTime", { n: s.seconds })})</span>
            </li>
          ))}
        </ol>
      ) : null}
      {task.dialog ? <DialogScript dialog={task.dialog} t={t} /> : null}
      {task.studentPoints.length ? (
        <div>
          <div className="text-[12px] font-medium text-muted">{t("teilBank.studentPoints")}</div>
          <ul lang="de" className="mt-1 list-disc pl-5 text-[13.5px] text-ink-2">
            {task.studentPoints.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {task.contentPoints.length ? (
        <div>
          <div className="text-[12px] font-medium text-muted">{t("teilBank.contentPoints")}</div>
          <ul className="mt-1 list-disc pl-5 text-[13.5px] text-ink-2">
            {task.contentPoints.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
          {task.register ? <p className="mt-1 text-[12.5px] text-muted">{task.register}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function Stimulus({ s, t }: { s: StimulusView; t: T }) {
  return (
    <div className="flex flex-col gap-2">
      <div lang="de" className="text-[12px] uppercase tracking-[0.04em] text-muted">
        {s.title}
      </div>
      {s.pictures.length ? (
        <div className="flex flex-wrap gap-3">
          {s.pictures.map((p, i) => (
            <Img key={i} p={p} className="h-auto max-h-[320px] w-auto max-w-full rounded-[8px]" />
          ))}
        </div>
      ) : null}
      {s.kind === "TEXT" ? (
        <p lang="de" className="whitespace-pre-line text-[15px] leading-[1.7] text-ink">
          {s.body}
        </p>
      ) : (
        <>
          {s.audioUrl ? (
            <audio controls preload="none" src={s.audioUrl} className="w-full" />
          ) : (
            <p className="w-fit rounded-full bg-yellow-soft px-3 py-1 text-[13px] font-semibold text-ink">{t("teilBank.noAudio")}</p>
          )}
          <details>
            <summary className="cursor-pointer text-[13px] font-medium text-ink underline underline-offset-2">{t("teilBank.transcript")}</summary>
            <p lang="de" className="mt-2 whitespace-pre-line text-[13.5px] leading-[1.6] text-ink-2">
              {s.body}
            </p>
          </details>
        </>
      )}
    </div>
  );
}

function Group({ g, view, t }: { g: PreviewGroup; view: SetPageView; t: T }) {
  return (
    <Card className="flex flex-col gap-4 p-5">
      {g.stimulus ? <Stimulus s={g.stimulus} t={t} /> : null}
      <ol className="flex flex-col gap-4">
        {g.items.map((item) => (
          <li key={item.id} className={cn("flex flex-col gap-2", g.stimulus || g.items.length > 1 ? "border-t border-line pt-4 first:border-t-0 first:pt-0" : "")}>
            {item.task ? (
              <Task task={item.task} label={view.title} t={t} />
            ) : (
              <>
                {item.prompt ? (
                  <p lang="de" className="whitespace-pre-line text-[14.5px] leading-[1.6] text-ink">
                    <span className="tnum mr-2 font-bold">{item.n}.</span>
                    {item.prompt}
                  </p>
                ) : null}
                <KeyBody item={item} t={t} listening={view.listening} />
              </>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/**
 * The set as the candidate meets it, in set order: the part's German name, the set title and instruction, then each
 * text or recording with its questions, every unit filled with the key (a cyan-soft word in a gap text, the key option
 * outlined with a tick, the key letter or word on each row), writing and speaking tasks as the student sees them with
 * the grading points under them.
 */
export function TeilSetPreview({ view, t }: { view: SetPageView; t: T }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="text-[12px] font-medium uppercase tracking-[0.04em] text-muted">{t("bank.preview")}</div>
      <Card className="p-5">
        <div lang="de" className="text-[12px] font-semibold uppercase tracking-[0.04em] text-muted">
          {view.partLabel}
        </div>
        <h2 lang="de" className="mt-1 text-[18px] font-bold leading-[1.35] text-ink">
          {view.title}
        </h2>
        {view.instruction ? (
          <p lang="de" className="mt-2 whitespace-pre-line text-[14.5px] leading-[1.6] text-ink-2">
            {view.instruction}
          </p>
        ) : null}
      </Card>
      {view.groups.map((g, i) => (
        <Group key={g.stimulus?.id ?? `g${i}`} g={g} view={view} t={t} />
      ))}
    </section>
  );
}
