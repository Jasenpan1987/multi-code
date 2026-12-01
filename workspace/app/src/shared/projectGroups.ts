// The contact list grouped by project folder, and moving a project as one block.
//
// In `shared/` for the same reason as reorder.ts: the renderer draws the groups and the
// drop line, the main process applies a project move to the stored order, and both must
// get the same answer.
//
// There is still one stored order, the list in contacts.json. Projects, their order and
// the two sections are all read from it, so nothing migrates and the phone's flat list
// (aliveFirst) keeps working off the same order. A project is the exact `cwd` of its
// contacts, and its place is the place of its first contact.
//
// API
//
//   projectGroups(items, unread, fold, selectedId): GroupedList
//     `items` in stored order. Two sections: projects with a running session, then
//     "Stopped projects", each in stored order. Inside a project, running sessions
//     first, then stopped, each in stored order. `shown`, `visibleRows` and the
//     effective fold flags apply the folding rules and the one exception to them:
//     the selected session is never hidden.
//
//   moveProjectInOrder(ids, cwdOf, dragCwd, targetCwd, placeBefore): string[]
//     The stored order with all of dragCwd's contacts moved, as one block in their own
//     order, to sit right before or right after targetCwd's project. Same array back
//     when nothing would change, like moveInOrder.
//
//   newContactIndex(ids, cwdOf, cwd): number
//     Where a new contact goes in the stored order: the top of its project, or the
//     top of the list for a folder that has no project yet.
//
//   projectName(cwd): string     The folder's last part, the header's name.
//   EMPTY_FOLD                   The fold state before the builder folds anything.

/** What the builder folded and opened. Kept by main across restarts (T-1406). */
export interface FoldState {
  /** Projects (by cwd) whose header is folded. */
  folded: readonly string[];
  /** Projects (by cwd) whose "▸ N stopped" line is opened. */
  stoppedShown: readonly string[];
  /** Whether the "Stopped projects" section is open. Folded by default. */
  stoppedProjectsOpen: boolean;
}

export const EMPTY_FOLD: FoldState = {
  folded: [],
  stoppedShown: [],
  stoppedProjectsOpen: false,
};

/** The part of a contact grouping reads. `Instance` fits as it is. */
export interface GroupInput {
  id: string;
  cwd: string;
  status: "running" | "stopped";
  working?: boolean;
}

export interface ProjectGroup<T extends GroupInput> {
  cwd: string;
  /** The folder's last part. */
  name: string;
  /** Every session: running first, then stopped, each in stored order. */
  sessions: T[];
  /** The rows drawn, in that order, after the folding rules and the section's fold. */
  shown: T[];
  /** How many stopped rows the "▸ N stopped" line stands for; 0 means no line. */
  hiddenStopped: number;
  /** The stopped rows are opened, so the "▾ hide stopped" line is drawn. */
  stoppedOpen: boolean;
  /** False for a one-session project: its row stands alone, with no header. */
  hasHeader: boolean;
  /** The header is drawn folded. Always false without a header, and false while the
   *  selected session is inside, whatever the fold state says. */
  folded: boolean;
  /** Unread alerts over all its sessions, for the folded header. */
  unread: number;
  /** One of its running sessions is working, for the folded header's dot. */
  working: boolean;
}

export interface GroupedList<T extends GroupInput> {
  /** Projects with a running session, in stored order. */
  running: ProjectGroup<T>[];
  /** Projects with none, in stored order: the "Stopped projects" section. */
  stopped: ProjectGroup<T>[];
  /** The section is drawn open: the fold state's flag, or forced while the selected
   *  session is in it. */
  stoppedProjectsOpen: boolean;
  /** The session rows drawn, top to bottom: what Cmd+1…9 count. */
  visibleRows: string[];
  /** Every session in list order, as drawn with everything unfolded: what
   *  Option+Shift+Down/Up and the notes jump walk. */
  listOrder: string[];
}

/** A folder's last part: "/x/shop" and "/x/shop/" both give "shop". */
export function projectName(cwd: string): string {
  return cwd.split("/").filter((part) => part !== "").at(-1) ?? cwd;
}

/**
 * The contact list grouped by project, with what is shown under `fold`.
 *
 * Only a view of `items`, as aliveFirst is: nothing here reorders the stored list, so a
 * project whose last session stops drops to "Stopped projects" and comes back to the
 * same place when one starts again.
 *
 * The selected session is never hidden. When a fold would hide it, the result opens it
 * (its project's header, the "Stopped projects" section) without touching `fold`: that
 * is the builder's, and comes back as it was once another session is selected. Stopped
 * rows are the exception to opening: the selected stopped row is shown among the running
 * ones and the rest stay behind "▸ N stopped", as in the mock, so that line still folds
 * and unfolds while one of them is selected.
 *
 * An alert never unfolds anything: unread counts only feed the totals.
 */
