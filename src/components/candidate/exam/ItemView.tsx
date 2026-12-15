"use client";

import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { CandidateItem } from "@/lib/exam/safe";
import { withPoolInstruction } from "@/lib/exam/ctest-instruction";
import { GapTable } from "@/components/gap-table";
import { hasGapLayout, splitGapLayout } from "@/lib/exam/gap-layout";
import { splitInstruction, splitPromptBlocks, splitTitle, type PromptBlock } from "@/lib/exam/prompt-instruction";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import type { ItemAnswer } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { ABOVE_FOOTER } from "@/components/visual/footer-action";
import { dialogDone } from "./answer-progress";
import { ClozeItem } from "./ClozeItem";
import { poolPlacement } from "./bank-model";
import { WordBankItem } from "./WordBankItem";
import { CURRENT_RING, OPTION_IDLE, OPTION_ON, slotTone } from "./exam-look";
import { waveWhenSettled } from "./exam-wave";
import { activeGap, clickedFor, pickForGap, type ClickedGap } from "./cloze-model";
import { ChoiceGapPill, ChoiceGapSheet } from "./GapChoices";
import { ExamImage, pictureCaption } from "./ExamImage";
import { Instruction, NO_ASSIST, radioKeys } from "./item-parts";
import { MatchingView } from "./MatchingView";
export { withMatch } from "./match-targets";
import { useChipDrag } from "./use-chip-drag";
import { UmlautBar, insertAt } from "./umlaut-bar";
import { formLayout } from "./form-layout";
import { ownInstruction, promptSaidByPart } from "./part-instruction";
import { withoutExample } from "./instruction-line";
import { PickNoteAbove } from "./pick-note";
import { statementName } from "./statement-cards";
import { WritingItem } from "./WritingTask";
export { wordCounter, WritingItem } from "./WritingTask";

/**
 * One question, drawn from what the server sent and nothing else. Every
 * renderer is controlled: the answer lives in ExamRunner, which autosaves it
 * and sends it on "save and continue".
 *
 * German content carries `lang="de"` so screen readers and hyphenation use
 * German, and the whole exam is `translate="no"`.
 */

export type ItemProps = {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  /**
   * Group view: an earlier item already showed this instruction. Honoured by TFNG, CHOICE and MATCHING only. TFNG and
   * MATCHING also leave out, on their own, a prompt their part's instruction already says in full (promptSaidByPart).
   */
  hidePrompt?: boolean;
  /**
   * TFNG on a Teil reading page whose statements are answered in the heads of the text's cards (statement-cards.ts):
   * the question pane then holds only the question and a compact list of the answers so far (StatementOverview).
   */
  answersInText?: boolean;
  /**
   * Word bank on its own page (ExamRunner `bankPage`): the reading text the gaps belong to (an advert), drawn by the
   * page so its note tools work; the bank lays it out beside its letter and its box (WordBankItem).
   */
  textPane?: ReactNode;
  /**
   * The item stands in a pane that scrolls inside a page filling the window (ExamRunner `gapPage`): a C-test's box of
   * word parts then sticks to the pane's foot, not above the window's bottom bar.
   */
  inPane?: boolean;
};

export function hasAnyAnswer(item: CandidateItem, a: ItemAnswer): boolean {
  switch (item.content.kind) {
    case "CHOICE":
      return (a.choiceIds?.length ?? 0) > 0;
    case "TFNG":
      return Object.keys(a.tfng ?? {}).length > 0;
    case "GAP":
      return Object.values(a.gaps ?? {}).some((v) => v.trim());
    case "MATCHING":
      return Object.values(a.matches ?? {}).some(Boolean);
    case "SPEAKING":
      // A dialogue counts once every turn is closed (P3.4); its turns are closed by the server, never typed here.
      if (item.content.dialog) return dialogDone(item.content.dialog, a);
      return (a.text?.trim().length ?? 0) > 0 || !!a.mediaAssetId;
    default:
      return (a.text?.trim().length ?? 0) > 0 || !!a.mediaAssetId;
  }
}

export function ItemView(props: ItemProps) {
  const { item } = props;
  switch (item.content.kind) {
    case "CHOICE":
      return <ChoiceItem {...props} />;
    case "TFNG":
      return <TfngItem {...props} />;
    case "GAP":
      return item.content.layout === "FORM" ? (
        <FormItem {...props} />
      ) : item.content.cloze ? (
        <ClozeItem {...props} />
      ) : item.content.pool && !item.content.attached ? (
        <WordBankItem {...props} />
      ) : (
        <GapItem {...props} />
      );
    case "MATCHING":
      return <MatchingItem {...props} />;
    case "SHORT_TEXT":
      return <ShortTextItem {...props} />;
    case "WRITING":
      return <WritingItem {...props} />;
    default:
      return null;
  }
}

