import { reviewCard, type ReviewCard } from "@/components/panel/result/review-cards";
import type { StatusTone } from "@/components/ui/status-dot";
import type { PanelLocale } from "@/i18n/locale";
import { managerT } from "@/i18n/manager";
import { keyAnswer } from "@/lib/exam/key-answer";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import { wordBankWords, type ImageRef, type ItemSnapshot } from "@/lib/exam/types";
import { writingLength, writingLengthLabel } from "@/lib/exam/writing-length";
import type { TeilSetPreview } from "@/server/teil-review";
import { formatText, longDate, servabilityText, TEIL_BANK_PATH } from "./model";

/*
 * The set page as plain data (plan 2026-12-04-teil-review-list, B4): the preview on the left, what the engine serves
 * in set order with every unit filled with the key (`reviewCard(snapshot, keyAnswer(snapshot))`), and the teacher's
 * facts and actions on the right. Nothing is edited on this page: "Edit" opens the set editor (spec
 * 2026-12-10-teil-set-editor), which writes a new version.
 */

/** `card`: the heading of the card of the text this picture is drawn in (`StimulusImageRef.card`). */
export type Picture = { url: string; alt: string; w: number; h: number; card?: string };

export type StimulusView = {
  id: string;
  title: string;
  /** A recording (listening part, or a text with speakers) or a text to read. */
  kind: "TEXT" | "AUDIO";
  /** The text, or the recording's script (shown collapsed). */
  body: string;
  audioUrl: string | null;
  /** A recording without its audio: the set is not served. */
  noAudio: boolean;
  pictures: Picture[];
};

export type TaskView = {
  prompt: string;
  pictures: Picture[];
  /** "40-60", "≥ 150"; null without a length. */
  words: string | null;
  /** Speaking: think and answer seconds. */
  times: { think: number; answer: number } | null;
  steps: Array<{ text: string; seconds: number }>;
  contentPoints: string[];
  studentPoints: string[];
  register: string | null;
  /** A dialogue (DIALOG set): the partner's script turn by turn, for the after-the-fact review. Null for any other task. */
  dialog: DialogScriptView | null;
};

/** A partner line as the candidate hears it: its text and its recording (null: not voiced yet, the set is not served). */
export type DialogLineView = { say: string; audioUrl: string | null };

/**
 * A dialogue's script (plan 2026-12-04 step 6): per turn the default line, and the alternative with the rule that
 * chooses it from the previous answer (`any`: one of these phrases occurs, `none`: none of these does).
 */
export type DialogScriptView = {
  partner: string;
  turns: Array<{ n: number; answerSeconds: number; line: DialogLineView; alt: (DialogLineView & { any: string[]; none: string[] }) | null }>;
};

export type ItemView = {
  id: string;
  /** 1-based position in the set. */
  n: number;
  /** The question line for a card that is not a gap text (the gap text carries its own prompt). */
  prompt: string;
  card: ReviewCard;
  /** Word bank: the pool the candidate picks from, sorted. */
  pool: string[];
  /** Pictures of choice options and matching targets, by option id. */
  pictures: Record<string, Picture>;
  /** A typed gap (a form field) with more than one accepted spelling: every spelling, by gap number. */
  spellings: Array<{ n: number; accepted: string[] }>;
  /** A writing or speaking task. */
  task: TaskView | null;
};

export type PreviewGroup = { stimulus: StimulusView | null; items: ItemView[] };

export type VersionView = { id: string; label: string; note: string; current: boolean; href: string | null };

export type SetPageView = {
  id: string;
  /** "B1 · Lesen 1". */
  heading: string;
  /** The set's German title. */
  title: string;
  /** "kelime havuzu · AI · Sürüm 2". */
  sub: string;
  partLabel: string;
  instruction: string;
  /** A Hören set: "not in the text" reads "not in the recording". */
  listening: boolean;
  servability: { text: string; tone: StatusTone };
  /** Official / publisher: never edited; school: retiring stops Teil draws only. Null for an AI set. */
  line: string | null;
  groups: PreviewGroup[];
  aside: {
    source: string;
    sourceRef: string | null;
    license: string | null;
    blind: { text: string; notes: string | null };
    versions: VersionView[];
    usage: string[];
    review: { text: string; note: string | null };
    /** "by X on date": this version was written in the panel (set editor). Null for an import or the audit. */
    edited: string | null;
  };
  /**
   * What this user may press: fine (an unreviewed AI set; the one filled button), retire (any live set, with a reason),
   * restore (a version a teacher retired), edit (the newest version; a dialogue or an older version says why not) and
   * restoreVersion (an older version written again as the newest).
   */
  actions: { fine: boolean; retire: boolean; restore: "OK" | "NEWER" | null; edit: "OK" | "NOT_NEWEST" | "DIALOG" | "UNSERVED" | null; restoreVersion: boolean };
  /** The set editor of this version. */
  editHref: string;
};

const picture = (ref: ImageRef & { card?: string }, urls: Record<string, string> | undefined): Picture[] =>
  urls?.[ref.storageKey] ? [{ url: urls[ref.storageKey], alt: ref.alt, w: ref.w, h: ref.h, ...(ref.card ? { card: ref.card } : {}) }] : [];

