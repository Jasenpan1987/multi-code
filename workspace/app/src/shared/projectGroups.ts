// The contact list grouped by project folder, and moving a project as one block.
//
// In `shared/` for the same reason as reorder.ts: the renderer draws the groups and the
// drop line, the main process applies a project move to the stored order, and both must
// get the same answer.
//
// There is still one stored order, the list in contacts.json. Projects, their order and
// the two sections are all read from it, so nothing migrates and the phone's flat list
// (aliveFirst) keeps working off the same order. A project is the exact `cwd` of its
// contacts, or for a contact in a linked git worktree its repository's main folder
// (`projectCwd`, PRD v1.3): projectOf. Its place is the place of its first contact.
//
// API
//
//   projectGroups(items, unread, fold, selectedId): GroupedList
//     `items` in stored order. Two sections: projects with a running session, then
//     "Stopped projects", each in stored order. Inside a project, running sessions
//     first, then stopped, each in stored order. `shown` and `visibleRows` apply the
//     builder's folds as they are; a fold that hides the selected session is reported
//     (`holdsSelected`, `stoppedHoldsSelected`), not opened. The one exception: the
//     selected stopped session of a running project is drawn under its running rows.
//
//   revealSession(fold, items, id): FoldState
//     The fold state with whatever hides `id` opened, for a session selected by a jump
//     (unread or notes keys, the notes bar, Go to it, a new session in a folded
//     project). Same object back when nothing hides it, so a caller can skip saving.
//
//   moveProjectInOrder(ids, cwdOf, dragCwd, targetCwd, placeBefore): string[]
//     The stored order with all of dragCwd's contacts moved, as one block in their own
//     order, to sit right before or right after targetCwd's project. Same array back
//     when nothing would change, like moveInOrder.
//
//   moveInProject(ids, cwdOf, dragId, targetId, placeBefore): string[]
//     One session's drag inside its project: the project's contacts reordered among
//     the stored places they already hold, so the project keeps its place. Same array
//     back for a no-op or a drag across projects, which is refused.
//
//   newContactIndex(ids, cwdOf, cwd): number
//     Where a new contact goes in the stored order: the top of its project, or the
//     top of the list for a folder that has no project yet.
//
//   orderAfterRemove(ids, cwdOf, removedId): string[]
//     The stored order without removedId, its project keeping its place: a project's
//     first contact removed, the project's next one takes its slot.
//
//   projectOf(item): string      The project a contact is in: projectCwd, else cwd.
//   projectName(cwd): string     The folder's last part, the header's name.
//   EMPTY_FOLD                   The fold state before the builder folds anything.

import { moveInOrder } from "./reorder";

/** What the builder folded and opened. Kept by main across restarts (T-1406). */
export interface FoldState {
  /** Projects (by cwd) whose header is folded. */
  folded: readonly string[];
  /** Projects (by cwd) whose stopped sessions are shown ("N stopped" clicked). */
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
  /** The repository's main folder when `cwd` is a linked git worktree. */
  projectCwd?: string;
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
  /** How many stopped rows the shut "N stopped" line hides (a selected one is drawn);
   *  0 with `stoppedOpen` false means the line isn't drawn. Its label counts every
   *  stopped session (projectBody). */
  hiddenStopped: number;
  /** The stopped rows are shown, under the open "N stopped" line. */
  stoppedOpen: boolean;
  /** The header is drawn folded: the builder's fold, also with the selected session
   *  inside. Every project has a header, a one-session project too (PRD v1.7). */
  folded: boolean;
  /** The selected session is one of `sessions` but not drawn: a folded header marks it.
   *  Also true inside a closed "Stopped projects", whose label marks it instead
   *  (`stoppedHoldsSelected`). */
  holdsSelected: boolean;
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
  /** The section is drawn open: the fold state's flag as it is. */
  stoppedProjectsOpen: boolean;
  /** The section is closed and the selected session is in it: its label marks it. */
  stoppedHoldsSelected: boolean;
  /** The session rows drawn, top to bottom: what Cmd+1…9 count. */
  visibleRows: string[];
  /** Every session in list order, as drawn with everything unfolded: what
   *  Option+Shift+Down/Up and the notes jump walk. */
  listOrder: string[];
}