/**
 * The one place an item's prompt is drawn. An instruction ("Ergänzen Sie ...",
 * "Lesen Sie ...") gets a short block with a left rule so it reads apart from
 * the question or sentence it belongs to; the question itself is 17px semibold.
 * `whole`: the prompt only says how to answer (true/false, matching).
 */
function Prompt({ text, id, mode = "stem" }: { text: string; id?: string; mode?: "stem" | "whole" }) {
  // A "whole" prompt can hold the question as well ("Welche Anzeige passt?"): that is set as a stem. Its worked example
  // stays off the question screen (owner 2026-12-15); the part line's "?" shows the instruction's.
  const blocks: PromptBlock[] =
    mode === "whole"
      ? splitPromptBlocks(withoutExample(text))
      : (() => {
          const { instruction, content } = splitInstruction(text, mode);
          return [...(instruction ? [{ kind: "instruction" as const, text: instruction }] : []), ...(content ? [{ kind: "question" as const, text: content }] : [])];
        })();
  return (
    <div id={id} lang="de" className="flex flex-col gap-3">
      {blocks.map((b, i) =>
        b.kind === "instruction" ? (
          <Instruction key={i} text={b.text} />
        ) : (
          <p key={i} className="whitespace-pre-line font-exam-head text-[18px] font-semibold leading-[1.4] text-ex-ink">
            {b.text}
          </p>
        ),
      )}
    </div>
  );
}

/**
 * The next set of ticked options after a click on `id`. With `pick` set, a
 * click on an unticked box does nothing once `pick` boxes are ticked (same
 * array back); unticking always works.
 */
export function toggleTick(picked: readonly string[], id: string, pick?: number): readonly string[] {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  if (pick !== undefined && picked.length >= pick) return picked;
  return [...picked, id];
}