export function projectGroups<T extends GroupInput>(
  items: readonly T[],
  unread: ReadonlyMap<string, number>,
  fold: FoldState,
  selectedId: string | null
): GroupedList<T> {
  // A Map keeps insertion order, so each project lands where its first contact is.
  const byCwd = new Map<string, T[]>();
  for (const item of items) {
    const list = byCwd.get(item.cwd);
    if (list) list.push(item);
    else byCwd.set(item.cwd, [item]);
  }

  const isRunning = (s: T) => s.status === "running";
  const selected = items.find((s) => s.id === selectedId);
  const selectedProject = selected ? byCwd.get(selected.cwd) : undefined;
  const stoppedProjectsOpen =
    fold.stoppedProjectsOpen ||
    (selectedProject !== undefined && !selectedProject.some(isRunning));

  const folded = new Set(fold.folded);
  const stoppedShown = new Set(fold.stoppedShown);
  const running: ProjectGroup<T>[] = [];
  const stopped: ProjectGroup<T>[] = [];

  for (const [cwd, list] of byCwd) {
    const live = list.filter(isRunning);
    const dead = list.filter((s) => !isRunning(s));
    const sessions = [...live, ...dead];
    const inRunning = live.length > 0;
    const hasHeader = sessions.length > 1;
    const isFolded = hasHeader && folded.has(cwd) && list !== selectedProject;

    let shown: T[] = sessions;
    let hiddenStopped = 0;
    let stoppedOpen = false;
    if (isFolded) {
      shown = [];
    } else if (inRunning && dead.length > 0) {
      // Only a project with a running session folds its stopped rows; in "Stopped
      // projects" they are all the project has.
      if (stoppedShown.has(cwd)) {
        stoppedOpen = true;
      } else {
        const kept = dead.filter((s) => s.id === selectedId);
        shown = [...live, ...kept];
        hiddenStopped = dead.length - kept.length;
      }
    }
    if (!inRunning && !stoppedProjectsOpen) shown = [];

    (inRunning ? running : stopped).push({
      cwd,
      name: projectName(cwd),
      sessions,
      shown,
      hiddenStopped,
      stoppedOpen,
      hasHeader,
      folded: isFolded,
      unread: list.reduce((n, s) => n + (unread.get(s.id) ?? 0), 0),
      working: live.some((s) => s.working === true),
    });
  }

  const all = [...running, ...stopped];
  return {
    running,
    stopped,
    stoppedProjectsOpen,
    visibleRows: all.flatMap((g) => g.shown.map((s) => s.id)),
    listOrder: all.flatMap((g) => g.sessions.map((s) => s.id)),
  };
}

// Projects by their place: each cwd once, where its first id is. Ids with no cwd
// belong to no project and are skipped.
function projectOrder(ids: string[], cwdOf: (id: string) => string | undefined): string[] {
  const seen = new Set<string>();
  for (const id of ids) {
    const cwd = cwdOf(id);
    if (cwd !== undefined) seen.add(cwd);
  }
  return [...seen];
}

/**
 * Move every id of `dragCwd` so its project sits immediately before or after
 * `targetCwd`'s project, the moved ids keeping their own order and every other id
 * keeping its order too.
 *
 * A project's contacts need not sit together in the stored order (a session added
 * before grouping existed, or by today's drags), so "before" means right before the
 * target's first id, which is its place. "After" means right before the first id of
 * the project that follows the target, not after the target's last id: another
 * project's place can lie between the target's first and last ids, and landing past
 * it would show the dragged project one place too low.
 *
 * Returns the input array unchanged when the project order would stay the same, or the
 * arguments don't make sense, so a caller can compare by identity and skip persisting.
 * A drop in place of a project whose ids are scattered is a no-op too: gathering them
 * would change nothing on the sidebar, only the phone's flat list.
 */
export function moveProjectInOrder(
  ids: string[],
  cwdOf: (id: string) => string | undefined,
  dragCwd: string,
  targetCwd: string,
  placeBefore: boolean
): string[] {
  if (dragCwd === targetCwd) return ids;
  const block = ids.filter((id) => cwdOf(id) === dragCwd);
  const rest = ids.filter((id) => cwdOf(id) !== dragCwd);
  const targetAt = rest.findIndex((id) => cwdOf(id) === targetCwd);
  if (block.length === 0 || targetAt === -1) return ids;

  let insertAt = targetAt;
  if (!placeBefore) {
    const placed = new Set<string>();
    insertAt = rest.length;
    for (let i = 0; i < rest.length; i++) {
      const cwd = cwdOf(rest[i]);
      if (cwd === undefined || placed.has(cwd)) continue;
      placed.add(cwd);
      if (i > targetAt) {
        insertAt = i;
        break;
      }
    }
  }

  const next = [...rest];
  next.splice(insertAt, 0, ...block);

  const before = projectOrder(ids, cwdOf);
  const after = projectOrder(next, cwdOf);
  return after.every((cwd, i) => cwd === before[i]) ? ids : next;
}

/**
 * Where a new contact in `cwd` goes in the stored order: before the first contact of
 * its project, so it is the top of that project, or 0 for a folder with no project
 * yet, which then makes a project at the top.
 *
 * A new session runs, and a project's running sessions come first in stored order, so
 * the top of the stored project is the top of the drawn one too.
 */
export function newContactIndex(
  ids: string[],
  cwdOf: (id: string) => string | undefined,
  cwd: string
): number {
  const at = ids.findIndex((id) => cwdOf(id) === cwd);
  return at === -1 ? 0 : at;
}
