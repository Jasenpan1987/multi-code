// What the sidebar's project groups say, and the fold changes a click makes (epic
// projects, docs/specs/projects/prd.md Part B). The grouping itself, what is shown and
// what is folded away, is shared/projectGroups.ts; this is the part only the sidebar
// needs, out of ContactList so it can be tested without a DOM.

import { projectName, type FoldState } from "../../shared/projectGroups";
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
 * The small line under a one-session project's row: the project's name, or null when
 * it is the session's name already.
 */
export function soloProjectLine(session: { name: string; cwd: string }): string | null {
  const project = projectName(session.cwd);
  return project === session.name ? null : project;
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
