// What the sidebar's project groups say, and the fold changes a click makes (epic
// projects, docs/specs/projects/prd.md Part B). The grouping itself, what is shown and
// what is folded away, is shared/projectGroups.ts; this is the part only the sidebar
// needs, out of ContactList so it can be tested without a DOM.

import {
  moveProjectInOrder,
  projectName,
  projectOf,
  type FoldState,
  type GroupInput,
  type ProjectGroup,
} from "../../shared/projectGroups";
import type { BackendAvailability, BackendName } from "../../shared/types";
import { backendLabel, unavailableReason } from "./duplicateOptions";
import { sharedPrefixLengths } from "./folderFilter";
import { firstLine } from "./sessionNotes";

/** What a row's name reads, and whether it is a stand-in, drawn in grey italics. */
export interface RowName {
  text: string;
  placeholder: boolean;
}

/** The stand-in for a session that has no first message yet. */
export const NEW_SESSION = "New session";

/**
 * A session still named after its folder: it has no alias, or its alias is the
 * folder's name. Under a header such a name would only repeat the header's.
 */
export function namedAfterFolder(session: { alias?: string; cwd: string }): boolean {
  return !session.alias || session.alias === projectName(session.cwd);
}

/**
 * The name of a row under a project header: the session's own name, or, for one still
 * named after its folder, its first message, else "New session", both as stand-ins.
 * The first message is cut to its first line here too, so a row never wraps.
 */
export function memberRowName(session: {
  alias?: string;
  cwd: string;
  name: string;
  firstMessage?: string;
}): RowName {
  if (!namedAfterFolder(session)) return { text: session.name, placeholder: false };
  const first = firstLine(session.firstMessage ?? "");
  return { text: first || NEW_SESSION, placeholder: true };
}

/**
 * The small line under a one-session project's row: the project's name (the main
 * folder's, for a session in a worktree), or null when it is the session's name already.
 */
export function soloProjectLine(session: {
  name: string;
  cwd: string;
  projectCwd?: string;
}): string | null {
  const project = projectName(projectOf(session));
  return project === session.name ? null : project;
}

/**
 * The small grey tag after the name of a row in a git worktree (PRD v1.3, B1): the
 * worktree's folder name, drawn as "⑂ name". Null outside a worktree; "" (the mark
 * alone) when the row reads (`shown`) that folder's name already.
 */
export function worktreeTag(
  session: { cwd: string; projectCwd?: string },
  shown: string
): string | null {
  if (!session.projectCwd) return null;
  const folder = projectName(session.cwd);
  return folder === shown ? "" : folder;
}

/**
 * A project's name as the sidebar draws it: the start it shares with another
 * project's name, which gives way first when the name is cut, and the rest, which
 * tells the projects apart. `shared` is "" when no other project starts the same.
 */
export interface SplitName {
  shared: string;
  own: string;
}

/**
 * How to split each project name of the sidebar: at the longest start ending in "-"
 * that at least one other project's name has too, and shorter than the name. The
 * builder's repos share one long prefix; cut at the end, every header read the same.
 */
export function projectNameSplitter(names: readonly string[]): (name: string) => SplitName {
  const lengths = sharedPrefixLengths(names, 2);
  return (name) => {
    const at = lengths.get(name) ?? 0;
    return { shared: name.slice(0, at), own: name.slice(at) };
  };
}

/** The header button of a project with a running session that shows its stopped
 *  sessions, and its tooltip. */
export function showStoppedLabel(hidden: number): string {
  return `${hidden} stopped`;
}

export function showStoppedTitle(hidden: number): string {
  return hidden === 1 ? "Show the stopped session" : `Show the ${hidden} stopped sessions`;
}

/** The same button once they are shown. */
export const HIDE_STOPPED_LABEL = "hide stopped";
export const HIDE_STOPPED_TITLE = "Fold the stopped sessions away again";

/**
 * The unread alerts of a project's sessions that aren't drawn: the stopped ones
 * behind its "N stopped" button, for the small badge on it. A stopped session keeps
 * the alerts it had when it stopped, and nothing else would show them.
 */
export function hiddenUnread<T extends GroupInput>(
  group: ProjectGroup<T>,
  unread: ReadonlyMap<string, number>
): number {
  const shown = new Set(group.shown.map((s) => s.id));
  return group.sessions.reduce(
    (n, s) => n + (shown.has(s.id) ? 0 : (unread.get(s.id) ?? 0)),
    0
  );
}

