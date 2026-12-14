"use client";

import { ArrowDown, Clock } from "lucide-react";
import { useLocale } from "next-intl";
import type { CandidateImage, CandidateItem } from "@/lib/exam/safe";
import { isKeywordLine, listColumns, speakingCard } from "@/lib/exam/speaking-task";
import type { TaskView } from "@/lib/exam/task-prompt";
import { useT } from "@/i18n/candidate-client";
import { dirOf, isCandidateLocale } from "@/i18n/locale";
import { cn } from "@/lib/cn";
import { ExamImage } from "./ExamImage";
import { partInstructionShown } from "./part-instruction";
import { TaskPiece, TaskPromptCard, type UiText } from "./TaskPromptCard";
import { durationText } from "./TaskExpectations";

/*
 * A spoken monologue task as one white card (user 2026-12-14, after the writing page): "Your task", the task sentence
 * as the headline, the scene under it, the picture inside the card at a size that leaves the rest in view, then the
 * helping questions or topics as a compact list (two columns when they are short) under the prompt's own lead-in.
 * A prompt this card does not arrange (slides, a prompt card, a table) keeps the general task card (TaskPromptCard).
 */

// Not run through cn(): tailwind-merge does not know the text-overline size token and would drop it next to the colour.
const LABEL = "text-overline uppercase text-ex-soft";

/**
 * The pictures of a task inside its card: never wider than the card, at most 38% of the window's height (about 250px
 * on a 650px tall laptop), the whole picture shown and centred; two stand side by side.
 */
export function CardImages({ sequence, images }: { sequence: number; images: CandidateImage[] | undefined }) {
  if (!images?.length) return null;
  return (
    <figure className="mt-4 flex justify-center gap-3" data-role="task-images">
      {images.slice(0, 2).map((im) => (
        <div key={im.slot} className={cn("flex min-w-0 justify-center", images.length > 1 && "flex-1")}>
          <ExamImage sequence={sequence} image={im} className="mx-auto w-auto max-w-full max-h-[min(38dvh,440px)] object-contain" />
        </div>
      ))}
    </figure>
  );
}

/** Running text after the list (an examiner's questions, a note), quieter than the task. */
function Quiet({ views, ui }: { views: TaskView[]; ui: UiText }) {
  if (views.length === 0) return null;
  return (
    <div
      lang="de"
      className="mt-3 flex flex-col gap-2 text-ex-soft [&_[data-role=items]]:text-[15px] [&_[data-role=note]]:text-[15px] [&_[data-role=task]]:text-[15px] [&_[data-role=task]]:font-normal [&_[data-role=text]]:text-[15px]"
      data-role="task-after"
    >
      {views.map((v, i) => (
        <TaskPiece key={i} view={v} heading={null} ui={ui} />
      ))}
    </div>
  );
}

/**
 * `startCue`: the recorder is not beside the card (a narrow window stacks it under the task), so the card ends with
 * "Next: press Start speaking now below". Shown only before the recording starts and hidden from `lg` up, where the
 * stacked layout sits side by side.
 */