function ChoiceItem({ item, answer, onChange, disabled, hidePrompt }: ItemProps) {
  const t = useT("exam");
  const promptId = useId();
  const [fullHint, setFullHint] = useState(false);
  const fullTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(fullTimer.current), []);
  // The page says "Choose one option" once above its questions (pick-note.ts).
  const noteAbove = useContext(PickNoteAbove);
  if (item.content.kind !== "CHOICE") return null;
  const multiple = item.content.multiple;
  const pick = multiple ? item.content.pick : undefined;
  const picked = new Set(answer.choiceIds ?? []);
  const pictured = item.content.options.some((o) => o.image);
  const short = item.content.options.length <= 4 && item.content.options.every((o) => o.text.length <= 20);
  const toggle = (id: string) => {
    if (multiple) {
      const before = answer.choiceIds ?? [];
      const next = toggleTick(before, id, pick);
      if (next === before) {
        // Full: nothing changes, the counter says so for a moment.
        setFullHint(true);
        window.clearTimeout(fullTimer.current);
        fullTimer.current = window.setTimeout(() => setFullHint(false), 1600);
        return;
      }
      onChange({ choiceIds: [...next] });
    } else onChange({ choiceIds: [id] });
  };
  return (
    <div>
      {hidePrompt ? (
        <span id={promptId} lang="de" className="sr-only">
          {item.prompt}
        </span>
      ) : (
        <>
          <Prompt text={item.prompt} id={promptId} />
          {pick !== undefined || (noteAbove && !multiple) ? null : <p className="mt-2 text-[14px] text-ex-soft">{multiple ? t("pickMany") : t("pickOne")}</p>}
        </>
      )}
      {pick !== undefined ? (
        // German exam instruction plus a live counter; never a red state, "full" only turns the count to ink and semibold.
        <p lang="de" className="mt-2 flex items-baseline gap-3 text-[14px] text-ink-2">
          <span>{`Kreuzen Sie ${pick} Antworten an.`}</span>
          <span aria-live="polite" className={cn("tnum text-[13px]", fullHint ? "font-semibold text-ink" : "text-muted")}>
            {`${picked.size}/${pick}`}
          </span>
          <span aria-live="polite" className="sr-only">
            {fullHint ? t("pickFull") : ""}
          </span>
        </p>
      ) : null}
      <div
        role={multiple ? "group" : "radiogroup"}
        aria-labelledby={promptId}
        lang="de"
        className={cn(
          "mt-4",
          pictured
            ? cn("grid max-w-[720px] gap-3", item.content.options.length === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")
            : // Short options (up to 20 letters each) side by side, longer ones stacked (2026-12-14 prototype).
              short
              ? "grid auto-cols-fr gap-2 max-sm:grid-flow-row sm:grid-flow-col"
              : "flex flex-col gap-2",
        )}
      >
        {item.content.options.map((o, i) => {
          const on = picked.has(o.id);
          if (pictured) {
            const caption = o.image ? pictureCaption(o.text) : o.text;
            return (
              <button
                key={o.id}
                type="button"
                role={multiple ? "checkbox" : "radio"}
                aria-checked={on}
                aria-label={`${String.fromCharCode(65 + i)}: ${o.image?.alt ?? caption ?? o.text}`}
                data-demo-option={o.id}
                disabled={disabled}
                onClick={() => toggle(o.id)}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-[16px] border p-2 text-start text-[16px] transition-shadow",
                  // The picked picture option is ink with white text like every pick (user 2026-12-15).
                  on ? "border-ex-ink bg-ex-ink text-white shadow-[0_0_0_2px_var(--color-ex-ink)]" : "border-[#bfb490] bg-white text-ex-ink hover:border-ex-ink",
                )}
              >
                {o.image ? <ExamImage sequence={item.sequence} image={o.image} /> : null}
                <span className="flex items-start gap-2 px-1 pb-1">
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center font-exam-head text-[13px] font-semibold",
                      multiple ? "rounded-[5px]" : "rounded-full",
                      on ? "border border-white bg-ex-ink text-white" : "border border-[#bfb490] text-ex-soft",
                    )}
                  >
                    {on ? <Check className="size-3.5" strokeWidth={3} /> : String.fromCharCode(65 + i)}
                  </span>
                  {caption ? <span lang="de">{caption}</span> : null}
                </span>
              </button>
            );
          }
          // A white pill; the picked one filled with ink and a check (2026-12-14 look). The letter stays for reference.
          return (
            <button
              key={o.id}
              type="button"
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              data-demo-option={o.id}
              disabled={disabled}
              onClick={() => toggle(o.id)}
              className={cn(
                "flex min-h-[42px] w-full min-w-0 items-center gap-2.5 rounded-[12px] border px-4 py-[7px] text-start text-[16px] leading-[1.35] transition-colors disabled:cursor-not-allowed",
                on ? OPTION_ON : OPTION_IDLE,
              )}
            >
              <span aria-hidden className={cn("shrink-0 font-exam-head text-[14px] font-semibold", on ? "text-white/75" : "text-ex-soft")}>
                {String.fromCharCode(65 + i)}
              </span>
              <span lang="de" className="min-w-0 flex-1">
                {o.text}
              </span>
              {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * True / false / not given. The buttons carry the German words of the
 * instruction ("Richtig", "Falsch", "Nicht im Text", or "Ja", "Nein", "Text
 * sagt dazu nichts" for Ja/Nein items), the exam's language;
 * bare letters confused students (school feedback 2026-10-16).
 *
 * Each statement is a numbered row (2026-12-14 look): yellow until answered,
 * then blue; the statement on the start side and the words as pill buttons on
 * the end side (under it when the row is narrow), the picked one ink-filled.
 * The full words stay (not the prototype's "R / F / NiT"): bare letters
 * confused students (school feedback 2026-10-16).
 */
function TfngItem({ item, answer, onChange, disabled, hidePrompt, answersInText }: ItemProps) {
  const t = useT("exam");
  const uid = useId();
  if (item.content.kind !== "TFNG") return null;
  if (answersInText) return <StatementOverview item={item} answer={answer} />;
  const values = tfngChoices({ twoWay: item.content.twoWay, wording: item.content.wording });
  const noPrompt = hidePrompt || promptSaidByPart(item);
  return (
    <div>
      {noPrompt ? null : <Prompt text={item.prompt} mode="whole" />}
      <p className={cn("text-[14px] text-ex-soft", noPrompt ? "mt-1" : "mt-3")}>{t("tfngCue")}</p>
      <ol data-tfng-list="" className="mt-2 flex flex-col gap-2.5">
        {item.content.statements.map((s, n) => {
          const picked = answer.tfng?.[s.id];
          const textId = `${uid}-s${n}`;
          // The row is the statement's own box: yellow until answered, blue once (never right or wrong); the number chip and
          // the words stay white, the picked word is ink (user 2026-12-15).
          return (
            <li key={s.id} lang="de" className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[14px] border py-2.5 pe-3 ps-4", slotTone(!!picked))}>
              <span className="flex min-w-[12rem] flex-1 items-baseline gap-2">
                <span aria-hidden className="tnum inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-ex-ink/30 bg-white font-exam-head text-[14px] font-semibold text-ex-ink">
                  {n + 1}
                </span>
                <p id={textId} lang="de" className="text-[16px] leading-[1.45] text-ex-ink">
                  {s.text}
                </p>
              </span>
              <div role="radiogroup" aria-labelledby={textId} className="flex shrink-0 flex-wrap gap-1.5">
                {values.map(([v, label], i) => {
                  const on = picked === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      lang="de"
                      tabIndex={on || (!picked && i === 0) ? 0 : -1}
                      disabled={disabled}
                      onKeyDown={radioKeys}
                      onClick={() => onChange({ tfng: { ...(answer.tfng ?? {}), [s.id]: v } })}
                      data-demo-option={`${s.id}:${v}`}
                      className={cn(
                        "flex min-h-[38px] min-w-[3.25rem] items-center justify-center rounded-[10px] border px-3 py-1 text-center font-exam-head text-[15px] font-semibold leading-tight disabled:cursor-not-allowed",
                        on ? OPTION_ON : OPTION_IDLE,
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}


/**
 * The slim question column of a text whose statements are answered in its cards (user 2026-12-14, "answer where you
 * read"): the question in German ("Ist die Person für ein Verbot?"), one line saying where to answer, and one compact
 * row per statement ("1 Karin · Ja") whose number chip is yellow while open and blue once answered. A row brings its
 * card to the top of the text pane and puts the focus on its buttons; the answers are given in the cards only.
 */
function StatementOverview({ item, answer }: { item: CandidateItem; answer: ItemProps["answer"] }) {
  const ti = useT("examItems");
  if (item.content.kind !== "TFNG") return null;
  const labels = Object.fromEntries(tfngChoices({ twoWay: item.content.twoWay, wording: item.content.wording }));
  const go = (id: string) => {
    const card = document.querySelector<HTMLElement>(`[data-role="text-scroll"] [data-statement-card="${CSS.escape(id)}"]`);
    const scroller = card?.closest<HTMLElement>('[data-role="text-scroll"]');
    if (!card || !scroller) return;
    const toolbar = scroller.querySelector<HTMLElement>('[data-role="pane-toolbar"]')?.offsetHeight ?? 0;
    const top = scroller.scrollTop + card.getBoundingClientRect().top - scroller.getBoundingClientRect().top - toolbar - 12;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Only the text pane scrolls (never scrollIntoView: that would move the page as well).
    scroller.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
    // The card waves once it is in view (a click on a statement row is a jump to its question, like the card row's).
    waveWhenSettled(card, scroller, smooth && Math.abs(Math.max(0, top) - scroller.scrollTop) > 2);
    const radios = [...card.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
    (radios.find((r) => r.getAttribute("aria-checked") === "true") ?? radios[0])?.focus({ preventScroll: true });
  };
  return (
    <div data-role="statement-overview">
      {item.prompt.trim() ? (
        <p lang="de" className="font-exam-head text-[18px] font-semibold leading-[1.35] text-ex-ink">
          {item.prompt}
        </p>
      ) : null}
      <p className="mt-1 text-[14px] text-ex-soft">{ti("cardAnswerHint")}</p>
      <ol className="mt-3 flex flex-col gap-1.5">
        {item.content.statements.map((s, n) => {
          const picked = answer.tfng?.[s.id];
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => go(s.id)}
                data-statement-row={s.id}
                className={cn(
                  "flex min-h-[40px] w-full items-center gap-2.5 rounded-[12px] border px-2.5 py-1.5 text-start text-[16px] text-ex-ink hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal",
                  slotTone(!!picked),
                )}
              >
                <span aria-hidden className="tnum inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-ex-ink/30 bg-white font-exam-head text-[14px] font-semibold">
                  {n + 1}
                </span>
                <span lang="de" className="min-w-0 flex-1 truncate">
                  {statementName(s.text)}
                  {picked ? (
                    <>
                      <span aria-hidden className="px-1.5 text-ex-soft">
                        ·
                      </span>
                      <span className="font-semibold">{labels[picked]}</span>
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export { poolPlacement } from "./bank-model";

function GapItem({ item, answer, onChange, disabled, inPane = false }: ItemProps) {
  const t = useT("exam");
  const ti = useT("examItems");
  const lastFocused = useRef<{ id: string; el: HTMLInputElement } | null>(null);
  const layoutId = useId();
  const [selected, setSelected] = useState<string | null>(null);
  // The gap answered from a few words that the student made current (this question only); else the first empty one.
  const [clickedChoice, setClickedChoice] = useState<ClickedGap>(null);
  const { drag, onPointerDown, isDragClick } = useChipDrag<number>({
    dropAt: (x, y) => (document.elementFromPoint(x, y)?.closest("[data-gap-slot]") as HTMLElement | null)?.dataset.gapSlot ?? null,
    onDrop: (idx, gapId) => place(idx, gapId),
    disabled: !!disabled,
  });
  if (item.content.kind !== "GAP") return null;
  // C-test: word parts (attached to the stems); word bank: whole words in slots without stems.
  const pool = item.content.pool ?? null;
  const wordBank = !!pool && !item.content.attached;
  const open = !!item.content.open;
  const placement = pool ? poolPlacement(pool, item.content.gaps.map((g) => g.id), answer.gaps) : null;
  const gaps = new Map(item.content.gaps.map((g) => [g.id, g]));
  // The stored C-test instruction asks to type letters; with the pool the student drags parts instead.
  // A word bank carries its own instruction.
  const prompt = pool && !wordBank ? withPoolInstruction(item.prompt) : item.prompt;
  const split = splitInstruction(prompt, "stem");
  const lead = split.content;
  const instruction = ownInstruction(item, split.instruction);
  // A word-bank or open text has a German title as its second paragraph: it heads the text, it is not its first line.
  const { title, text: passage } = wordBank || open ? splitTitle(lead) : { title: null, text: lead };
  const parts = passage.split(/(\{\{[A-Za-z0-9_-]+\}\})/g);
  const set = (id: string, value: string) => onChange({ gaps: { ...(answer.gaps ?? {}), [id]: value } });
  // Going back to "Seçin" removes the gap's answer instead of storing "".
  const pick = (id: string, value: string) => {
    if (value) return set(id, value);
    const rest = { ...(answer.gaps ?? {}) };
    delete rest[id];
    onChange({ gaps: rest });
  };
  // Pool mode: a chip lands in a gap by drag or click and goes back by clicking the gap.
  const slotIds = item.content.gaps.filter((g) => !g.choices).map((g) => g.id);
  const filled = (id: string) => !!answer.gaps?.[id]?.trim();
  const place = (idx: number, gapId: string) => {
    if (!pool || disabled) return;
    set(gapId, pool[idx]);
    setSelected(null);
  };
  const clickChip = (idx: number) => {
    const target = selected ?? slotIds.find((id) => !filled(id));
    if (target) place(idx, target);
  };
  const clickSlot = (id: string) => {
    if (disabled) return;
    if (filled(id)) {
      pick(id, "");
      setSelected(null);
    } else setSelected(selected === id ? null : id);
  };
  const slotWidth = `${Math.max(4, ...(pool ?? []).map((c) => c.length)) + (wordBank ? 3 : 2)}ch`;
  const typed = !pool && item.content.gaps.some((g) => !g.choices);
  const attached = !!item.content.attached;
  const marker = (part: string | undefined) => part?.match(/^\{\{([A-Za-z0-9_-]+)\}\}$/) ?? null;
  // "Boşluk 1", "Boşluk 2" in the order the gaps appear in the text.
  const gapNo = new Map(parts.flatMap((p) => marker(p)?.[1] ?? []).map((id, i) => [id, i + 1]));
  const gapLabel = (id: string) => ti("gapLabel", { n: gapNo.get(id) ?? 0 });
  // Gaps answered from a few words (no drop-down, user 2026-12-14): a pill in the text and their words under it.
  const choiceOrder = [...gapNo.keys()].filter((id) => !!gaps.get(id)?.choices);
  const currentChoice = activeGap(choiceOrder, answer.gaps, clickedFor(clickedChoice, item.sequence));
  const pickChoice = (gapId: string, word: string) => {
    if (disabled) return;
    const after = pickForGap(choiceOrder, answer.gaps, gapId, word);
    onChange({ gaps: after.gaps });
    if (after.next !== null) setClickedChoice({ sequence: item.sequence, gapId: after.next });
  };
  const choicePill = (id: string, key: string | number) => (
    <ChoiceGapPill
      key={key}
      number={gapNo.get(id) ?? 0}
      value={answer.gaps?.[id] ?? ""}
      current={choiceOrder.length > 1 && id === currentChoice}
      label={gapLabel(id)}
      emptyLabel={ti("gapEmpty")}
      disabled={disabled}
      onClick={() => setClickedChoice({ sequence: item.sequence, gapId: id })}
      onClear={() => pick(id, "")}
      clearLabel={`${gapLabel(id)}: ${ti("matchClear")}`}
    />
  );
  const choiceSheet = (
    <ChoiceGapSheet
      idPrefix={layoutId}
      rows={choiceOrder.map((id) => ({ id, number: gapNo.get(id) ?? 0, label: gapLabel(id), choices: gaps.get(id)?.choices ?? [] }))}
      values={answer.gaps}
      current={currentChoice}
      disabled={disabled}
      onPick={pickChoice}
      onCurrent={(id) => setClickedChoice({ sequence: item.sequence, gapId: id })}
    />
  );
  // C-test: the word stem right before a gap is drawn together with its input,
  // so the two read as one word and never break across lines.
  const stemOf = (i: number): string => {
    if (!attached || i === 0 || marker(parts[i - 1])) return "";
    return parts[i - 1].match(/[\p{L}\p{N}]+$/u)?.[0] ?? "";
  };
  // A typed prompt with a table or a form (label lines) is laid out as one; any other prompt keeps the prose path below.
  if (typed && !pool && !attached && !open && hasGapLayout(passage)) {
    const typedInput = (id: string, labelledBy: string | undefined) => {
      const gap = gaps.get(id);
      if (!gap) return <span key={id}>____</span>;
      const value = answer.gaps?.[id] ?? "";
      // Several inputs can share a row label and column header, so each also names itself ("Boşluk 2").
      const ownId = `${layoutId}-g-${id}`;
      const label = labelledBy ? { "aria-labelledby": `${labelledBy} ${ownId}` } : { "aria-label": gapLabel(id) };
      const own = labelledBy ? (
        <span key={`${id}-label`} id={ownId} className="sr-only">
          {gapLabel(id)}
        </span>
      ) : null;
      const control = gap.choices ? (
        choicePill(id, id)
      ) : (
        <input
          key={id}
          value={value}
          disabled={disabled}
          {...label}
          onFocus={(e) => (lastFocused.current = { id, el: e.currentTarget })}
          onChange={(e) => set(id, e.target.value)}
          size={Math.max(8, value.length + 2)}
          className={cn("mx-1 h-9 rounded-[10px] border px-2.5 text-[16px] font-semibold text-ex-ink", slotTone(!!value.trim()))}
          {...NO_ASSIST}
        />
      );
      return own ? [own, control] : control;
    };
    const inline = (text: string, labelledBy?: string) =>
      text.split(/(\{\{[A-Za-z0-9_-]+\}\})/g).map((part, i) => {
        const m = marker(part);
        return m ? typedInput(m[1], labelledBy) : part ? <span key={i}>{part}</span> : null;
      });
    const rid = (kind: string, r: number, c = 0) => `${layoutId}-${kind}-${r}-${c}`;
    return (
      <div>
        {instruction ? (
          <div lang="de" className="mb-4">
            <Instruction text={instruction} />
          </div>
        ) : null}
        <div lang="de" className="flex flex-col gap-4 text-[17px] leading-[2.1] text-ink">
          {splitGapLayout(passage).map((b, bi) => {
            if (b.kind === "prose") {
              return (
                <p key={bi} className="whitespace-pre-line font-semibold">
                  {inline(b.text)}
                </p>
              );
            }
            if (b.kind === "form") {
              return (
                <div key={bi} className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-[14px] border border-line bg-surface px-4 py-3">
                  {b.rows.map((row, ri) => (
                    <div key={ri} className="contents">
                      <span id={rid(`f${bi}`, ri)} className="text-[16px] font-semibold leading-[1.4]">
                        {row.label}
                      </span>
                      <span className="text-[16px] leading-[1.4]">{inline(row.rest, rid(`f${bi}`, ri))}</span>
                    </div>
                  ))}
                </div>
              );
            }
            return (
              <GapTable
                key={bi}
                header={b.header}
                rows={b.rows}
                idPrefix={`${layoutId}-t${bi}`}
                renderCell={(c) => inline(c.text, c.labelledBy)}
              />
            );
          })}
        </div>
        {choiceSheet}
      </div>
    );
  }
  return (
    <div>
      {instruction ? (
        <div lang="de" className="mb-4">
          <Instruction text={instruction} />
        </div>
      ) : null}
      {title ? (
        <h3 lang="de" className="mb-2 text-[20px] font-semibold leading-[1.3] text-ink">
          {title}
        </h3>
      ) : null}
      {/* A C-test or open passage is long running text, so it is regular; a single sentence is the question and gets the stem weight. */}
      <p lang="de" className={cn("whitespace-pre-line text-[17px] leading-[2.1] text-ink", attached || open ? "font-normal" : "font-semibold")}>
        {parts.map((part, i) => {
          const m = marker(part);
          if (!m) {
            const nextStem = marker(parts[i + 1]) ? stemOf(i + 1) : "";
            return <span key={i}>{nextStem ? part.slice(0, part.length - nextStem.length) : part}</span>;
          }
          const gap = gaps.get(m[1]);
          if (!gap) return <span key={i}>____</span>;
          const value = answer.gaps?.[gap.id] ?? "";
          if (pool && !gap.choices) {
            const stem = stemOf(i);
            const isSelected = selected === gap.id && !value;
            return (
              <span key={i} className="whitespace-nowrap">
                {stem}
                <button
                  type="button"
                  lang="de"
                  disabled={disabled}
                  aria-label={`${gapLabel(gap.id)}: ${value || ti("gapEmpty")}`}
                  aria-pressed={isSelected}
                  data-gap-slot={gap.id}
                  onClick={() => clickSlot(gap.id)}
                  // Same width for every slot of the item (longest chip), so the size says nothing about the part.
                  style={{ minWidth: slotWidth }}
                  className={cn(
                    "ms-0 me-0.5 inline-flex h-8 items-center rounded-[6px] border align-middle text-[16px] leading-none text-ink",
                    wordBank ? "mx-0.5 justify-center px-2" : "justify-start px-0.5",
                    slotTone(!!value),
                    // The slot a word goes to next: the ink ring of the current answer (colour rule, user 2026-12-14).
                    (isSelected || drag?.over === gap.id) && CURRENT_RING,
                  )}
                >
                  {value || (wordBank ? <span className="tnum text-[13px] text-muted">{gapNo.get(gap.id)}</span> : null)}
                </button>
              </span>
            );
          }
          if (attached && !gap.choices) {
            const stem = stemOf(i);
            return (
              <span key={i} className="whitespace-nowrap">
                {stem}
                <input
                  value={value}
                  disabled={disabled}
                  aria-label={gapLabel(gap.id)}
                  onFocus={(e) => (lastFocused.current = { id: gap.id, el: e.currentTarget })}
                  onChange={(e) => set(gap.id, e.target.value)}
                  // The missing part is as long as the stem or one letter longer.
                  size={Math.max(stem.length + 1, value.length + 1, 2)}
                  className={cn("ms-0 me-0.5 h-8 rounded-[8px] border px-1 text-[16px] font-semibold text-ex-ink", slotTone(!!value.trim()))}
                  {...NO_ASSIST}
                />
              </span>
            );
          }
          return gap.choices ? (
            choicePill(gap.id, i)
          ) : (
            <input
              key={i}
              value={value}
              disabled={disabled}
              aria-label={gapLabel(gap.id)}
              onFocus={(e) => (lastFocused.current = { id: gap.id, el: e.currentTarget })}
              onChange={(e) => set(gap.id, e.target.value)}
              // Open cloze: one width for every gap, so the size says nothing about the word (the key never reaches the browser).
              size={open ? Math.max(10, value.length + 2) : Math.max(8, value.length + 2)}
              className={cn("mx-1 h-9 rounded-[10px] border px-2.5 text-[16px] font-semibold text-ex-ink", slotTone(!!value.trim()))}
              {...NO_ASSIST}
            />
          );
        })}
      </p>
      {choiceSheet}
      {pool && placement ? (
        // Stays just above the fixed bottom bar (and above a notice over it), so the parts are in reach while the text scrolls.
        // Capped at about a third of the window (scrolls inside), so the text keeps most of the screen.
        <div
          style={{ bottom: inPane ? 0 : ABOVE_FOOTER }}
          className="sticky z-10 mt-4 max-h-[32dvh] overflow-y-auto overscroll-contain rounded-[14px] border border-ex-line bg-white px-3 pb-2.5 pt-2 shadow-[0_1px_3px_#1d23291f]"
          data-role="gap-pool"
        >
          {/* The one line that says what to do, right above the words (colour rule, user 2026-12-14). */}
          <p className="mb-2 text-[14px] text-ex-soft" data-role="gap-pool-cue">
            {t("gapCue")}
          </p>
          <div role="group" aria-label={ti(wordBank ? "wordPool" : "ctestPool")}>
            {/* The chips are German, so left to right even on an Arabic page; the group's label stays in the interface language. */}
            <div lang="de" className="flex flex-wrap gap-1.5">
              {pool.map((chip, idx) =>
                placement.used.has(idx) ? null : (
                  <button
                    key={idx}
                    type="button"
                    lang="de"
                    disabled={disabled}
                    onPointerDown={(e) => onPointerDown(e, idx)}
                    onClick={() => {
                      if (!isDragClick()) clickChip(idx);
                    }}
                    className={cn(
                      "h-8 min-w-8 cursor-grab touch-none select-none rounded-[10px] border border-[#bfb490] bg-white px-2.5 text-[15px] font-semibold text-ex-ink hover:border-ex-ink",
                      wordBank && "h-9 px-3 text-[16px]",
                      drag?.key === idx && "opacity-40",
                    )}
                  >
                    {chip}
                  </button>
                ),
              )}
            </div>
          </div>
          {drag && pool ? (
            <div
              aria-hidden
              lang="de"
              style={{ left: drag.x, top: drag.y }}
              className="pointer-events-none fixed z-50 flex h-9 -translate-x-1/2 -translate-y-1/2 items-center rounded-[8px] border border-ex-ink bg-white px-3 text-[16px] text-ex-ink shadow-lg"
            >
              {pool[drag.key]}
            </div>
          ) : null}
        </div>
      ) : null}
      {typed ? (
        <UmlautBar
          onInsert={(ch) => {
            const f = lastFocused.current;
            if (!f) return;
            set(f.id, insertAt(f.el, ch, answer.gaps?.[f.id] ?? ""));
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * A form (Teil format FORM, A1 Schreiben 1): the prompt's first paragraph as the instruction, then the form the way a
 * printed one looks, in one card: every line in its order, a line with a marker as a labelled row with one typed field
 * per marker, any other line as a read-only row in the same label and value columns, its tick boxes drawn as read-only
 * checkboxes (see formLayout). The info card the candidate copies from is the item's text, in
 * the reading pane beside it. Typed like any gap: no spell check, the umlaut bar underneath.
 */
function FormItem({ item, answer, onChange, disabled }: ItemProps) {
  const te = useT("teilExam");
  const uid = useId();
  const lastFocused = useRef<{ id: string; el: HTMLInputElement } | null>(null);
  if (item.content.kind !== "GAP") return null;
  const known = new Set(item.content.gaps.map((g) => g.id));
  const { instruction, rows } = formLayout(item.prompt);
  // The lines above the first labelled row (site, name, form title) are the form's own header, set in bold.
  const firstLabelled = rows.findIndex((r) => r.kind === "field" || (r.kind === "given" && r.label !== ""));
  const headerEnd = firstLabelled < 0 ? 0 : firstLabelled;
  const set = (id: string, value: string) => onChange({ gaps: { ...(answer.gaps ?? {}), [id]: value } });
  return (
    <div>
      {instruction ? (
        <div lang="de" className="mb-4">
          <Instruction text={instruction} />
        </div>
      ) : null}
      <div
        role="group"
        aria-label={te("formLabel")}
        lang="de"
        className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] items-center gap-x-4 gap-y-3 rounded-[14px] border border-line bg-surface px-5 py-4"
        data-layout="form"
      >
        {rows.map((row, ri) => {
          if (row.kind === "break") return <div key={ri} aria-hidden className="col-span-2 h-1" />;
          if (row.kind === "given") {
            return row.label ? (
              <div key={ri} className="contents">
                <span className="text-[16px] font-semibold leading-[1.4] text-ink">{row.label}</span>
                <span className="min-w-0 text-[16px] leading-[1.4] text-ink">{withBoxes(row.text)}</span>
              </div>
            ) : (
              <p key={ri} data-row={ri < headerEnd ? "header" : undefined} className={`col-span-2 text-[16px] leading-[1.5] text-ink${ri < headerEnd ? " font-semibold" : ""}`}>
                {withBoxes(row.text)}
              </p>
            );
          }
          const labelId = `${uid}-l${ri}`;
          return (
            <div key={ri} className="contents">
              <span id={labelId} className="text-[16px] font-semibold leading-[1.4] text-ink">
                {row.label}
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-[16px] text-ink">
                {row.pieces.map((p, pi) =>
                  p.kind === "text" ? (
                    <span key={pi}>{withBoxes(p.text)}</span>
                  ) : known.has(p.id) ? (
                    <input
                      key={pi}
                      value={answer.gaps?.[p.id] ?? ""}
                      disabled={disabled}
                      {...(row.label ? { "aria-labelledby": labelId } : { "aria-label": te("formLabel") })}
                      onFocus={(e) => (lastFocused.current = { id: p.id, el: e.currentTarget })}
                      onChange={(e) => set(p.id, e.target.value)}
                      className={cn("h-10 min-w-0 flex-1 basis-40 rounded-[10px] border px-3 text-[16px] text-ex-ink", slotTone(!!answer.gaps?.[p.id]?.trim()))}
                      {...NO_ASSIST}
                    />
                  ) : (
                    <span key={pi}>____</span>
                  ),
                )}
              </span>
            </div>
          );
        })}
      </div>
      <UmlautBar
        onInsert={(ch) => {
          const f = lastFocused.current;
          if (!f) return;
          set(f.id, insertAt(f.el, ch, answer.gaps?.[f.id] ?? ""));
        }}
      />
    </div>
  );
}

/** A printed form's tick boxes (☐, ☑, ☒) drawn as read-only checkboxes; the rest of the text as it is. */
function withBoxes(text: string) {
  const parts = text.split(/([☐☑☒])/);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    part === "☐" || part === "☑" || part === "☒" ? (
      <span
        key={i}
        role="checkbox"
        aria-checked={part !== "☐"}
        aria-disabled="true"
        data-box={part === "☐" ? "empty" : "ticked"}
        className="mx-0.5 inline-flex h-[1.05em] w-[1.05em] items-center justify-center rounded-[3px] border border-ink-2 align-[-0.15em] text-[0.8em] leading-none text-ink"
      >
        {part === "☐" ? "" : "✓"}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * Matching and text insertion: see MatchingView. The prompt is drawn here, where Prompt lives. A prompt the part's
 * instruction already says in full is left out; the note on how to pick, under it, stays.
 */
function MatchingItem({ item, answer, onChange, disabled, hidePrompt }: ItemProps) {
  return (
    <MatchingView
      item={item}
      answer={answer}
      onChange={onChange}
      disabled={disabled}
      hidePrompt={hidePrompt}
      prompt={promptSaidByPart(item) ? null : <Prompt text={item.prompt} mode="whole" />}
    />
  );
}

function ShortTextItem({ item, answer, onChange, disabled }: ItemProps) {
  const t = useT("exam");
  const ref = useRef<HTMLInputElement | null>(null);
  const promptId = useId();
  if (item.content.kind !== "SHORT_TEXT") return null;
  return (
    <div>
      <Prompt text={item.prompt} id={promptId} />
      <input
        ref={ref}
        lang="de"
        aria-labelledby={promptId}
        value={answer.text ?? ""}
        maxLength={item.content.maxChars}
        disabled={disabled}
        placeholder={t("shortPlaceholder")}
        onChange={(e) => onChange({ text: e.target.value })}
        className={cn("mt-4 h-12 w-full rounded-[10px] border px-4 text-[16px] text-ex-ink", slotTone(!!answer.text?.trim()))}
        {...NO_ASSIST}
      />
      <UmlautBar onInsert={(ch) => onChange({ text: insertAt(ref.current, ch, answer.text ?? "") })} />
    </div>
  );
}

