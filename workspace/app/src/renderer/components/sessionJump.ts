// Where a session gets selected from, and whether that opens what folds it away (epic
// projects, Story B6). A click on a row needs nothing: the row is in sight. So does a
// Cmd digit, which only rows in sight have. Every other way of selecting a session
// can land on one folded away (its project's header, "Stopped projects"), and opens
// what hides it, as the builder would by hand: Option+Shift+Down/Up, the "N notes"
// jump, the startup notes bar, the secretary bar, New's "Go to it", and a new
// session that lands in a folded project. The fold the builder chose otherwise
// stands: a folded header that holds the selected session only marks it.

import { revealSession, type FoldState, type GroupInput } from "../../shared/projectGroups";

export type SelectSource =
  | "row"
  | "digit"
  | "unread"
  | "notes"
  | "startup-notes"
  | "secretary"
  | "go-to"
  | "new";

/** Whether selecting a session this way opens what folds it away. */
export function revealsOn(source: SelectSource): boolean {
  return source !== "row" && source !== "digit";
}

/**
 * The fold state once session `id` is selected from `source`: what hides it opened
 * when the source reveals (revealSession), else `fold` itself. The same object back
 * when nothing changes, so the caller saves nothing.
 */
export function foldForSelect(
  fold: FoldState,
  items: readonly GroupInput[],
  id: string,
  source: SelectSource
): FoldState {
  return revealsOn(source) ? revealSession(fold, items, id) : fold;
}

/**
 * A count of selections: every way of selecting a session takes the next number,
 * plain row clicks too, so a jump can tell whether it has been overtaken.
 */
export interface SelectionSeq {
  /** The number of the latest selection. */
  current(): number;
  /** Takes the next number, for a selection starting now, and returns it. */
  next(): number;
}

/**
 * A jump: open what folds the session away, then select it, unless the builder has
 * selected something else while the folds were being saved (a row click, a digit,
 * another jump). A late jump then drops its select and focus rather than taking the
 * builder back. Resolves to whether it selected.
 */
export async function jumpUnlessOvertaken(
  seq: SelectionSeq,
  reveal: () => Promise<void>,
  select: () => void
): Promise<boolean> {
  const mine = seq.next();
  await reveal();
  if (seq.current() !== mine) return false;
  select();
  return true;
}
