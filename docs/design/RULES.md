# Kademe design rules

> **Panel look since 2026-12-18: the exam's look (user decision).** The manager shell and the
> sign-in pages carry `.brand-theme`; the block `html:has(.brand-theme)` at the end of
> `src/app/globals.css` gives the same token names the exam's values: cream ground, white cards
> with a soft shadow (no lips), yellow primary pills with ink text, a white side menu whose current
> item is a yellow pill, Outfit headings, Source Sans 3 text, no capitals. Tabs use `tabLook`
> (`src/components/panel/tab-look.ts`), result pages open with `ResultHead`. Where the text below
> says cyan button, white ground, Nunito or lips, it is history: the student's pages before and
> after the exam (`CandidateShell`) and the hiring candidate's pages (`HiringFrame`) wear it too. Say a thing once per screen; draw no empty section.

> **Current visual contract (2026-10-16): the Campus German redesign.** The look is
> defined by `docs/design/ux-designs/ux-kademe-2026-10-16/DESIGN.md` (look, tokens,
> color rules) and `EXPERIENCE.md` (behavior), with the mockups in
> `docs/design/ux-designs/ux-kademe-2026-10-16/mockups/`. Where this file, the
> 2026-10-14 "soft" look or `HIRING-UX.md` section 8 disagree on color, shape or the
> mark, those two documents win. Plan 1 (tokens, button, mark, mascot, notices,
> difficulty chip) is in code; Plans 2 and 3 move the screens over (see
> `docs/STATUS.md`). The short form: primary action is brand cyan with ink text
> (never white on cyan); red is only the mark, the mascot, celebration, the recording
> dot and a small error frame; warnings and errors are yellow-soft with ink text;
> the five exam sections are neutral (icon + word); difficulty tints exist in the
> teacher panel only.

**Spec name to code utility.** The spec (`DESIGN.md`) names tokens by role; the code keeps
shadcn's utility names, so the two do not match one to one. Use this table when you read the
spec and write code. Ruling: code names keep the shadcn roles, and the 16 and 22 radius steps
are written literally.

| Spec radius | Code utility |
| --- | --- |
| sm 9 | `rounded-sm` |
| md 13 | `rounded-md` |
| lg 16 | `rounded-[16px]` (literal) |
| xl 18 | `rounded-lg` |
| 2xl 22 | `rounded-[22px]` (literal) |
| 3xl 30 | `rounded-xl` |
| 4xl 36 | `rounded-2xl` |
| full | `rounded-full` |