/** The script of a dialogue item, its lines' recordings from `lineUrls` (by audio key). */
function dialogOf(s: ItemSnapshot, lineUrls: Record<string, string> | undefined): DialogScriptView | null {
  const c = s.content;
  const k = s.key;
  if (c.kind !== "SPEAKING" || !c.dialog || k?.kind !== "DIALOG") return null;
  const line = (l: { say: string; audioKey?: string }): DialogLineView => ({ say: l.say, audioUrl: l.audioKey ? (lineUrls?.[l.audioKey] ?? null) : null });
  return {
    partner: c.dialog.partner,
    turns: k.turns.map((t, i) => ({
      n: i + 1,
      answerSeconds: c.dialog?.turns[i]?.answerSeconds ?? 0,
      line: line(t.line),
      alt: t.alt ? { ...line(t.alt.line), any: [...t.alt.when.any], none: [...(t.alt.when.none ?? [])] } : null,
    })),
  };
}

function taskOf(s: ItemSnapshot, urls: Record<string, string> | undefined, lineUrls?: Record<string, string>): TaskView | null {
  const c = s.content;
  if (c.kind !== "WRITING" && c.kind !== "SPEAKING") return null;
  return {
    prompt: s.prompt,
    pictures: (c.images ?? []).flatMap((ref) => picture(ref, urls)),
    words: c.kind === "WRITING" ? writingLengthLabel(writingLength(c)) : null,
    times: c.kind === "SPEAKING" ? { think: c.thinkSeconds, answer: c.answerSeconds } : null,
    steps: c.kind === "SPEAKING" ? (c.steps ?? []).map((st) => ({ text: st.text, seconds: st.answerSeconds })) : [],
    contentPoints: s.rubric?.contentPoints ?? [],
    studentPoints: s.rubric?.studentPoints ?? [],
    register: s.rubric?.register ?? null,
    dialog: dialogOf(s, lineUrls),
  };
}

function itemView(s: ItemSnapshot, n: number, media: TeilSetPreview["media"]): ItemView {
  const c = s.content;
  const k = s.key;
  const urls = media[s.id]?.imageUrls;
  const pictures: Record<string, Picture> = {};
  if (c.kind === "CHOICE") for (const o of c.options) if (o.image) picture(o.image, urls).forEach((p) => (pictures[o.id] = p));
  if (c.kind === "MATCHING") for (const r of c.right) if (r.image) picture(r.image, urls).forEach((p) => (pictures[r.id] = p));
  const card = reviewCard(s, keyAnswer(s));
  const wordBank = card.kind === "GAP" && card.textKind === "WORDBANK" && c.kind === "GAP" && k.kind === "GAP";
  return {
    id: s.id,
    n,
    prompt: card.kind === "GAP" ? "" : s.prompt.replace(/\{\{[^}]+\}\}/g, "___"),
    card,
    pool: wordBank ? wordBankWords(c.gaps.map((g) => g.id), k.answers, k.distractors).sort((a, b) => a.localeCompare(b, "de")) : [],
    pictures,
    spellings:
      card.kind === "GAP" && !card.textKind && k.kind === "GAP"
        ? card.segments.flatMap((g) => (g.kind === "gap" && (k.answers[g.id]?.length ?? 0) > 1 ? [{ n: g.n, accepted: k.answers[g.id] }] : []))
        : [],
    task: taskOf(s, urls, media[s.id]?.lineUrls),
  };
}

/** The snapshots in set order, each run of items of one stimulus under that stimulus. */
function groupsOf(preview: TeilSetPreview): PreviewGroup[] {
  const listening = preview.part.skill === "H";
  const groups: PreviewGroup[] = [];
  preview.snapshots.forEach((s, i) => {
    const last = groups.at(-1);
    const sameStimulus = last && (last.stimulus?.id ?? null) === (s.stimulusId ?? null) && s.stimulus;
    const item = itemView(s, i + 1, preview.media);
    if (sameStimulus) {
      last.items.push(item);
      return;
    }
    const st = s.stimulus;
    const media = st ? preview.media[st.id] : undefined;
    const audio = !!st && (listening || st.section === "LISTENING");
    groups.push({
      stimulus: st
        ? {
            id: st.id,
            title: st.title,
            kind: audio ? "AUDIO" : "TEXT",
            body: st.body,
            audioUrl: audio ? (media?.audioUrl ?? null) : null,
            noAudio: audio && !st.audioKey,
            pictures: (st.images ?? []).flatMap((ref) => picture(ref, media?.imageUrls)),
          }
        : null,
      items: [item],
    });
  });
  return groups;
}

