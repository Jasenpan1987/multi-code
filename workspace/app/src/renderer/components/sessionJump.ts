// Where a session gets selected from, and whether that opens what folds it away (epic
// projects, Story B6). A click on a row needs nothing: the row is in sight. So does a
// Cmd digit, which only rows in sight have. Every other way of selecting a session
// can land on one folded away (its project's header, "Stopped projects"), and opens
// what hides it, as the builder would by hand: Option+Shift+Down/Up, the "N notes"
// jump, the startup notes bar, the secretary bar, New's "Go to it", and a new
// session that lands in a folded project. The fold the builder chose otherwise
// stands: a folded header that holds the selected session only marks it.

import {
  projectOf,
  revealSession,
  type FoldState,
  type GroupInput,
} from "../../shared/projectGroups";

export type SelectSource =
  | "row"
  | "digit"
  | "unread"
  | "notes"
  | "startup-notes"
  | "secretary"
  | "go-to"
  | "new"
  // A pick in the search box (epic session-search).
  | "search";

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

/** The class xterm.js gives the textarea that takes a terminal's keys. */
const TERMINAL_INPUT = "xterm-helper-textarea";

/**
 * Whether a jump takes the focus from `focused` as it starts: only from a terminal's
 * input. Otherwise what is typed while the folds save (Option+Shift+Down, then Enter)
 * goes into the session being left, where an Enter can send or answer. A dialog's
 * field, or anything else, keeps it.
 */
export function leavesAtJumpStart(focused: Pick<Element, "classList"> | null): boolean {
  return focused?.classList.contains(TERMINAL_INPUT) ?? false;
}

/**
 * A jump's second reveal (jumpUnlessOvertaken), on `now`, the folds as they are once
 * its first change is saved: what hides session `id` opened again, by the list as it
 * is now, since the list may have changed during the save (its project went to the
 * closed "Stopped projects" when its last running session exited). Unless the
 * builder has since folded it away themselves: folded its project, or closed
 * "Stopped projects" with it in there. Their fold is the newer choice and stands, so
 * `now` comes back as it is. A fold of anything else leaves the reveal to go on.
 * `since` is the state the jump's first change saved.
 */
export function revealAgain(
  since: FoldState,
  now: FoldState,
  items: readonly GroupInput[],
  id: string,
  source: SelectSource
): FoldState {
  const session = items.find((s) => s.id === id);
  if (!session) return now;
  const project = projectOf(session);
  const foldedIt = !since.folded.includes(project) && now.folded.includes(project);
  const inStopped = !items.some((s) => projectOf(s) === project && s.status === "running");
  const closedIt = since.stoppedProjectsOpen && !now.stoppedProjectsOpen && inStopped;
  if (foldedIt || closedIt) return now;
  return foldForSelect(now, items, id, source);
}

/** A jump still saving its folds: its target and its selection's number. */
export interface PendingJump {
  id: string;
  seq: number;
}

/**
 * The session the next Option+Shift+Down/Up or "N notes" jump counts from: the target
 * of a jump still saving its folds, while it is the latest selection and still in the
 * list (`listed`), else the one shown. So two quick presses go to the next session
 * and the one after, rather than to the same one twice; and a target removed while
 * its jump waits (which won't be selected) doesn't send the next press back to the
 * top.
 */
export function jumpFrom(
  pending: PendingJump | null,
  latest: number,
  selectedId: string | null,
  listed: (id: string) => boolean
): string | null {
  return pending && pending.seq === latest && listed(pending.id) ? pending.id : selectedId;
}

/** What a jump does, in order (jumpUnlessOvertaken). */
export interface JumpSteps {
  /** Where the jump marks itself while it saves (jumpFrom); a React ref will do. */
  pending: { current: PendingJump | null };
  /** Takes the focus from the terminal that has it, if one does (leavesAtJumpStart). */
  leave: () => void;
  /**
   * Applies `change` to the latest folds and saves the result (App's updateFold).
   * Resolves once saved, to false when main refused the save.
   */
  changeFold: (change: (fold: FoldState) => FoldState) => Promise<boolean>;
  /** The session list as it is now. */
  items: () => readonly GroupInput[];
  /** Shows the session. */
  select: () => void;
  /** Whether a dialog is open over the window: the note editor, New, Duplicate, a confirm. */
  dialogOpen: () => boolean;
  /** Gives the shown session's terminal the focus. */
  focus: () => void;
}

/**
 * A jump to session `id`: open what folds it away (foldForSelect), then select it,
 * unless the builder has selected something else while the folds were being saved (a
 * row click, a digit, another jump). A late jump then drops its select and focus
 * rather than taking the builder back. The terminal being left loses the focus at
 * once, so nothing typed meanwhile reaches it.
 *
 * Once saved, the jump reveals once more (revealAgain), on the folds as they are
 * then: the list may have changed during the save. Only once: the list may change
 * again, and a jump never loops. Not after a refused save, which App has told the
 * builder about; the jump still selects.
 *
 * A session removed while the folds saved isn't selected (that would show an empty
 * pane): the selection stays where it was. A dialog open by the time it selects
 * keeps the focus: the session is shown behind it, and what the builder types still
 * goes into the dialog. Resolves to whether it selected.
 */
export async function jumpUnlessOvertaken(
  seq: SelectionSeq,
  id: string,
  source: SelectSource,
  steps: JumpSteps
): Promise<boolean> {
  const mine = seq.next();
  steps.pending.current = { id, seq: mine };
  try {
    steps.leave();
    // What the first change asked to save; unset if it never ran.
    const first: { fold?: FoldState } = {};
    const saved = await steps.changeFold((f) => {
      first.fold = foldForSelect(f, steps.items(), id, source);
      return first.fold;
    });
    if (seq.current() !== mine) return false;
    const since = first.fold;
    if (saved && since) {
      await steps.changeFold((f) => revealAgain(since, f, steps.items(), id, source));
      if (seq.current() !== mine) return false;
    }
    if (!steps.items().some((s) => s.id === id)) return false;
    steps.select();
    if (!steps.dialogOpen()) steps.focus();
    return true;
  } finally {
    if (steps.pending.current?.seq === mine) steps.pending.current = null;
  }
}

/**
 * Whether a terminal focus put off to the next frame still goes ahead: not with a
 * dialog open, and not once something else took the focus after it was asked for
 * (`asked`: what held the focus then). A window behind others draws no frames, so
 * that frame can come seconds late: QA saw an alias typed into a reopened New go to
 * the terminal behind it, Enter and all.
 */
export function focusStillWanted(
  asked: Element | null,
  now: Element | null,
  body: Element,
  dialogOpen: boolean
): boolean {
  if (dialogOpen) return false;
  return now === null || now === body || now === asked;
}
