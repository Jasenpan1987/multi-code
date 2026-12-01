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