/** The set page for this user (`canApprove`: may mark fine, retire and restore). */
export function teilSetPageView(preview: TeilSetPreview, locale: PanelLocale, opts: { canApprove: boolean }): SetPageView {
  const t = managerT(locale);
  const { row } = preview;
  const official = row.source === "OFFICIAL" || row.source === "PUBLISHER";
  const ref = preview.sourceRef;
  const usage = row.usage;
  const name = row.reviewer ?? "";
  const date = row.reviewedAt ? longDate(row.reviewedAt, locale) : "";
  const newest = preview.versions[0]?.id === row.id;
  const teacherRetired = row.verdict === "RETIRED" && row.status === "RETIRED";
  // A replaced version says how it was replaced: by an import of a changed file, or by a version written in the panel.
  const replacedInPanel = (version: number) => !!preview.versions.find((v) => v.version === version + 1)?.editedAt;
  return {
    id: row.id,
    heading: `${row.level} · ${teilPartLabel(row.part)}`,
    title: row.title,
    sub: [formatText(row.format, locale), [t(`teilBank.source${row.source}`), row.provider].filter(Boolean).join(" · "), t("teilBank.versionTag", { n: row.version })].join(" · "),
    partLabel: teilPartLabel(row.part),
    instruction: preview.instruction,
    listening: preview.part.skill === "H",
    servability: { text: servabilityText(row.servability, locale), tone: row.servability === "SERVABLE" ? "done" : row.status === "APPROVED" ? "warn" : "neutral" },
    line: official ? t("teilBank.officialLine") : row.source === "SCHOOL" ? t("teilBank.schoolLine") : null,
    groups: groupsOf(preview),
    aside: {
      source: [t(`teilBank.source${row.source}`), row.provider].filter(Boolean).join(" · "),
      sourceRef: ref ? [ref.file, ref.exam, ref.part, ref.pages].filter(Boolean).join(" · ") : null,
      license: preview.licenseNote.trim() || null,
      blind: preview.blind
        ? { text: t(preview.blind.agreed ? "teilBank.blindAgreed" : "teilBank.blindDisagreed", { solver: preview.blind.solver }), notes: preview.blind.notes?.trim() || null }
        : { text: t("teilBank.blindNone"), notes: null },
      versions: preview.versions.map((v) => ({
        id: v.id,
        label: t("teilBank.versionTag", { n: v.version }),
        note: [
          v.id === row.id ? t("teilBank.versionThis") : null,
          v.verdict === "RETIRED"
            ? t("teilBank.versionRetiredByTeacher")
            : v.status === "RETIRED"
              ? replacedInPanel(v.version)
                ? t("teilEditor.versionReplacedInPanel")
                : t("teilBank.versionReplaced")
              : v.status === "APPROVED"
                ? t("teilBank.versionLive")
                : t("teilBank.versionNotServed"),
        ]
          .filter(Boolean)
          .join(" · "),
        current: v.id === row.id,
        href: v.id === row.id ? null : `${TEIL_BANK_PATH}/${v.id}`,
      })),
      usage: [
        usage.sittings > 0 ? t("teilBank.usageServed", { n: usage.sittings }) : t("teilBank.usageNever"),
        usage.lastServedAt ? t("teilBank.usageLast", { date: longDate(usage.lastServedAt, locale) }) : null,
        usage.objective?.share != null ? t("teilBank.usageScore", { pct: Math.round(usage.objective.share * 100) }) : null,
        usage.productive?.graded
          ? usage.productive.share != null
            ? t("teilBank.usageGraded", { n: usage.productive.graded, pct: Math.round(usage.productive.share * 100) })
            : t("teilBank.usageGradedOnly", { n: usage.productive.graded })
          : null,
      ].filter((l): l is string => !!l),
      review: {
        text: row.verdict === "FINE" ? t("teilBank.reviewFineBy", { name, date }) : row.verdict === "RETIRED" ? t("teilBank.reviewRetiredBy", { name, date }) : t("teilBank.reviewNone"),
        note: row.note?.trim() || null,
      },
      edited: preview.edited
        ? preview.edited.by
          ? t("teilEditor.editedBy", { name: preview.edited.by, date: longDate(preview.edited.at, locale) })
          : t("teilEditor.editedByNoName", { date: longDate(preview.edited.at, locale) })
        : null,
    },
    actions: {
      // The after-the-fact review is for AI sets (ledger 7); any set can be retired.
      fine: opts.canApprove && row.source === "AI" && row.status === "APPROVED" && row.verdict === null,
      retire: opts.canApprove && row.status === "APPROVED",
      restore: opts.canApprove && teacherRetired ? (newest ? "OK" : "NEWER") : null,
      // The owner edits any set but a dialogue (its blind review covers the whole set), always its newest version; a
      // school or AI set whose format its part no longer takes would be refused by the template (FORMAT_NOT_IN_PART).
      edit: !opts.canApprove
        ? null
        : !newest
          ? "NOT_NEWEST"
          : row.format === "DIALOG"
            ? "DIALOG"
            : (row.source === "SCHOOL" || row.source === "AI") && row.servability === "FORMAT_NOT_IN_PART"
              ? "UNSERVED"
              : "OK",
      // An older version comes back as a new version, unless it holds what the newest one holds; a teacher-retired
      // newest one has its own restore above.
      restoreVersion: opts.canApprove && !newest && preview.versions.find((v) => v.id === row.id)?.contentHash !== preview.versions[0]?.contentHash,
    },
    editHref: `${TEIL_BANK_PATH}/${row.id}/edit`,
  };
}
