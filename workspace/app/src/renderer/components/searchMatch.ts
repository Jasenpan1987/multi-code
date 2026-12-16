// The search box's matching and order (docs/specs/session-search/prd.md, Stories 2
// and 3; the mock .omt/probes/session-search/session-search.html). Pure, so the box
// itself only draws what these return.

import { projectName, projectOf } from "../../shared/projectGroups";
import { firstLine } from "./sessionNotes";
import { NEW_SESSION, memberRowName, namedAfterFolder, worktreeTag } from "./projectRows";
import type { BackendName, SaidHit } from "../../shared/types";
import { replyNeedle } from "../../shared/replyStart";

/** One session as the box searches and draws it. */
export interface SearchItem {
  id: string;
  /** The name its sidebar row draws (memberRowName). */
  name: string;
  /** The row draws a stand-in ("New session", or the first message) for a session
   *  still named after its folder. */
  placeholder: boolean;
  /** Its project's name, as the header draws it. */
  project: string;
  /** The project's folder, for its colour. */
  projectCwd: string;
  /** The worktree's folder name, as "⑂ name" after the row's name; "" when the
   *  name already reads it; absent outside a worktree. */
  worktree?: string;
  note?: string;
  /** Absent when the row's name is the first message already. */
  firstMessage?: string;
  lastSelectedAt?: number;
  unread: number;
}

/** The part of an `Instance` the box reads. */
export interface SearchSource {
  id: string;
  cwd: string;
  projectCwd?: string;
  alias?: string;
  name: string;
  note?: { text: string };
  firstMessage?: string;
  lastSelectedAt?: number;
}

/**
 * What the box searches, one per session, in `sessions`' order (the sidebar's list
 * order). `firstMessages` holds the first message of sessions main read it for beyond
 * the instance's own field (a row named by the builder); the instance's wins.
 */
export function searchItems(
  sessions: readonly SearchSource[],
  unread: ReadonlyMap<string, number>,
  firstMessages: ReadonlyMap<string, string> = new Map()
): SearchItem[] {
  return sessions.map((s) => {
    const row = memberRowName(s);
    const tag = worktreeTag(s, row.text);
    const first = firstLine(s.firstMessage ?? firstMessages.get(s.id) ?? "");
    return {
      id: s.id,
      name: row.text,
      placeholder: row.placeholder,
      project: projectName(projectOf(s)),
      projectCwd: projectOf(s),
      worktree: tag ?? undefined,
      note: s.note ? firstLine(s.note.text) : undefined,
      firstMessage: namedAfterFolder(s) || !first ? undefined : first,
      lastSelectedAt: s.lastSelectedAt,
      unread: unread.get(s.id) ?? 0,
    };
  });
}

/** The typed words: split on spaces, lower case. Empty for a blank box. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Most recently selected first; never selected after, in `items`' order. A stable
 * sort, so equal times keep the list's order.
 */
function byRecent<T extends { lastSelectedAt?: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (b.lastSelectedAt ?? 0) - (a.lastSelectedAt ?? 0));
}

/** The box with nothing typed. */
export interface EmptyList {
  /** Sessions with unread alerts, other than the one on screen. */
  waiting: SearchItem[];
  /** The rest, most recently selected first, the one on screen last. */
  recent: SearchItem[];
}

/**
 * The box with nothing typed (Story 2): the sessions waiting for the builder, then
 * the rest by when they were last selected, the one on screen last. So Enter at once
 * opens a session waiting, else the one selected before this.
 */
export function emptyList(items: readonly SearchItem[], selectedId: string | null): EmptyList {
  const others = byRecent(items.filter((i) => i.id !== selectedId));
  const shown = items.find((i) => i.id === selectedId);
  return {
    waiting: others.filter((i) => i.unread > 0),
    recent: [...others.filter((i) => i.unread === 0), ...(shown ? [shown] : [])],
  };
}

/** The fields a word can match in, in the order a tie between them goes. */
export type MatchField = "name" | "project" | "worktree" | "note" | "first message";

export interface SessionMatch {
  item: SearchItem;
  score: number;
  /** The field its second line shows, when a word matched outside the name and the
   *  project: those two are drawn on the first line already. */
  shown: Exclude<MatchField, "name" | "project"> | null;
}

function fieldsOf(item: SearchItem): [MatchField, string | undefined][] {
  return [
    // "New session" stands in for a name: typing "new" shouldn't list every new one.
    ["name", item.placeholder && item.name === NEW_SESSION ? undefined : item.name],
    ["project", item.project],
    ["worktree", item.worktree],
    ["note", item.note],
    ["first message", item.firstMessage],
  ];
}

/** A letter or digit of any script: what a word is made of. */
const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * Where `word` matches best in `text`: 3 at its start, 2 at the start of one of its
 * words, 1 anywhere, 0 not at all. Both in lower case.
 */
export function matchScore(text: string, word: string): number {
  let at = text.indexOf(word);
  if (at === -1) return 0;
  if (at === 0) return 3;
  let best = 1;
  while (at !== -1) {
    if (!WORD_CHAR.test(text[at - 1])) {
      best = 2;
      break;
    }
    at = text.indexOf(word, at + 1);
  }
  return best;
}

/**
 * The sessions every typed word matches, each in any of the fields (Story 3): the
 * best place of each word summed, highest first; ties by when last selected, then
 * the list's order.
 */