| Spec colour | Code utility |
| --- | --- |
| `primary` (#0BBFDF) | `brand` (fill only, ink text `on-brand`) |
| `primary-lip` | `brand-lip` |
| `primary-deep` (#0B6F84) | `accent` |
| `primary-soft` | `accent-soft` |
| `ground` | `canvas` / `paper` |
| `rim` | `line` |
| `edge` | `edge` = `line-strong` |
| `cream`, `track`, `lip`, `yellow*`, `red*`, `diff-*`, `error` | same names |

Warning: the shadcn `bg-primary` utility is the DARK accent (`#0B6F84`) with white text, used by
the shadcn checkbox, radio and switch. It is not the spec's `primary` and not the brand fill.

Layout source: `docs/design/kademe-canvas.html` (exported from Claude Design). Its
colours, font and corners are the earlier look; for those, `src/app/globals.css` wins.
Artboards are `<div class="dv-opt" id="Y1">` … `Y7` (manager) and `A8` … `A12`
(candidate). To read one:

```bash
python3 - <<'PY'
import re,html
s=open('docs/design/kademe-canvas.html').read()
m=re.search(r'<div class="dv-opt" id="Y5">(.*?)<div class="dv-opt" id="Y6">',s,re.S)
print(html.unescape(re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',m.group(1)))))
PY
```

## Non-negotiable rules

Since 2026-10-14 the app uses the "soft" look (user decision): softer colours,
a light gamified feel and a rounded font. Since 2026-10-16 the colours, the
mark and the notices follow the Campus German redesign (see the note at the top).
The full token contract is the comment at the top of `src/app/globals.css`;
the rules below follow it.

1. **Brand cyan for the action, dark cyan for the place.** The primary action
   is `brand` (`#0BBFDF`) with ink text (`on-brand`, 7.3:1); white text on it is
   2.2:1 and forbidden (`no-white-on-brand.test.ts`). The current place (active
   nav, chosen card, focus ring, links) and progress use `accent` (`#0B6F84`,
   the dark brand cyan, readable as text). Yellow is the flag and the warning
   glyph; red is the brand (mark, mascot, celebration), the recording dot and a
   small error frame only, never a button, text, result, level or timer. The
   exam sections are icon + word on a neutral tile: no five colours. The old
   pastel names (mint, sky, grape, sun, coral) still compile but resolve to cyan,
   yellow and neutrals; do not use them to tell categories apart. No
   screen a student sees while answering colours anything as right or wrong.
   Warnings and error notices are yellow-soft with ink text (`Notice`,
   `src/components/ui/notice.tsx`). Difficulty (Kolay, Orta, Zor) is a tinted chip
   with a 1/2/3 step glyph and the word, teacher panel only
   (`src/components/panel/difficulty-chip.tsx`).

   **Not yet true everywhere.** Plan 1 changed the shared tokens and
   primitives but did not sweep the old red call sites: about 40
   `text-danger`, `bg-danger` and `border-danger` uses in 24 `.tsx` files
   still draw red (grep, 2026-10-16), so several screens break this rule today.
   On candidate screens: error text in `InfoForm.tsx`, `ExamRunner.tsx`,
   `MediaItems.tsx` and `SystemCheck.tsx`, and the proctor banner in
   `ProctorProvider.tsx` (`bg-danger` with white text). On panel screens:
   wrong answers in `objective-section.tsx` and `detail-sheet.tsx`,
   `recording-player.tsx`, `integrity-panel.tsx`, `settings/page.tsx`, the
   students list and the report sheets. Login, setup, the Gelişmiş boxes and
   the hiring candidate fields also use red error text. Plan 2 sweeps the
   candidate screens and Plan 3 the panel; until then do not copy those
   patterns into new code (the recording dot, `MediaItems.tsx` "recordingNow",
   is the one allowed red use among them).
2. **One filled button per screen.** Everything else is outline or text.
3. **Status may be a soft pill** (`Badge`, `StatusDot` with `pill`) with a word
   in it. Colour is never the only signal.
4. **Undo over "are you sure?"** in the panel: the action happens and an 8
   second undo strip appears. The exam is the exception: skipping a question
   and finishing a section cannot be undone, so they ask once, in-app. Browser
   `alert`/`confirm` stay banned: they block automation and read as amateur.
5. **A disabled button always states its reason** next to it, not in a tooltip.
   Use `<DisabledReason>` from `@/components/ui/button`.
6. **Depth is a solid lip** under pressable things and cards (`shadow-lip`,
   `shadow-lip-soft`, `shadow-card`); blurred shadows only on things that float
   (sticky bars, menus, dialogs).
7. **No dead ends.** Empty lists, zero-result filters and finished flows all
   point at a concrete next action.
8. Font: Nunito (rounded, latin + latin-ext), via `next/font` in
   `src/app/layout.tsx`. Corners are round everywhere: 9 small items, 13
   items, 18 buttons and fields, 30 cards, 36 the large candidate card, full
   for pills (`--radius-sm` to `--radius-2xl` in `globals.css`).
   Some exam screens still use literal px radii; a bridge block at the end of
   `globals.css` maps them onto the scale until they move over. Spacing base 4px.
9. **The mascot** is the tallest logo step come alive ("canlı basamak"): it is
   the only drawing with a face. It appears on empty screens, the candidate
   welcome and finish screens, between sections and at the top of wizard
   steps, never on a question screen. It speaks only in short encouraging
   lines between sections and at the end, never about right or wrong. Badges
   are for students only and never show a score or level.

   **One exception, the speaking task of a course test (user decision
   2026-10-28, spec `docs/superpowers/specs/2026-10-28-course-tests-design.md`).**
   There, and only there, the mascot stands beside the task card in a fifth
   pose, `talk` (one hand lifted), and "says" the first sentence of the task in
   a speech bubble that types in while its mouth moves. It is CSS and a timer
   only: no sound, nothing about the answer, hidden from assistive technology
   (the card carries the same sentence). Under `prefers-reduced-motion` nothing
   is typed and the mouth does not move, the whole sentence is shown at once.
   It sits in the task column above the card (the recorder beside the task
   from lg, under it below), in the flow, so it never
   covers the recorder, the clock or the bottom bar. Everywhere else, in every other exam mode and on
   every other question screen, the old rule stands (no mascot on a question
   screen, the four poses of DESIGN.md).
10. Manager layouts are 1360px wide, candidate layouts 1000px. The candidate side
   is deliberately narrower: one decision per screen (preparation and finish screens may use two regions, question screens keep one focus; HIRING-VISUAL-FLOW G10).
   **Exception, the exam's text and task screens (owner 2026-12-10).** A reading page, a writing or speaking task, a
   listening page and a cloze text use the computer's width, up to 1280px, with their top and bottom bars as wide
   (`WIDE`, `split-layout.ts`). From `lg` (1024px) a reading or task page is two columns in ONE page scroll, like the
   listening page: the text or task on the start side, its questions, answer box or recorder beside it; never a column
   that scrolls on its own or has a fixed height. The column that fits in the view sticks under the top bar, when both
   are taller neither sticks (`SplitRow`, `useStickySplit`). Below `lg` a reading or task page is one column of 760px.
   Matching whose rows are the cards of the text ("Text 1" ... "Text 5") draws each row's choice at the bottom of its
   card, the targets beside the text as a list.

**Ad cards (owner 2026-10-23).** Classified ads and notice-board parts in a reading passage, and the matching letters that point at them, may use six pale tints (`--color-ad-sky|mint|peach|lilac|butter|sand` with a `-lip` shade each). This is an exception to "brand colors only as small accents" and applies to those cards only. Text stays ink (7:1 or better) and the letter is always shown, so color is never the only cue.

## Tokens

Defined in `src/app/globals.css` and nowhere else.

- Kademe tokens under `@theme`, real Tailwind utilities: `bg-surface`,
  `bg-canvas`, `bg-cream`, `border-line`, `text-muted`, `text-ink`,
  `bg-brand` with `text-on-brand` (the primary fill), `bg-accent`,
  `text-accent`, `bg-accent-soft`, `bg-yellow`, `bg-yellow-soft`, `fill-red`
  (brand drawings only), `border-error`, `bg-diff-easy`, `bg-diff-medium`,
  `bg-diff-hard` (teacher panel only), plus `success`, `warn`, `danger`
  (legacy red: about 40 call sites in 24 files still use it, see rule 1;
  no new use) and the legacy pastel names (`mint`, `sky`, `grape`, `sun`, `coral`, each
  with `-soft` and `-fill`), now resolved to cyan, yellow and neutrals.
- shadcn variables under `:root` with the HIRING-UX 8.2 values, exposed by
  `@theme inline`: `bg-background`, `bg-card`, `bg-popover`, `bg-primary`,
  `bg-secondary`, `bg-muted-surface` (shadcn's background "muted"),
  `text-muted-foreground`, `bg-subtle` (shadcn's "accent", a neutral hover
  ground), `bg-brand-soft` (active nav and selected row), `text-destructive`,
  `border-border`, `border-input`, `ring-ring`, `bg-sidebar` and `sidebar-*`.
- `accent` always means the dark brand cyan (text, links, focus, progress; the primary fill is `brand`) and `muted` always means grey text.
  A shadcn class that says `accent` or `muted` for a background is a bug; the
  normalizer (`pnpm ui:normalize`) and `shadcn-vendored.test.ts` catch it.
- Shadows: `shadow-panel` and `shadow-modal` (exam screens, unchanged values),
  `shadow-panel-soft` and `shadow-overlay` (HIRING-UX 8.3, new screens and
  shadcn overlays). Still only on sticky panels and modals.
- Spacing tokens: `px-page`, `gap-section`, `p-card`, `p-card-candidate`,
  `h-row`, `gap-field`. Easing: `ease-soft`.
- Use `.tnum` on every countdown and score so digits do not jump.

## shadcn/ui

- Components live in `src/components/ui/` (style `radix-nova`, CLI pinned in
  devDependencies). Add one with
  `yes n | pnpm exec shadcn add <name> && pnpm ui:normalize && pnpm remove cn`.
  Even with `--yes` the CLI asks before overwriting a file that already
  exists (for example `button.tsx`, which most parts depend on) and stalls
  without a terminal. `yes n |` answers "n" to every such prompt, so existing
  files, the Kademe ones included, are never overwritten; a part that has to
  be refreshed from the registry is deleted first and then added.
- `button.tsx` and `card.tsx` are Kademe files merged with shadcn. The CLI
  does not skip them on its own; they survive only because of the "n" answer
  above. Keep `DisabledReason` and the one-filled-button rule there.
- Never add: `badge` (status is a dot plus text), `alert-dialog` (no "are you
  sure"), `chart`, `toast`, `sonner` (undo is `UndoStrip`). A disabled
  button's reason never goes in a `Tooltip`.
- `Card` draws `rounded-[var(--card-radius,20px)]`; `:root` in `globals.css`
  sets `--card-radius: 30px`, so every card is 30px unless a layout root
  overrides it. A solution whose screens use the 12px card of HIRING-UX 8.3
  sets `--card-radius: 12px` once on its layout root instead of overriding
  every card (the hiring and library layouts and the hiring candidate frame
  do).
- Fields (`Input`, `SelectTrigger`, `InputGroup`) are 40px tall (`h-10`),
  like the Kademe md `Button`. Table cells are `h-row` (52px) and a selected
  row uses `bg-brand-soft`. `shadcn-vendored.test.ts` guards these and the
  sidebar's 1024px (`lg:`) breakpoint, so a part re-added from the registry
  fails the test until the change is made again.
- `Tooltip` needs a `TooltipProvider` above it; add it to the screen that first
  uses a tooltip, not to the root layout.
- `dark:` classes in copied components are inert: there is no dark theme.
- Focus has one indicator: the global `:focus-visible` outline in
  `globals.css` (2px accent, 2px gap). The normalizer removes the extra
  `focus-visible:ring-*` rings the copied parts carry. Items in menus and
  lists (`data-slot` ending in `-item`) draw the outline 2px inside, because
  their scroll container would clip it; an input group shows it on its frame.
- The normalizer and `shadcn-vendored.test.ts` share their rules
  (`src/lib/shadcn-normalize.ts`). They skip the Kademe files listed there
  and any file whose first line is `// kademe-owned`; a new Kademe primitive
  in `src/components/ui/` carries that header. Of `src/hooks/`, only
  `use-mobile.ts` came from the CLI and is normalized.

## Copy

All user-facing text is Turkish. Code, comments, identifiers and commit messages
are English. Never use an em-dash in any output.