// How many names of a folder must share a prefix before it greys. Fewer, and the
// prefix is part of what tells them apart.
export const SHARED_PREFIX_MIN = 5;

/**
 * The grey prefix length for each name, computed over one folder's names: the
 * longest prefix ending in "-" that `min` or more of the names start with (by default
 * SHARED_PREFIX_MIN), and that is shorter than the name, so a name never greys whole.
 */
export function sharedPrefixLengths(
  names: readonly string[],
  min = SHARED_PREFIX_MIN
): Map<string, number> {
  const counts = new Map<string, number>();
  // Each name's prefixes, shortest first, kept for the second pass.
  const prefixesOf = names.map((name) => {
    const prefixes: string[] = [];
    for (let end = name.indexOf("-") + 1; end > 0; end = name.indexOf("-", end) + 1) {
      const prefix = name.slice(0, end);
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
      prefixes.push(prefix);
    }
    return prefixes;
  });
  const lengths = new Map<string, number>();
  names.forEach((name, i) => {
    let length = 0;
    const prefixes = prefixesOf[i];
    for (let j = prefixes.length - 1; j >= 0; j--) {
      const prefix = prefixes[j];
      if (prefix.length < name.length && (counts.get(prefix) ?? 0) >= min) {
        length = prefix.length;
        break;
      }
    }
    lengths.set(name, length);
  });
  return lengths;
}

/** A folder's last part: "/x/shop" and "/x/shop/" both give "shop". */
/** The project a contact is in: its repository's main folder for a worktree, else its
 *  own folder. What callers of the `cwdOf` functions below pass as the project. */
export function projectOf(item: { cwd: string; projectCwd?: string }): string {
  return item.projectCwd ?? item.cwd;
}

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
 * The builder's folds win, also over the selected session: a click on the header or the
 * "Stopped projects" label that holds it folds it as it would any other, and the result
 * says what holds it so the UI can mark that header or label. Opening what hides a
 * session is revealSession's, called where a session gets selected without a click on
 * its row. One exception, as in the mock: a running project's selected stopped session
 * is drawn while the rest stay behind the shut "N stopped" line (`hiddenStopped` not
 * counting it), so that line opens and shuts as usual and needs no reveal.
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
    const project = projectOf(item);
    const list = byCwd.get(project);
    if (list) list.push(item);
    else byCwd.set(project, [item]);
  }

  const isRunning = (s: T) => s.status === "running";
  const selected = items.find((s) => s.id === selectedId);
  const selectedProject = selected ? byCwd.get(projectOf(selected)) : undefined;
  const stoppedProjectsOpen = fold.stoppedProjectsOpen;

  const folded = new Set(fold.folded);
  const stoppedShown = new Set(fold.stoppedShown);
  const running: ProjectGroup<T>[] = [];
  const stopped: ProjectGroup<T>[] = [];

  for (const [cwd, list] of byCwd) {
    const live = list.filter(isRunning);
    const dead = list.filter((s) => !isRunning(s));
    const sessions = [...live, ...dead];
    const inRunning = live.length > 0;
    const isFolded = folded.has(cwd);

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
      folded: isFolded,
      holdsSelected: list === selectedProject && !shown.some((s) => s.id === selectedId),
      unread: list.reduce((n, s) => n + (unread.get(s.id) ?? 0), 0),
      working: live.some((s) => s.working === true),
    });
  }

  const all = [...running, ...stopped];
  return {
    running,
    stopped,
    stoppedProjectsOpen,
    stoppedHoldsSelected:
      !stoppedProjectsOpen &&
      selectedProject !== undefined &&
      !selectedProject.some(isRunning),
    visibleRows: all.flatMap((g) => g.shown.map((s) => s.id)),
    listOrder: all.flatMap((g) => g.sessions.map((s) => s.id)),
  };
}