export function SpeakingTaskCard({ item, startCue = false }: { item: CandidateItem; startCue?: boolean }) {
  const ti = useT("examItems");
  const te = useT("teilExam");
  const tx = useT("exam");
  const uiLocale = useLocale();
  const ui: UiText = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const content = item.content.kind === "SPEAKING" ? item.content : null;
  if (!content) return null;
  const card = speakingCard(item.prompt, content.studentPoints, item.part?.instruction ?? null);
  const cue = startCue ? (
    <p {...ui} className="mt-4 flex items-center gap-2 text-[15px] font-semibold text-ex-ink lg:hidden" data-role="start-cue">
      <ArrowDown aria-hidden className="size-4 shrink-0" strokeWidth={2.75} />
      {ti("startCueBelow", { button: tx("speakingStart") })}
    </p>
  ) : null;

  if (!card) {
    // Slides, a prompt card or a table: the general task card, the part's instruction over it and the pictures first.
    const scene = item.part && partInstructionShown(item.part, item.prompt) ? item.part.instruction.trim() : null;
    return (
      <div className="flex flex-col gap-3" data-role="task-card-general">
        {scene ? (
          <p lang="de" className="whitespace-pre-line text-[17px] leading-[1.6] text-ex-ink" data-role="situation">
            {scene}
          </p>
        ) : null}
        {content.images?.length ? (
          <div className="rounded-[20px] bg-white px-4 pb-4 shadow-[0_1px_3px_#1d23291f] [&>figure]:mt-4">
            <CardImages sequence={item.sequence} images={content.images} />
          </div>
        ) : null}
        <TaskPromptCard text={item.prompt} points={content.studentPoints} />
        {cue}
      </div>
    );
  }

  const list = card.list;
  const columns = list ? listColumns(list.items) : 1;
  // Topic words ("Name? Alter? Land?") are prompts to talk about, not answers: chips with no tick or bullet.
  // Full questions ("Wo sind die Menschen?") stay a list.
  const chips = !!list?.fromPrompt && !list.ordered && list.items.every((it) => isKeywordLine(it) && it.trim().split(/\s+/u).length <= 3);
  const hasScene = card.scene.length > 0 || card.material.length > 0;
  return (
    <section lang="de" className="rounded-[20px] bg-white px-6 py-5 text-[17px] text-ex-ink shadow-[0_1px_3px_#1d23291f] max-sm:px-4 [@media(max-height:760px)]:py-4" data-role="task-card">
      <div {...ui} className={LABEL}>
        {ti("taskHeading")}
      </div>
      {card.kicker.length > 0 ? (
        <p className="mt-1 text-[15px] font-semibold text-ex-soft" data-role="kicker">
          {card.kicker.join(" ")}
        </p>
      ) : null}
      {card.title ? (
        <p className={cn("mt-1 font-exam-head font-semibold leading-[1.35] text-ex-soft", card.say ? "text-[1.05em]" : "text-[16px]")} data-role="task-title">
          {card.title}
        </p>
      ) : null}
      {card.say ? (
        // Nothing in German says what to do with the topic words: the UI language says it, with the speaking time.
        <div {...ui} className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1.5" data-role="task-say">
          <p className="font-exam-head text-[1.2em] font-semibold leading-[1.35] [@media(max-height:760px)]:text-[1.12em]">
            {ti(card.say === "introduce" ? "sayIntroduce" : "sayTopic")}
          </p>
          {content.answerSeconds > 0 ? (
            <span className="tnum inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ex-bg px-2.5 py-0.5 text-[14px] font-semibold text-ex-ink" data-role="speak-time">
              <Clock aria-hidden className="size-3.5" strokeWidth={2.5} />
              {ti("speakAbout", { time: durationText(te, content.answerSeconds) })}
            </span>
          ) : null}
        </div>
      ) : null}
      {card.headline.length > 0 ? (
        <div className="mt-1 font-exam-head text-[1.3em] font-semibold leading-[1.35] [@media(max-height:760px)]:text-[1.2em]" data-role="task">
          <p>{card.headline.map((l) => l.text).join(" ")}</p>
          {card.headline
            .filter((l) => l.example)
            .map((l, i) => (
              <p key={i} className="mt-1 font-exam-body text-[0.75em] font-normal">
                {l.example}
              </p>
            ))}
        </div>
      ) : null}
      {hasScene ? (
        <div className="mt-2 flex flex-col gap-2 leading-[1.55] [&_[data-role=situation]]:p-0 [&_[data-role=situation]]:shadow-none" data-role="scene">
          {card.scene.map((l, i) => (
            <p key={i} className="whitespace-pre-line" data-role="situation-line">
              {l}
            </p>
          ))}
          {card.material.map((v, i) => (
            <TaskPiece key={i} view={v} heading={null} ui={ui} />
          ))}
        </div>
      ) : null}
      {card.more.length > 0 ? (
        <div className="mt-2 flex flex-col gap-2" data-role="task-more">
          {card.more.map((v, i) => (
            <TaskPiece key={i} view={v} heading={null} ui={ui} />
          ))}
        </div>
      ) : null}
      <CardImages sequence={item.sequence} images={content.images} />
      {list ? (
        <div className="mt-4 [@media(max-height:760px)]:mt-3" data-role="help-list">
          {card.lead ? (
            <p className="text-[16px] font-semibold" data-role="list-lead">
              {card.lead}
            </p>
          ) : !list.fromPrompt ? (
            <p {...ui} className={LABEL} data-role="list-lead">
              {ti("coverPoints")}
            </p>
          ) : null}
          {chips ? (
            <ul role="list" className="mt-2 flex flex-wrap gap-2 text-[16px] leading-[1.4]" data-role="items" data-kind="chips">
              {list.items.map((it, i) => (
                <li key={i} className="rounded-full border border-ex-line bg-ex-bg/60 px-3.5 py-1 font-semibold">
                  {it}
                </li>
              ))}
            </ul>
          ) : (() => {
            const Tag = list.ordered ? "ol" : "ul";
            return (
              <Tag role="list" className={cn("mt-1.5 grid gap-x-6 gap-y-1 text-[16px] leading-[1.45]", columns === 2 && "sm:grid-cols-2")} data-role="items" data-columns={columns}>
                {list.items.map((it, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    {list.ordered ? (
                      <span aria-hidden className="tnum w-5 shrink-0 text-end text-ex-soft">
                        {i + 1}.
                      </span>
                    ) : (
                      <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-ex-ink/55" />
                    )}
                    <span className="min-w-0">{it}</span>
                  </li>
                ))}
              </Tag>
            );
          })()}
        </div>
      ) : null}
      <Quiet views={card.after} ui={ui} />
      {cue}
    </section>
  );
}