/**
 * Whether dropping project `dragCwd` before or after `targetCwd` changes the order of
 * the projects of its section (`sectionCwds`, in drawn order). The stored order also
 * holds the other section's projects, so a move can change it and still leave the
 * section as it was: with stored [R1, S, R2] and R1 dropped before R2, S moves above
 * R1 but the running projects stay R1, R2. Such a drop sends nothing.
 */
export function projectDropChanges(
  ids: string[],
  cwdOf: (id: string) => string | undefined,
  sectionCwds: readonly string[],
  dragCwd: string,
  targetCwd: string,
  placeBefore: boolean
): boolean {
  const next = moveProjectInOrder(ids, cwdOf, dragCwd, targetCwd, placeBefore);
  if (next === ids) return false;
  const inSection = new Set(sectionCwds);
  const order: string[] = [];
  for (const id of next) {
    const cwd = cwdOf(id);
    if (cwd !== undefined && inSection.has(cwd) && !order.includes(cwd)) order.push(cwd);
  }
  return order.some((cwd, i) => cwd !== sectionCwds[i]);
}

/** One item of a "new session" menu: which tool, what it says, and whether it can. */
export interface NewSessionChoice {
  backend: BackendName;
  label: string;
  disabled: boolean;
  /** Why it can't, under the label; absent when it can. */
  detail?: string;
}

/**
 * "New Claude Code session" and "New OpenCode session", from a header's "+" and its
 * menu, or "… in <project>" from a one-session row's menu. A tool that can't start
 * (still being checked, not installed, too old) is offered disabled, with the reason.
 */
export function newSessionChoices(
  availability: Readonly<Record<BackendName, BackendAvailability | null>>,
  project?: string
): NewSessionChoice[] {
  return (["claude", "opencode"] as const).map((backend) => {
    const tool = backendLabel(backend);
    const reason = unavailableReason(tool, availability[backend]);
    return {
      backend,
      label: `New ${tool} session${project ? ` in ${project}` : ""}`,
      disabled: reason !== null,
      ...(reason !== null ? { detail: reason } : {}),
    };
  });
}

/** The tooltip of the "Stopped projects" label: what it holds. */
export function stoppedProjectsTitle(projects: readonly { sessions: readonly unknown[] }[]): string {
  const sessions = projects.reduce((n, p) => n + p.sessions.length, 0);
  return `${plural(projects.length, "project")}, ${plural(sessions, "session")}, none running`;
}

/** The tooltip of a project header: the folder, and that it holds the session shown. */
export function headerTitle(cwd: string, holdsSelected: boolean): string {
  return holdsSelected ? `${cwd}\nThe session shown is in here` : cwd;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// The fold changes. Each returns a new state for setSidebarFold, which replaces the
// whole state. A click is the only caller: an alert never changes the folds.

/** A click on a project's header: fold it, or unfold it. */
export function toggleProjectFold(fold: FoldState, cwd: string): FoldState {
  return {
    ...fold,
    folded: fold.folded.includes(cwd)
      ? fold.folded.filter((c) => c !== cwd)
      : [...fold.folded, cwd],
  };
}

/** The header's "N stopped" (shown: true) and "hide stopped" (shown: false). */
export function setStoppedShown(fold: FoldState, cwd: string, shown: boolean): FoldState {
  const others = fold.stoppedShown.filter((c) => c !== cwd);
  return { ...fold, stoppedShown: shown ? [...others, cwd] : others };
}

/** A click on the "Stopped projects" label. */
export function toggleStoppedProjects(fold: FoldState): FoldState {
  return { ...fold, stoppedProjectsOpen: !fold.stoppedProjectsOpen };
}

/**
 * A header's "Fold all other projects": every other project with a header folded,
 * this one unfolded. One-session projects have no header and stay off the list, so
 * one that gains a second session isn't folded by surprise.
 */
export function foldAllOthers(
  fold: FoldState,
  headerCwds: readonly string[],
  keepCwd: string
): FoldState {
  return { ...fold, folded: headerCwds.filter((cwd) => cwd !== keepCwd) };
}

/** A header's "Unfold all": every header, and "Stopped projects" too. */
export function unfoldAll(fold: FoldState): FoldState {
  return { ...fold, folded: [], stoppedProjectsOpen: true };
}
