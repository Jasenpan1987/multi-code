// The New dialog's folder browser without React (projects PRD, Stories A1, A3, A4,
// A7): the rows one listing shows for what is typed, the row highlighted first, the
// path line, a row's Multi-Code tag, and what each key in the Project box does.
// FolderBrowser draws these and runs the actions. Filtering, ranking, the grey
// prefix and reading the box as a path are folderFilter's.
//
// Paths here are absolute, with no trailing "/" ("/" for the root), as listFolder
// and readQuery give them.

import type { BackendName, FolderEntry, FolderListing, Instance } from "../../shared/types";
import { backendLabel } from "./duplicateOptions";
import { filterFolders } from "./folderFilter";

export function joinPath(folder: string, name: string): string {
  return folder === "/" ? `/${name}` : `${folder}/${name}`;
}

// Null at the root: going up stops there.
export function parentFolder(folder: string): string | null {
  if (folder === "/") return null;
  const cut = folder.lastIndexOf("/");
  return cut <= 0 ? "/" : folder.slice(0, cut);
}

export interface Crumb {
  label: string;
  path: string;
}

/**
 * The path line over the list: from "~" when the folder is in the home folder
 * (`~ / code / work`), else from the root (`/ Volumes / disk`). Each part names the
 * folder a click on it goes to.
 */
export function crumbsOf(folder: string, home: string | null): Crumb[] {
  const inHome =
    home !== null && home !== "/" && (folder === home || folder.startsWith(`${home}/`));
  let base = inHome ? home : "/";
  const crumbs: Crumb[] = [{ label: inHome ? "~" : "/", path: base }];
  for (const part of folder.slice(inHome ? home.length : 0).split("/")) {
    if (!part) continue;
    base = joinPath(base, part);
    crumbs.push({ label: part, path: base });
  }
  return crumbs;
}

export interface BrowserRow {
  // The row's folder, also its key.
  path: string;
  // "self" is "Use this folder", the listed folder itself.
  kind: "self" | "folder";
  // The folder's name. For "self", what "Use this folder:" names: "Home" for the
  // home folder, "/" for the root.
  name: string;
  // Null for "self".
  entry: FolderEntry | null;
  // From filterFolders: ranges of `name` to highlight, and the grey prefix's length.
  marks: Array<[number, number]>;
  prefixLength: number;
}

// What the list says instead of (or after) its rows.
export type BrowserNote =
  | { kind: "missing"; display: string }
  | { kind: "unreadable" }
  | { kind: "no-match"; display: string; filter: string }
  | { kind: "no-folders" };

export interface BrowserView {
  rows: BrowserRow[];
  // Drawn above the first folder row; null when there is none.
  heading: string | null;
  note: BrowserNote | null;
  // The row highlighted until the builder moves the highlight; -1 for none.
  firstHighlight: number;
}