/**
 * The fold state with whatever hides session `id` opened: its project's header, and
 * "Stopped projects" when its project has nothing running. For a session selected by a
 * jump rather than a click on its row; the caller saves the result, so the session
 * stays in sight after it is left, as if the builder had opened the folds themselves.
 *
 * A stopped row behind "N stopped" needs nothing: projectGroups draws the selected
 * one.
 *
 * Returns `fold` itself when nothing hides the session, or it isn't in `items`, so a
 * caller can compare by identity and skip saving.
 */
export function revealSession(
  fold: FoldState,
  items: readonly GroupInput[],
  id: string
): FoldState {
  const session = items.find((s) => s.id === id);
  if (!session) return fold;
  const cwd = projectOf(session);
  const project = items.filter((s) => projectOf(s) === cwd);
  const unfold = fold.folded.includes(cwd);
  const openSection =
    !fold.stoppedProjectsOpen && !project.some((s) => s.status === "running");
  if (!unfold && !openSection) return fold;
  return {
    ...fold,
    folded: unfold ? fold.folded.filter((folder) => folder !== cwd) : fold.folded,
    stoppedProjectsOpen: fold.stoppedProjectsOpen || openSection,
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
 * Move session `dragId` right before or after `targetId`, both in one project, without
 * moving the project: its contacts are reordered among the places in the stored order
 * they already hold, and every other id stays where it is.
 *
 * moveInOrder on the whole list would move the project with its first contact: with
 * stored [A1, B1, A2], A1 dropped below A2 would give [B1, A2, A1], and project A,
 * placed by its first contact, would drop below B. Here it gives [A2, B1, A1].
 *
 * The phone's flat list (aliveFirst) reads the same order, so it shows the project's
 * sessions in the sidebar's new order too, with the other projects' rows unmoved.
 *
 * Returns the input array unchanged for a no-op, an unknown id, or a target in
 * another project, so a caller can compare by identity and skip persisting.
 */
export function moveInProject(
  ids: string[],
  cwdOf: (id: string) => string | undefined,
  dragId: string,
  targetId: string,
  placeBefore: boolean
): string[] {
  const cwd = cwdOf(dragId);
  if (cwd === undefined || cwdOf(targetId) !== cwd) return ids;
  if (!ids.includes(dragId) || !ids.includes(targetId)) return ids;
  const slots: number[] = [];
  ids.forEach((id, i) => {
    if (cwdOf(id) === cwd) slots.push(i);
  });
  const members = slots.map((i) => ids[i]);
  const reordered = moveInOrder(members, dragId, targetId, placeBefore);
  if (reordered === members) return ids;
  const next = [...ids];
  slots.forEach((slot, k) => {
    next[slot] = reordered[k];
  });
  return next;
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

/**
 * The stored order with `removedId` gone, and its project still in its place.
 *
 * A project's place is its first contact's, so dropping that contact alone would move
 * the project to where its next one sits: with stored [A1, B1, A2, C1], removing A1
 * would give [B1, A2, C1], and A would drop below B. Here the project's next contact
 * moves into the removed slot instead, [A2, B1, C1], and every other id keeps its
 * order. A contact that isn't its project's first, or is its project's last, is just
 * dropped.
 *
 * Returns the input array unchanged for an id that isn't in it.
 */
export function orderAfterRemove(
  ids: string[],
  cwdOf: (id: string) => string | undefined,
  removedId: string
): string[] {
  const at = ids.indexOf(removedId);
  if (at === -1) return ids;
  const cwd = cwdOf(removedId);
  const first = cwd !== undefined && ids.findIndex((id) => cwdOf(id) === cwd) === at;
  const heir = first ? ids.findIndex((id, i) => i > at && cwdOf(id) === cwd) : -1;
  const next = [...ids];
  if (heir === -1) {
    next.splice(at, 1);
  } else {
    next[at] = ids[heir];
    next.splice(heir, 1);
  }
  return next;
}
