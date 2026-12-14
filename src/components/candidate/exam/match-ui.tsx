"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { withMatch } from "./match-targets";

/**
 * Which matching row's list is open. A text-insertion item draws its gaps in
 * the reading text (ReadingPane) and its sentence list in the question column
 * (ItemView), two siblings; this is the one thing they share, so the sentence
 * list knows which gap a click on a sentence is meant for. Everywhere else
 * (the warm-up, tests) there is no provider and the item keeps its own state.
 *
 * `closeRow` shuts a row's list only if that row still holds the open slot:
 * the popover library closes the old list on the click that opens the next
 * one, after the new one is open, and that late close must not shut the new list.
 *
 * `inline`: the tutorial's stage draws the open list in place, no portal and
 * no focus handling, and `openRow` is then set by the script.
 */
export type MatchUi = {
  openRow: string | null;
  setOpenRow: (rowId: string | null) => void;
  closeRow: (rowId: string) => void;
  inline: boolean;
};

const MatchUiContext = createContext<MatchUi | null>(null);

const noop = () => {};

type OpenState = { scope: number; row: string | null };

/** The open row after `row`'s list asks to close: shut only if it is still the open one. */
export function closedState(own: OpenState, scope: number, row: string): OpenState {
  return own.scope === scope && own.row === row ? { scope, row: null } : own;
}

/**
 * `scope` names the question the open row belongs to (its sequence): a row
 * opened on one question is not open on the next, though the pane showing the
 * passage stays mounted between questions of one text.
 */
export function MatchUiProvider({ children, openRow, inline = false, scope = 0 }: { children?: ReactNode; openRow?: string | null; inline?: boolean; scope?: number }) {
  const [own, setOwn] = useState<OpenState>({ scope, row: null });
  const controlled = openRow !== undefined;
  const shown = controlled ? openRow : own.scope === scope ? own.row : null;
  const value = useMemo<MatchUi>(
    () => ({
      openRow: shown,
      setOpenRow: controlled ? noop : (row) => setOwn({ scope, row }),
      closeRow: controlled ? noop : (row) => setOwn((s) => closedState(s, scope, row)),
      inline,
    }),
    [shown, controlled, inline, scope],
  );
  return <MatchUiContext.Provider value={value}>{children}</MatchUiContext.Provider>;
}

/** A div that is also the provider: one reading pane and its question, with the open list they share. */
export function MatchUiScope({ className, scope, children }: { className?: string; scope: number; children?: ReactNode }) {
  return (
    <MatchUiProvider scope={scope}>
      <div className={className}>{children}</div>
    </MatchUiProvider>
  );
}

/** Whether a provider above shares the open list. A matching item with none (the warm-up, a listening page) makes its own. */
export function useHasMatchUi(): boolean {
  return useContext(MatchUiContext) !== null;
}

/**
 * The row a list of choices answers when the rows are the cards of the text (headings to texts, 2026-12-14 look):
 * the row whose card slot was clicked (the open row), else the first row without a choice, else the first row.
 */
export function currentRow(rowIds: readonly string[], matches: Readonly<Record<string, string>>, openRow: string | null): string | null {
  if (openRow !== null && rowIds.includes(openRow)) return openRow;
  return rowIds.find((id) => !matches[id]) ?? rowIds[0] ?? null;
}

/** The row after `from` that has no choice yet (wrapping round), or `from` itself when every other row has one. */
export function nextEmptyRow(rowIds: readonly string[], matches: Readonly<Record<string, string>>, from: string): string {
  const at = rowIds.indexOf(from);
  for (let step = 1; step < rowIds.length; step++) {
    const id = rowIds[(at + step) % rowIds.length];
    if (!matches[id]) return id;
  }
  return from;
}

export function useMatchUi(): MatchUi {
  const shared = useContext(MatchUiContext);
  const [own, setOwn] = useState<string | null>(null);
  return shared ?? { openRow: own, setOpenRow: setOwn, closeRow: (row) => setOwn((s) => (s === row ? null : s)), inline: false };
}

/**
 * A heading picked from the dropdown in a text's head: the answer after the pick (a heading another text holds stays there too, as in the list
 * beside the text) and the text that becomes current, the next one without a heading. Emptying the
 * text (null) moves nothing.
 */
export function pickForCard(
  matches: Readonly<Record<string, string>>,
  cardIds: readonly string[],
  rowId: string,
  targetId: string | null,
): { matches: Record<string, string>; next: string | null } {
  const after = withMatch({ ...matches }, rowId, targetId);
  return { matches: after, next: targetId === null ? null : nextEmptyRow(cardIds, after, rowId) };
}