// How the Project box reads, as folderFilter's readQuery returns it.
export interface BoxReading {
  folder: string;
  filter: string;
  isPath: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The rows `listing` (the listing of `read.folder`) shows for the box's text.
 *
 * With nothing typed after the folder, "Use this folder" comes first, then every
 * folder, most recently changed first. Otherwise the folders filterFolders keeps,
 * in its order.
 *
 * The first highlight is the row Enter and Create act on: a folder named exactly as
 * typed, so a pasted or browsed path means that folder however the ranking places
 * it; "Use this folder" for a typed path that ends in "/", which names the folder;
 * no row for a typed path whose last part names no row (a hidden folder, or one
 * that isn't there), so Create acts on the typed path itself, starting there or
 * refusing a mistyped one instead of starting in a near miss (`/work/pay` is not
 * `/work/payments-api`; ↓ picks a match); else, for a filter, the first folder.
 */
export function browserView(listing: FolderListing, read: BoxReading): BrowserView {
  if (listing.kind === "missing") {
    return { rows: [], heading: null, note: { kind: "missing", display: listing.display }, firstHighlight: -1 };
  }
  if (listing.kind === "unreadable") {
    return { rows: [], heading: null, note: { kind: "unreadable" }, firstHighlight: -1 };
  }
  const typed = read.filter.trim();
  const { items, lettersInOrder } = filterFolders(listing.entries, read.filter);
  const rows: BrowserRow[] = [];
  if (!typed) {
    const name = listing.display === "~" ? "Home" : read.folder === "/" ? "/" : read.folder.slice(read.folder.lastIndexOf("/") + 1);
    rows.push({ path: read.folder, kind: "self", name, entry: null, marks: [], prefixLength: 0 });
  }
  for (const item of items) {
    rows.push({
      path: joinPath(read.folder, item.entry.name),
      kind: "folder",
      name: item.entry.name,
      entry: item.entry,
      marks: item.marks,
      prefixLength: item.prefixLength,
    });
  }

  let heading: string | null = null;
  if (items.length > 0) {
    heading = !typed
      ? `${plural(items.length, "folder", "folders")} · most recently changed first`
      : lettersInOrder
        ? "Letters in this order"
        : plural(items.length, "match", "matches");
  }
  let note: BrowserNote | null = null;
  if (typed && items.length === 0) note = { kind: "no-match", display: listing.display, filter: typed };
  else if (!typed && items.length === 0) note = { kind: "no-folders" };

  return { rows, heading, note, firstHighlight: firstHighlight(rows, typed, read.isPath) };
}

// The row named `typed`: as typed, else in any case.
function namedRow<T extends { name: string }>(rows: T[], typed: string): number {
  const at = rows.findIndex((r) => r.name === typed);
  if (at >= 0) return at;
  const lower = typed.toLowerCase();
  return rows.findIndex((r) => r.name.toLowerCase() === lower);
}

function firstHighlight(rows: BrowserRow[], typed: string, isPath: boolean): number {
  if (rows.length === 0) return -1;
  if (typed) {
    const at = namedRow(rows, typed);
    if (at >= 0) return at;
    return isPath ? -1 : 0;
  }
  // Nothing typed after the folder: rows[0] is "Use this folder".
  if (isPath || rows.length === 1) return 0;
  return 1;
}

// The row highlighted: the one of the folder `key` names (null: the view's first
// highlight); -1 for none, and before the listing is in.
export function highlightIndex(view: BrowserView | null, key: string | null): number {
  if (!view) return -1;
  return key === null ? view.firstHighlight : view.rows.findIndex((r) => r.path === key);
}

// A highlight key no row has: nothing highlighted.
export const NO_ROW = "";

/**
 * The highlight a start being checked keeps: the folder highlighted as it was asked
 * for, kept as one the builder moved to (`key` itself if they did), or NO_ROW for
 * none. A listing read meanwhile, with newer folders or one gone, then can't move
 * the start's target.
 */
export function pinHighlight(key: string | null, row: BrowserRow | undefined): string {
  return key ?? row?.path ?? NO_ROW;
}

/**
 * Starts the session, then saves the pick (where the next New opens): only a start
 * that went through moves it. A start that fails rejects, and nothing is saved; one
 * that made the contact but whose session was refused (an old OpenCode, a missing
 * CLI or folder) resolves to false, and nothing is saved either.
 */
export async function startThenRemember(
  start: () => void | boolean | Promise<void | boolean>,
  remember: () => void
): Promise<void> {
  if ((await start()) !== false) remember();
}

// The highlight after ↓ (1) or ↑ (-1); from no highlight, either takes the first row.
export function moveHighlight(current: number, count: number, step: 1 | -1): number {
  if (count === 0) return -1;
  if (current < 0) return 0;
  return Math.min(count - 1, Math.max(0, current + step));
}

// The folder the box's text names, for Create with no row highlighted.
export function typedFolder(read: BoxReading): string {
  return read.filter.trim() ? joinPath(read.folder, read.filter) : read.folder;
}

/**
 * What Create, and Enter with no row highlighted, act on: the highlighted row's
 * folder; else a Browse… pick, exactly as picked (a hidden folder has no row, and a
 * name may end in a space, which the box's reading trims) while the box still holds
 * it; else the folder a typed path names; else nothing.
 */
export function browserTarget(
  row: BrowserRow | undefined,
  picked: string | null,
  query: string,
  read: BoxReading | null
): string | null {
  if (row) return row.path;
  if (picked !== null && picked === query) return picked;
  return read?.isPath ? typedFolder(read) : null;
}

// The box's text with its last part replaced by `name` and a "/": what →, Tab or `›`
// make of a typed path.
export function completePath(query: string, name: string): string {
  const text = query.trim();
  if (text === "~") return `~/${name}/`;
  return `${text.slice(0, text.lastIndexOf("/") + 1)}${name}/`;
}

// Whether →, Tab and `›` can go into the row: a folder with folders in it.
export function canGoIn(row: BrowserRow | undefined): row is BrowserRow & { entry: FolderEntry } {
  return row?.kind === "folder" && row.entry !== null && row.entry.hasFolders;
}

/**
 * A project, as Story A5 defines it: a git repo, or a folder with no folders in it.
 * A macOS-protected folder is listed unread, as isRepo false and hasFolders true,
 * so it is never one: picking it goes in.
 */
export function isProject(entry: FolderEntry): boolean {
  return entry.isRepo || !entry.hasFolders;
}

/**
 * What Enter or a click on a row does (Story A5): "start" picks the folder to start
 * a session in, as Create does; "in" goes into it. "Use this folder" and a project
 * start; any other folder opens. Also which rows have a Start button.
 */
export function rowAction(row: BrowserRow): "in" | "start" {
  return row.entry === null || isProject(row.entry) ? "start" : "in";
}

// The session a pick of `folder` would duplicate: the first contact there running
// with the chosen backend (Story A6). Null when there is none.
export function runningAt(
  byFolder: Map<string, Instance[]>,
  folder: string,
  backend: BackendName
): Instance | null {
  return byFolder.get(folderKey(folder))?.find((c) => c.status === "running" && c.backend === backend) ?? null;
}

/**
 * What picking `folder` does (Story A6), from the session running there with the
 * chosen backend, the folder whose "already running" question is showing, and the
 * folder the builder chose Start another for. "ask" shows the question and starts
 * nothing; while it shows, picking the folder again (Enter, Create) is "go-to", so
 * two Enters never start a second session; "start" goes ahead, under today's alias
 * rule.
 */
export function pickAction(
  folder: string,
  running: Instance | null,
  askingFor: string | null,
  anotherFor: string | null
): "start" | "ask" | "go-to" {
  if (anotherFor === folder) return "start";
  if (askingFor === folder) return "go-to";
  return running ? "ask" : "start";
}

export interface NameSegment {
  text: string;
  grey: boolean;
  mark: boolean;
}

// A folder name cut where the grey prefix ends and where each mark starts and ends.
export function nameSegments(
  name: string,
  marks: Array<[number, number]>,
  prefixLength: number
): NameSegment[] {
  const cuts = new Set([0, name.length, prefixLength]);
  for (const [start, end] of marks) {
    cuts.add(start);
    cuts.add(end);
  }
  const at = [...cuts].filter((c) => c >= 0 && c <= name.length).sort((a, b) => a - b);
  const segments: NameSegment[] = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const [start, end] = [at[i], at[i + 1]];
    if (start === end) continue;
    segments.push({
      text: name.slice(start, end),
      grey: start < prefixLength,
      mark: marks.some(([a, b]) => start >= a && end <= b),
    });
  }
  return segments;
}

// A cwd as a key: no trailing "/".
const folderKey = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

export function contactsByFolder(instances: Instance[]): Map<string, Instance[]> {
  const byFolder = new Map<string, Instance[]>();
  for (const inst of instances) {
    const key = folderKey(inst.cwd);
    const list = byFolder.get(key);
    if (list) list.push(inst);
    else byFolder.set(key, [inst]);
  }
  return byFolder;
}

export interface ContactTag {
  text: string;
  // A session with the chosen backend runs in the folder.
  running: boolean;
  // The hover: one line per contact.
  title: string;
}

// The tag of a row whose folder has contacts: "● running" while one with the chosen
// backend runs there, else how many there are. Null with none.
export function contactTag(
  byFolder: Map<string, Instance[]>,
  folder: string,
  backend: BackendName
): ContactTag | null {
  const here = byFolder.get(folderKey(folder));
  if (!here || here.length === 0) return null;
  const running = here.some((c) => c.status === "running" && c.backend === backend);
  return {
    text: running ? "● running" : `${here.length} in Multi-Code`,
    running,
    title: here
      .map((c) => `${c.name}: ${backendLabel(c.backend)}, ${c.status === "running" ? "running" : "stopped"}`)
      .join("\n"),
  };
}

export interface BoxKey {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isComposing: boolean;
  keyCode: number;
  // A held key's repeat.
  repeat: boolean;
}

// "none": the key is the browser's but does nothing now (← or ⌫ at the root; a held
// Enter).
// "question" and "question-last": to the "already running" question's first and
// last button.
export type BoxIntent = "next" | "previous" | "in" | "up" | "enter" | "question" | "question-last" | "none";

/**
 * What a key in the Project box does; null leaves it to the box. Nothing while an
 * input method is composing: its keys pick and commit its candidates. → goes in
 * only with the caret at the end, and ← and ⌫ go up only in an empty box, so both
 * still edit the text. Tab goes in only on a folder it can go into; else it moves
 * the focus on, as Shift+Tab does. Only a fresh Enter picks: a held one
 * would go on to answer the question it raised, and its repeats then reach whatever
 * has the focus next. While the question shows (`asking`), Tab and Shift+Tab go to
 * its buttons. While a start is checked (`starting`), the browser's keys do nothing,
 * as pointerActs: Tab moves the focus on as anywhere, and typing still edits the box
 * (Esc is the dialog's).
 */
export function boxIntent(
  k: BoxKey,
  box: { value: string; caretAtEnd: boolean },
  goIn: boolean,
  up: boolean,
  asking = false,
  starting = false
): BoxIntent | null {
  const intent = keyIntent(k, box, goIn, up, asking);
  if (!starting || intent === null) return intent;
  return k.key === "Tab" ? null : "none";
}

function keyIntent(
  k: BoxKey,
  box: { value: string; caretAtEnd: boolean },
  goIn: boolean,
  up: boolean,
  asking: boolean
): BoxIntent | null {
  // 229: the key an input method took, in browsers that report it without isComposing.
  if (k.isComposing || k.keyCode === 229) return null;
  if (k.metaKey || k.ctrlKey || k.altKey) return null;
  if (asking && k.key === "Tab") return k.shiftKey ? "question-last" : "question";
  switch (k.key) {
    case "ArrowDown":
      return "next";
    case "ArrowUp":
      return "previous";
    case "ArrowRight":
      return box.caretAtEnd && goIn ? "in" : null;
    case "Tab":
      return !k.shiftKey && goIn ? "in" : null;
    case "ArrowLeft":
    case "Backspace":
      if (box.value !== "") return null;
      return up ? "up" : "none";
    case "Enter":
      return k.repeat ? "none" : "enter";
    default:
      return null;
  }
}

// Whether a key closes the New dialog: Esc, wherever the focus is, even outside the
// dialog (Clone from Git opens with none of its fields focused). Not when an input
// method took it (229, as in boxIntent) to cancel what it is composing, nor when it
// is for a diff window (`inDiffWindow`), which can sit above the dialog and closes
// with its own Esc.
export function closesDialog(
  k: Pick<BoxKey, "key" | "isComposing" | "keyCode">,
  inDiffWindow: boolean
): boolean {
  return k.key === "Escape" && !k.isComposing && k.keyCode !== 229 && !inDiffWindow;
}

// Whether a key in the Alias box means Create: a fresh, plain Enter. Start another
// with no alias puts the cursor there mid-way through a keyboard flow (QA, T-1411).
// Not a held Enter's repeat (the Enter that chose Start another may still be down),
// nor one an input method took to end what it is composing (229, as in boxIntent).
export function submitsFromAlias(k: BoxKey): boolean {
  return (
    k.key === "Enter" &&
    !k.repeat &&
    !k.isComposing &&
    k.keyCode !== 229 &&
    !k.shiftKey &&
    !k.altKey &&
    !k.ctrlKey &&
    !k.metaKey
  );
}

// The "already running" question as a key, the same over renders while it asks
// about the same folder, backend and session (the dialog makes a new object each
// render): the focus goes to Go to it once, as it appears. Null with no question.
export function questionKeyOf(
  question: { path: string; backendLabel: string; name: string } | null
): string | null {
  return question ? `${question.path}\n${question.backendLabel}\n${question.name}` : null;
}

export type QuestionButton = "go-to" | "another";

// What the question's buttons keep about the focus: the question it was last given
// for, and which button holds it (null once the builder moved it elsewhere).
export interface QuestionFocus {
  key: string | null;
  held: QuestionButton | null;
}

/**
 * Whether a button of the question `key` (questionKeyOf) takes the focus as it
 * mounts: Go to it, the first time for each question; and, when the buttons are
 * drawn anew for the same one (the listing came in and the question moved under its
 * row), whichever of the two held the focus.
 */
export function questionMountFocus(
  state: QuestionFocus,
  key: string | null,
  button: QuestionButton
): { focus: boolean; next: QuestionFocus } {
  if (key === null) return { focus: false, next: state };
  if (state.key !== key) return { focus: button === "go-to", next: { key, held: "go-to" } };
  return { focus: state.held === button, next: state };
}

/**
 * Whether the pointer acts in the list or on the path line. Nothing while a start is
 * checked (`starting`): it is for the highlighted folder, and moving the highlight
 * would drop it, while a second pick would be refused (one start at a time). Else a
 * click (a row, its Start or `›`, a part of the path line) acts; a move moves the
 * highlight only when the pointer really moved (a list scrolled by the keys under a
 * still pointer must not take it back), and not while the question shows (`asking`).
 */
export function pointerActs(
  gesture: "click" | "move",
  { moved = true, starting, asking }: { moved?: boolean; starting: boolean; asking: boolean }
): boolean {
  if (starting) return false;
  return gesture === "click" || (moved && !asking);
}

// Where Tab (or Shift+Tab, `back`) goes from one of the question's buttons: Go to it,
// Start another, then the Project box, round and round.
export function questionTab(from: "go-to" | "another", back: boolean): "box" | "go-to" | "another" {
  if (from === "go-to") return back ? "box" : "another";
  return back ? "go-to" : "box";
}
