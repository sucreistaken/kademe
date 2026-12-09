"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImagePlus, X } from "lucide-react";
import { saveTeilSetEditAction } from "@/app/(manager)/exam/bank/teil-edit-actions";
import { PassageBody } from "@/components/candidate/exam/PassageBody";
import { Button, DisabledReason } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMT } from "@/i18n/manager-client";
import { cn } from "@/lib/cn";
import { cardHeadings, editProblems, EDIT_LIMITS, unchanged, type EditDraft, type EditProblem, type StimulusImage } from "@/lib/exam/teil/edit";
import type { ItemContent, ItemKey } from "@/lib/exam/types";
import {
  choiceKey,
  clozeAnswer,
  clozeAnswerIndex,
  clozeChoiceText,
  draftOf,
  draftSet,
  gapAccepted,
  groupsOf,
  itemFields,
  joinBar,
  matchKey,
  placeKey,
  problemLine,
  problemsByPlace,
  rowText,
  shortAccepted,
  spareWord,
  tfngKey,
  tfngOptions,
  withCard,
  type EditorProps,
  type PictureView,
} from "./model";

const FIELD = "h-11 bg-surface text-[15px]";
const LABEL = "mb-1.5 block text-[14px] font-semibold text-ink";
const SMALL =
  "inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[13.5px] font-medium text-ink hover:bg-canvas disabled:cursor-not-allowed disabled:text-muted";
const SEG =
  "inline-flex min-h-10 cursor-pointer items-center rounded-[10px] border px-3 text-[13.5px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";
const segClass = (on: boolean) => cn(SEG, on ? "border-accent bg-accent-soft font-semibold text-ink" : "border-line bg-surface text-ink-2 hover:bg-canvas");

type Lines = (at: string) => string[];