export function matchSessions(words: readonly string[], items: readonly SearchItem[]): SessionMatch[] {
  if (words.length === 0) return [];
  const out: SessionMatch[] = [];
  for (const item of byRecent(items)) {
    const fields = fieldsOf(item).map(([f, t]) => [f, t?.toLowerCase() ?? ""] as const);
    let score = 0;
    let shown: SessionMatch["shown"] = null;
    let all = true;
    for (const word of words) {
      let best = 0;
      let where: MatchField = "name";
      for (const [field, text] of fields) {
        const s = matchScore(text, word);
        if (s > best) {
          best = s;
          where = field;
        }
      }
      if (best === 0) {
        all = false;
        break;
      }
      score += best;
      if (!shown && where !== "name" && where !== "project") shown = where;
    }
    if (all) out.push({ item, score, shown });
  }
  // Stable: equal scores keep byRecent's order.
  return out.sort((a, b) => b.score - a.score);
}

/** The text of a field `shown` names, for the row's second line. */
export function shownText(match: SessionMatch): string {
  const { item, shown } = match;
  if (shown === "worktree") return `⑂ ${item.worktree ?? ""}`;
  if (shown === "note") return item.note ?? "";
  if (shown === "first message") return item.firstMessage ?? "";
  return "";
}

/** The label before a second line's text. */
export const SHOWN_LABEL: Record<NonNullable<SessionMatch["shown"]>, string> = {
  worktree: "Worktree",
  note: "Note",
  "first message": "First message",
};

/**
 * The parts of `text` the typed words cover, for the highlight: start and end of
 * each, in order, overlapping ones merged. Case is ignored.
 */
export function highlightRanges(text: string, words: readonly string[]): [number, number][] {
  const lower = text.toLowerCase();
  // Lower-casing keeps the length for the scripts typed here; if it ever doesn't,
  // the positions would point at the wrong letters, so mark nothing.
  if (lower.length !== text.length) return [];
  const marks: boolean[] = Array.from({ length: text.length }, () => false);
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + word.length)) {
      marks.fill(true, at, at + word.length);
    }
  }
  const ranges: [number, number][] = [];
  for (let i = 0; i < marks.length; i++) {
    if (!marks[i]) continue;
    const start = i;
    while (i < marks.length && marks[i]) i++;
    ranges.push([start, i]);
  }
  return ranges;
}

// How far before the first match a cut snippet starts, at most, in characters.
const SNIPPET_LEAD = 20;
// A match this close to the start shows the text from its start.
const SNIPPET_NEAR = 30;

/**
 * `text` on one line, with the first match in sight: from the start when the match is
 * near it, else from the start of a word a little before the match, after "…". The
 * row's own width cuts the end.
 */
export function snippet(text: string, words: readonly string[]): string {
  const line = text.replace(/\s+/g, " ").trim();
  const lower = line.toLowerCase();
  const hits = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  if (hits.length === 0) return line;
  const at = Math.min(...hits);
  if (at < SNIPPET_NEAR) return line;
  const space = line.lastIndexOf(" ", at - SNIPPET_LEAD);
  const start = space === -1 || space < at - 2 * SNIPPET_LEAD ? at - SNIPPET_LEAD : space + 1;
  return `…${line.slice(start)}`;
}

/** What ⌘F does (Story 1): open the box, close it, or nothing. */
export type SearchChord = "open" | "close" | "none";

/**
 * What a key press does to the box: ⌘F alone opens it, or closes it while open. Not
 * over another dialog, so what is half typed there stays. A held ⌘F does nothing
 * more than its first press.
 */
export function searchChord(
  e: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat">,
  boxOpen: boolean,
  otherDialogOpen: boolean
): SearchChord {
  if (e.code !== "KeyF" || !e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return "none";
  if (e.repeat) return "none";
  if (boxOpen) return "close";
  return otherDialogOpen ? "none" : "open";
}

/** The minimum typed (all words together) before "Said in a session" is asked. */
export const SAID_MIN_CHARS = 2;

/** One "Said in a session" row: a session and the newest message that matched. */
export interface SaidRow {
  item: SearchItem;
  hit: SaidHit;
}

/**
 * The "Said in a session" rows (Story 4): one per session main found, except those
 * listed under "Sessions" already, most recently selected first. A hit for a session
 * no longer in the list is left out.
 */
export function saidRows(
  hits: readonly SaidHit[],
  items: readonly SearchItem[],
  listed: ReadonlySet<string>
): SaidRow[] {
  const hitOf = new Map(hits.map((h) => [h.instanceId, h]));
  return byRecent(items).flatMap((item) => {
    const hit = hitOf.get(item.id);
    return hit && !listed.has(item.id) ? [{ item, hit }] : [];
  });
}

/** Who said it, as the row names them. */
export function saidBy(who: SaidHit["who"], backend: BackendName): string {
  if (who === "you") return "You";
  return backend === "opencode" ? "OpenCode" : "Claude";
}

/** "Reading N sessions…" while main hasn't read them all yet. */
export function readingLabel(count: number): string {
  return `Reading ${count} ${count === 1 ? "session" : "sessions"}…`;
}

/** A pick from "Said in a session": the message, and the words that found it. */
export interface SaidFound {
  hit: SaidHit;
  words: readonly string[];
}

/**
 * What the terminal looks for to show a match (Story 5): the start of the line its
 * first match is on, read as replyNeedle reads a line (letters and digits); from the
 * next lines when that one is too short to tell apart. Null when no line is.
 */
export function saidNeedle(text: string, words: readonly string[]): string | null {
  const lower = text.toLowerCase();
  const hits = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  const at = hits.length > 0 && lower.length === text.length ? Math.min(...hits) : 0;
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  return replyNeedle(text.slice(lineStart));
}