/** The problems filed at one place, as the owner reads them, right under the field. */
function Problems({ lines, id }: { lines: string[]; id?: string }) {
  if (!lines.length) return null;
  return (
    <ul id={id} role="alert" className="mt-2 flex flex-col gap-1 rounded-[10px] bg-yellow-soft px-3 py-2 text-[13px] text-ink">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

function Img({ url, alt, className }: { url: string | undefined; alt: string; className: string }) {
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL
  return <img src={url} alt={alt} loading="lazy" className={className} />;
}

/**
 * The Teil set editor (spec 2026-12-10-teil-set-editor): the instruction, every text with its pictures and a live
 * preview drawn by the candidate's own passage renderer, every question's texts and key. Checked as the owner types
 * with the import's rules (`editProblems`); the footer's one button saves the draft as the next version, or waits with
 * the first problem in words.
 */
export function TeilSetEditor(props: EditorProps) {
  const { base } = props;
  const t = useMT("teilEditor");
  const bank = useMT("bankTools");
  const router = useRouter();
  const [draft, setDraft] = useState<EditDraft>(() => draftOf(base));
  const [pictures, setPictures] = useState<Record<string, PictureView>>(() => Object.fromEntries(Object.entries(props.pictures).map(([k, url]) => [k, { url }])));
  const [serverProblems, setServerProblems] = useState<EditProblem[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const uploaded = useMemo(() => new Set(Object.entries(pictures).flatMap(([k, p]) => (p.token ? [k] : []))), [pictures]);
  const edited = useMemo(() => draftSet(base, draft), [base, draft]);
  const live = useMemo(() => editProblems(base, edited, { newPictures: uploaded }), [base, edited, uploaded]);
  const problems = serverProblems ?? live;
  const byPlace = useMemo(() => problemsByPlace(problems), [problems]);
  const tr = (key: string, values?: Record<string, string | number>) => t(key as never, values as never);
  const br = (key: string, values?: Record<string, string | number>) => bank(key as never, values as never);
  const lines: Lines = (at) => (byPlace.get(at) ?? []).map((p) => problemLine(tr, br, p));
  const dirty = !unchanged(base, edited);

  const change = (update: (d: EditDraft) => EditDraft) => {
    setServerProblems(null);
    setMessage(null);
    setDraft(update);
  };
  const changeStimulus = (i: number, patch: Partial<EditDraft["stimuli"][number]>) =>
    change((d) => ({ ...d, stimuli: d.stimuli.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const changeItem = (i: number, patch: (it: EditDraft["items"][number]) => Partial<EditDraft["items"][number]>) =>
    change((d) => ({ ...d, items: d.items.map((it, k) => (k === i ? { ...it, ...patch(it) } : it)) }));

  function save() {
    setMessage(null);
    startSaving(async () => {
      try {
        const tokens = Object.fromEntries(Object.entries(pictures).flatMap(([k, p]) => (p.token ? [[k, p.token]] : [])));
        const res = await saveTeilSetEditAction({ setId: base.id, draft, pictures: tokens });
        if (res.ok) {
          router.push(`/exam/bank/teil/${res.setId}?done=edited`);
          return;
        }
        if (res.code === "REFUSED") {
          setServerProblems(res.problems);
          setMessage(t("refused"));
        } else if (res.code === "NO_CHANGE") setMessage(t("noChange"));
        else if (res.code === "STALE" || res.code === "NOT_NEWEST") setMessage(t("errorStale"));
        else setMessage(t("saveFailed", { reason: res.code }));
      } catch {
        setMessage(t("saveFailed", { reason: "network" }));
      }
    });
  }

  const waitReason = problems.length ? `${t("fixFirst", { n: problems.length })}. ${problemLine(tr, br, problems[0])}` : !dirty ? t("noChange") : null;
  const setLines = lines("set");

  return (
    <main className="mx-auto max-w-[1360px] px-4 pt-6 sm:px-6 sm:pt-8">
      <Link href={props.backHref} className="text-[13px] text-muted hover:text-ink">
        {t("back")}
      </Link>
      <h1 className="mt-2 text-headline text-ink">
        {t("pageTitle")}: <span lang="de">{props.heading}</span>
      </h1>
      <p className="mt-1 text-[13px] text-muted">{props.sub}</p>
      <div className="mt-4 flex flex-col gap-1.5 rounded-[14px] bg-canvas px-4 py-3 text-[13.5px] leading-[1.55] text-ink-2">
        <p>{t("liveNote")}</p>
        <p>{t("lockedNote")}</p>
      </div>

      <Card className="mt-6 flex flex-col gap-2 p-5">
        <div lang="de" className="text-[12px] font-semibold uppercase tracking-[0.04em] text-muted">
          {props.title}
        </div>
        <label htmlFor="te-instruction" className={LABEL}>
          {t("instruction")}
        </label>
        <Textarea
          id="te-instruction"
          lang="de"
          rows={3}
          maxLength={EDIT_LIMITS.instruction}
          value={draft.instruction}
          onChange={(e) => change((d) => ({ ...d, instruction: e.target.value }))}
          className="bg-surface text-[15px]"
        />
        {setLines.length ? (
          <div>
            <div className="mt-2 text-[12.5px] font-semibold text-ink">{t("setProblems")}</div>
            <Problems lines={setLines} />
          </div>
        ) : null}
      </Card>

      <div className="mt-6 flex flex-col gap-6">
        {groupsOf(base).map((g, gi) => (
          <Card key={`g${gi}`} className="flex flex-col gap-6 p-5">
            {g.stimulus !== null && g.again ? (
              <div lang="de" className="text-[12px] uppercase tracking-[0.04em] text-muted">
                {draft.stimuli[g.stimulus].title}
              </div>
            ) : g.stimulus !== null ? (
              <StimulusFields
                index={g.stimulus}
                props={props}
                draft={draft}
                pictures={pictures}
                lines={lines}
                onChange={changeStimulus}
                onPicture={(key, view) => setPictures((p) => ({ ...p, [key]: view }))}
              />
            ) : null}
            {g.items.map((i) => (
              <ItemFieldsView key={base.items[i].id} index={i} props={props} draft={draft} pictures={pictures} lines={lines} onChange={changeItem} />
            ))}
          </Card>
        ))}
      </div>

      {/* The one decision sticks to the bottom of the column, as the guided flows' footer does (step-footer.tsx). */}
      <div className="sticky bottom-0 z-20 mt-6 border-t border-line bg-paper/95 backdrop-blur">
        <div className="flex flex-wrap items-center justify-end gap-3 py-3">
          <div className="mr-auto flex max-w-[760px] flex-col gap-0.5">
            {message ? (
              <p role="status" className="text-[13.5px] font-medium text-ink">
                {message}
              </p>
            ) : null}
            {waitReason ? <DisabledReason id="te-save-why">{waitReason}</DisabledReason> : null}
          </div>
          <Link href={props.backHref} className={SMALL}>
            {t("cancel")}
          </Link>
          <Button id="te-save" variant="primary" size="lg" disabled={saving || !!waitReason} disabledReason={waitReason ?? undefined} onClick={save}>
            {saving ? t("saving") : t("save", { n: props.nextVersion })}
          </Button>
        </div>
      </div>
    </main>
  );
}

/** A text: its title, its body with the syntax help and the live preview, or a recording's note; then its pictures. */
function StimulusFields({
  index,
  props,
  draft,
  pictures,
  lines,
  onChange,
  onPicture,
}: {
  index: number;
  props: EditorProps;
  draft: EditDraft;
  pictures: Record<string, PictureView>;
  lines: Lines;
  onChange: (i: number, patch: Partial<EditDraft["stimuli"][number]>) => void;
  onPicture: (key: string, view: PictureView) => void;
}) {
  const t = useMT("teilEditor");
  const base = props.base.stimuli[index];
  const s = draft.stimuli[index];
  const id = `te-s${index}`;
  const headings = base.spoken ? [] : cardHeadings(s.body);
  const above = s.images.filter((img) => !img.card || !headings.includes(img.card));
  const inCards = s.images.filter((img) => img.card && headings.includes(img.card));
  const stimulusLines = lines(placeKey({ stimulus: s.id }));

  return (
    <section className="flex flex-col gap-4" aria-labelledby={`${id}-title-label`}>
      <div>
        <label id={`${id}-title-label`} htmlFor={`${id}-title`} className={LABEL}>
          {t("textTitle")}
        </label>
        <Input id={`${id}-title`} lang="de" value={s.title} maxLength={EDIT_LIMITS.title} onChange={(e) => onChange(index, { title: e.target.value })} className={FIELD} />
      </div>
      {base.spoken ? (
        <div className="flex flex-col gap-2">
          <p className="text-[13.5px] text-muted">{t("recording")}</p>
          <details>
            <summary className="cursor-pointer text-[13px] font-medium text-ink underline underline-offset-2">{t("transcript")}</summary>
            <p lang="de" className="mt-2 whitespace-pre-line text-[13.5px] leading-[1.6] text-ink-2">
              {base.body}
            </p>
          </details>
          <Problems lines={stimulusLines} />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <label htmlFor={`${id}-body`} className={LABEL}>
              {t("textBody")}
            </label>
            <Textarea
              id={`${id}-body`}
              lang="de"
              rows={16}
              maxLength={EDIT_LIMITS.body}
              value={s.body}
              aria-describedby={`${id}-help`}
              onChange={(e) => onChange(index, { body: e.target.value })}
              className="bg-surface text-[15px] leading-[1.6]"
            />
            <p id={`${id}-help`} className="mt-2 text-[13px] text-muted">
              {t("syntaxHelp")}
            </p>
            <Problems lines={stimulusLines} />
          </div>
          <div className="min-w-0 rounded-[14px] border border-line bg-surface p-5" aria-label={t("preview")}>
            <div className="text-[12px] font-medium uppercase tracking-[0.04em] text-muted">{t("preview")}</div>
            {s.title ? (
              <div lang="de" className="mt-2 text-title-lg text-ink">
                {s.title}
              </div>
            ) : null}
            {above.length ? (
              <div className="mt-3 flex flex-col gap-3">
                {above.map((img) => (
                  <Img key={img.storageKey} url={pictures[img.storageKey]?.url} alt={img.alt} className="h-auto max-h-[320px] w-auto max-w-full rounded-[8px] object-contain" />
                ))}
              </div>
            ) : null}
            <PassageBody text={s.body} title={s.title} />
            {inCards.length ? (
              <div className="mt-4 flex flex-col gap-3 border-t border-line pt-3">
                {inCards.map((img) => (
                  <figure key={img.storageKey} className="flex flex-col gap-1">
                    <figcaption lang="de" className="text-[12.5px] text-muted">
                      {t("pictureInCard", { card: img.card ?? "" })}
                    </figcaption>
                    <Img url={pictures[img.storageKey]?.url} alt={img.alt} className="h-auto max-h-[240px] w-auto max-w-full rounded-[8px] object-contain" />
                  </figure>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
      <PictureFields index={index} props={props} images={s.images} headings={headings} pictures={pictures} lines={lines} onChange={onChange} onPicture={onPicture} stimulusId={s.id} />
    </section>
  );
}

/** A text's pictures: each with its description, its place (above the text or inside a card), and a way out; then "add". */
function PictureFields({
  index,
  props,
  images,
  headings,
  pictures,
  lines,
  onChange,
  onPicture,
  stimulusId,
}: {
  index: number;
  props: EditorProps;
  images: StimulusImage[];
  headings: string[];
  pictures: Record<string, PictureView>;
  lines: Lines;
  onChange: (i: number, patch: Partial<EditDraft["stimuli"][number]>) => void;
  onPicture: (key: string, view: PictureView) => void;
  stimulusId: string;
}) {
  const t = useMT("teilEditor");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const id = `te-s${index}-pic`;
  const setImages = (next: StimulusImage[]) => onChange(index, { images: next });

  async function upload(file: File) {
    setBusy(true);
    setFailed(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/exam/bank/teil/${props.base.id}/edit/picture`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { storageKey?: string; w?: number; h?: number; url?: string; token?: string; error?: string };
      if (!res.ok || !body.storageKey || !body.token || !body.url || !body.w || !body.h) {
        setFailed(t("pictureUploadFailed", { reason: body.error ?? String(res.status) }));
        return;
      }
      onPicture(body.storageKey, { url: body.url, token: body.token });
      if (!images.some((img) => img.storageKey === body.storageKey)) setImages([...images, { storageKey: body.storageKey, w: body.w, h: body.h, alt: "" }]);
    } catch {
      setFailed(t("pictureUploadFailed", { reason: "network" }));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[14px] font-semibold text-ink">{t("pictures")}</div>
      {images.length ? (
        <ul className="flex flex-col gap-3">
          {images.map((img, k) => {
            const at = placeKey({ stimulus: stimulusId, image: img.storageKey });
            return (
              <li key={img.storageKey} className="flex flex-col gap-2 rounded-[12px] border border-line p-3 sm:flex-row sm:items-start">
                <Img url={pictures[img.storageKey]?.url} alt={img.alt} className="h-auto max-h-[120px] w-auto max-w-[180px] shrink-0 rounded-[8px] object-contain" />
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
                  <div>
                    <label htmlFor={`${id}-${k}-alt`} className={LABEL}>
                      {t("pictureAlt")}
                    </label>
                    <Input
                      id={`${id}-${k}-alt`}
                      lang="de"
                      value={img.alt}
                      maxLength={EDIT_LIMITS.alt}
                      onChange={(e) => setImages(images.map((x) => (x.storageKey === img.storageKey ? { ...x, alt: e.target.value } : x)))}
                      className={FIELD}
                    />
                  </div>
                  {headings.length || img.card ? (
                    <div>
                      <label htmlFor={`${id}-${k}-card`} className={LABEL}>
                        {t("pictureCard")}
                      </label>
                      <select
                        id={`${id}-${k}-card`}
                        value={img.card ?? ""}
                        onChange={(e) => setImages(images.map((x) => (x.storageKey === img.storageKey ? withCard(x, e.target.value) : x)))}
                        className="h-11 w-full rounded-[10px] border border-input bg-surface px-3 text-[15px] text-ink"
                      >
                        <option value="">{t("pictureAbove")}</option>
                        {[...new Set([...headings, ...(img.card ? [img.card] : [])])].map((h) => (
                          <option key={h} value={h} lang="de">
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <Problems lines={lines(at)} />
                </div>
                <button type="button" className={SMALL} onClick={() => setImages(images.filter((x) => x.storageKey !== img.storageKey))}>
                  <X className="size-4" aria-hidden />
                  {t("pictureRemove")}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <label className={cn(SMALL, "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent", busy && "cursor-wait opacity-60")}>
          <ImagePlus className="size-4" aria-hidden />
          {busy ? t("pictureUploading") : t("pictureAdd")}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </label>
        {failed ? (
          <p role="alert" className="text-[13px] font-medium text-ink">
            {failed}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** One question: its text, then its own fields by format, with the key marked; its problems under it. */
function ItemFieldsView({
  index,
  props,
  draft,
  pictures,
  lines,
  onChange,
}: {
  index: number;
  props: EditorProps;
  draft: EditDraft;
  pictures: Record<string, PictureView>;
  lines: Lines;
  onChange: (i: number, patch: (it: EditDraft["items"][number]) => Partial<EditDraft["items"][number]>) => void;
}) {
  const t = useMT("teilEditor");
  const base = props.base.items[index];
  const it = draft.items[index];
  const fields = itemFields(base);
  const id = `te-i${index}`;
  const gapText = base.content.kind === "GAP";
  const set = (patch: (it: EditDraft["items"][number]) => Partial<EditDraft["items"][number]>) => onChange(index, patch);
  const setKey = (key: ItemKey) => set(() => ({ key }));
  const setContent = (content: ItemContent) => set(() => ({ content }));

  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5 first:border-t-0 first:pt-0" aria-labelledby={`${id}-label`}>
      <div id={`${id}-label`} className="tnum text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
        {t("question", { n: index + 1 })}
      </div>
      <div>
        <label htmlFor={`${id}-prompt`} className={LABEL}>
          {t("prompt")}
        </label>
        <Textarea
          id={`${id}-prompt`}
          lang="de"
          rows={gapText ? 8 : 3}
          maxLength={EDIT_LIMITS.prompt}
          value={it.prompt}
          aria-describedby={gapText ? `${id}-gap-help` : undefined}
          onChange={(e) => set(() => ({ prompt: e.target.value }))}
          className="bg-surface text-[15px] leading-[1.6]"
        />
        {gapText ? (
          <p id={`${id}-gap-help`} className="mt-2 text-[13px] text-muted">
            {t("gapPromptHelp")}
          </p>
        ) : null}
      </div>
      {fields === "CHOICE" || fields === "MULTI_CHOICE" ? <ChoiceFields id={id} content={it.content} k={it.key} multi={fields === "MULTI_CHOICE"} pictures={pictures} setContent={setContent} setKey={setKey} /> : null}
      {fields === "TFNG" ? <TfngFields id={id} content={it.content} k={it.key} setContent={setContent} setKey={setKey} /> : null}
      {fields === "CLOZE" ? <ClozeFields id={id} content={it.content} k={it.key} set={set} setKey={setKey} /> : null}
      {fields === "TYPED_GAPS" || fields === "WORDBANK" ? <TypedGapFields id={id} content={it.content} k={it.key} wordBank={fields === "WORDBANK"} setKey={setKey} /> : null}
      {fields === "MATCHING" ? <MatchingFields id={id} content={it.content} k={it.key} pictures={pictures} setContent={setContent} setKey={setKey} /> : null}
      {fields === "SHORT" && it.key.kind === "SHORT_TEXT" ? (
        <div>
          <label htmlFor={`${id}-accepted`} className={LABEL}>
            {t("accepted")}
          </label>
          <BarInput id={`${id}-accepted`} values={it.key.accepted} onCommit={(written) => setKey(shortAccepted(it.key, written))} />
        </div>
      ) : null}
      {fields === "TASK" ? <p className="text-[13px] text-muted">{t("taskNote")}</p> : null}
      <Problems lines={lines(placeKey({ item: it.id }))} />
    </section>
  );
}

/**
 * "a | b | c": accepted spellings, typed freely and split on "|" as the owner goes. Keeps what he typed (spaces and a
 * trailing bar) until the field loses focus, so typing the separator is not undone by the split.
 */
function BarInput({ id, values, onCommit }: { id: string; values: string[]; onCommit: (written: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      id={id}
      lang="de"
      value={text ?? joinBar(values)}
      onChange={(e) => {
        setText(e.target.value);
        onCommit(e.target.value);
      }}
      onBlur={() => setText(null)}
      className={FIELD}
    />
  );
}

function ChoiceFields({
  id,
  content,
  k,
  multi,
  pictures,
  setContent,
  setKey,
}: {
  id: string;
  content: ItemContent;
  k: ItemKey;
  multi: boolean;
  pictures: Record<string, PictureView>;
  setContent: (c: ItemContent) => void;
  setKey: (k: ItemKey) => void;
}) {
  const t = useMT("teilEditor");
  if (content.kind !== "CHOICE" || k.kind !== "CHOICE") return null;
  return (
    <fieldset>
      <legend className={LABEL}>{multi ? t("optionsMulti") : t("options")}</legend>
      <ol className="space-y-2">
        {content.options.map((o, i) => {
          const letter = String.fromCharCode(97 + i);
          const correct = k.correct.includes(o.id);
          return (
            <li key={o.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden className="tnum grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent">
                  {letter}
                </span>
                <Input value={o.text} lang="de" aria-label={`${letter}`} onChange={(e) => setContent(rowText(content, "options", o.id, e.target.value))} className={FIELD} />
                <label className={segClass(correct)}>
                  <input type={multi ? "checkbox" : "radio"} name={`${id}-correct`} className="sr-only" checked={correct} onChange={() => setKey(choiceKey(k, o.id, multi))} />
                  {t("keyMark")}
                </label>
              </div>
              {o.image ? <Img url={pictures[o.image.storageKey]?.url} alt={o.image.alt} className="ml-11 h-auto max-h-[120px] w-auto max-w-[200px] rounded-[8px]" /> : null}
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

function TfngFields({ id, content, k, setContent, setKey }: { id: string; content: ItemContent; k: ItemKey; setContent: (c: ItemContent) => void; setKey: (k: ItemKey) => void }) {
  const t = useMT("teilEditor");
  if (content.kind !== "TFNG" || k.kind !== "TFNG") return null;
  const choices = tfngOptions(content);
  return (
    <fieldset>
      <legend className={LABEL}>{t("statements")}</legend>
      <ol className="space-y-4">
        {content.statements.map((s, i) => (
          <li key={s.id} className="space-y-2">
            <div className="flex items-center gap-2">
              <span aria-hidden className="tnum w-6 shrink-0 text-right text-[14px] font-semibold text-muted">
                {i + 1}.
              </span>
              <Input value={s.text} lang="de" aria-label={`${i + 1}`} onChange={(e) => setContent(rowText(content, "statements", s.id, e.target.value))} className={FIELD} />
            </div>
            <div role="radiogroup" aria-label={`${i + 1}`} className="flex flex-wrap gap-2 pl-8">
              {choices.map(([v, label]) => (
                <label key={v} className={segClass(k.answers[s.id] === v)}>
                  <input type="radio" name={`${id}-tf-${s.id}`} className="sr-only" checked={k.answers[s.id] === v} onChange={() => setKey(tfngKey(k, s.id, v))} />
                  <span lang="de">{label}</span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </fieldset>
  );
}

function ClozeFields({
  id,
  content,
  k,
  set,
  setKey,
}: {
  id: string;
  content: ItemContent;
  k: ItemKey;
  set: (patch: (it: EditDraft["items"][number]) => Partial<EditDraft["items"][number]>) => void;
  setKey: (k: ItemKey) => void;
}) {
  const t = useMT("teilEditor");
  if (content.kind !== "GAP" || k.kind !== "GAP") return null;
  return (
    <fieldset>
      <legend className={LABEL}>{t("gaps")}</legend>
      <ol className="flex flex-col gap-3">
        {content.gaps.map((g, gi) => {
          const right = clozeAnswerIndex(content, k, g.id);
          return (
            <li key={g.id} className="flex flex-col gap-2">
              <div className="tnum text-[13px] font-semibold text-muted">{t("gapN", { n: gi + 1 })}</div>
              {g.choices ? (
                <div role="radiogroup" aria-label={t("gapN", { n: gi + 1 })} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {g.choices.map((c, ci) => (
                    <div key={ci} className="flex items-center gap-2">
                      <Input value={c} lang="de" aria-label={`${t("gapN", { n: gi + 1 })} ${ci + 1}`} onChange={(e) => set((it) => clozeChoiceText(it.content, it.key, g.id, ci, e.target.value))} className={FIELD} />
                      <label className={segClass(right === ci)}>
                        <input type="radio" name={`${id}-gap-${g.id}`} className="sr-only" checked={right === ci} onChange={() => setKey(clozeAnswer(content, k, g.id, ci))} />
                        {t("keyMark")}
                      </label>
                    </div>
                  ))}
                </div>
              ) : (
                <BarInput id={`${id}-gap-${g.id}`} values={k.answers[g.id] ?? []} onCommit={(written) => setKey(gapAccepted(k, g.id, written))} />
              )}
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

function TypedGapFields({ id, content, k, wordBank, setKey }: { id: string; content: ItemContent; k: ItemKey; wordBank: boolean; setKey: (k: ItemKey) => void }) {
  const t = useMT("teilEditor");
  if (content.kind !== "GAP" || k.kind !== "GAP") return null;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className={LABEL}>{t("gaps")}</legend>
      <p className="-mt-1 text-[13px] text-muted">{t("accepted")}</p>
      <ol className="grid gap-3 sm:grid-cols-2">
        {content.gaps.map((g, gi) => (
          <li key={g.id}>
            <label htmlFor={`${id}-gap-${g.id}`} className="mb-1 block text-[13px] font-semibold text-muted">
              {t("gapN", { n: gi + 1 })} <span className="font-normal">({g.id})</span>
            </label>
            <BarInput id={`${id}-gap-${g.id}`} values={k.answers[g.id] ?? []} onCommit={(written) => setKey(gapAccepted(k, g.id, written))} />
          </li>
        ))}
      </ol>
      {wordBank && k.distractors?.length ? (
        <div>
          <div className={LABEL}>{t("spareWords")}</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {k.distractors.map((d, di) => (
              <Input key={di} value={d} lang="de" aria-label={`${t("spareWords")} ${di + 1}`} onChange={(e) => setKey(spareWord(k, di, e.target.value))} className={FIELD} />
            ))}
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}

function MatchingFields({
  id,
  content,
  k,
  pictures,
  setContent,
  setKey,
}: {
  id: string;
  content: ItemContent;
  k: ItemKey;
  pictures: Record<string, PictureView>;
  setContent: (c: ItemContent) => void;
  setKey: (k: ItemKey) => void;
}) {
  const t = useMT("teilEditor");
  if (content.kind !== "MATCHING" || k.kind !== "MATCHING") return null;
  const targetLabel = (i: number) => String.fromCharCode(65 + i);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <fieldset>
        <legend className={LABEL}>{t("rows")}</legend>
        <ol className="flex flex-col gap-3">
          {content.left.map((l, li) => (
            <li key={l.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden className="tnum w-6 shrink-0 text-right text-[14px] font-semibold text-muted">
                  {li + 1}.
                </span>
                <Input value={l.text} lang="de" aria-label={`${li + 1}`} onChange={(e) => setContent(rowText(content, "left", l.id, e.target.value))} className={FIELD} />
              </div>
              <div className="pl-8">
                <label htmlFor={`${id}-pair-${l.id}`} className="sr-only">
                  {t("rowTarget", { n: li + 1 })}
                </label>
                <select
                  id={`${id}-pair-${l.id}`}
                  value={k.pairs[l.id] ?? ""}
                  onChange={(e) => setKey(matchKey(k, l.id, e.target.value))}
                  className="h-10 w-full rounded-[10px] border border-input bg-surface px-3 text-[14px] text-ink"
                >
                  {content.right.map((r, ri) => (
                    <option key={r.id} value={r.id} lang="de">
                      {targetLabel(ri)} · {r.text || r.image?.alt || r.id}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          ))}
        </ol>
      </fieldset>
      <fieldset>
        <legend className={LABEL}>{t("targets")}</legend>
        <ol className="flex flex-col gap-2">
          {content.right.map((r, ri) => (
            <li key={r.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden className="tnum grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent">
                  {targetLabel(ri)}
                </span>
                <Input value={r.text} lang="de" aria-label={targetLabel(ri)} onChange={(e) => setContent(rowText(content, "right", r.id, e.target.value))} className={FIELD} />
              </div>
              {r.image ? <Img url={pictures[r.image.storageKey]?.url} alt={r.image.alt} className="ml-11 h-auto max-h-[120px] w-auto max-w-[200px] rounded-[8px]" /> : null}
            </li>
          ))}
        </ol>
      </fieldset>
    </div>
  );
}
