// The New dialog's folder browser, without the DOM (projects PRD, Stories A4 and
// A7): which of one folder's subfolders match what is typed in the Project box, in
// what order, which letters to highlight, which shared prefix to grey, how old each
// folder reads, and whether the box holds a path.
//
// Called on every key over up to a few hundred names, so each call is a few plain
// passes over the names and nothing is kept between calls.

export interface FolderLike {
  name: string;
  // When it last changed, ms since epoch.
  changedAt: number;
}

export interface RankedFolder<T extends FolderLike> {
  entry: T;
  // Characters to highlight, as [start, end) ranges into entry.name, sorted, non-overlapping.
  marks: Array<[number, number]>;
  // Length of the grey shared prefix of entry.name (0 for none).
  prefixLength: number;
}

export interface FilterResult<T extends FolderLike> {
  items: Array<RankedFolder<T>>;
  // True when no name contains the text and these are "letters in this order" matches.
  lettersInOrder: boolean;
}

// How many names of a folder must share a prefix before it greys. Fewer, and the
// prefix is part of what tells them apart.
export const SHARED_PREFIX_MIN = 5;

// "Letters in this order" matches loosely, so past this many the rest are noise.
export const LETTERS_IN_ORDER_MAX = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

// Case folding one letter at a time, so a letter folds the same in a name as in
// the typed text: on a whole string toLowerCase looks at neighbours, and the "Σ"
// ending "ΟΣ" becomes "ς" while a typed "Σ" becomes "σ". Every index stays in place,
// so marks found in the folded name point at the same letters of the real one; a
// letter that would grow ("İ" becomes two code units) is left as it is. The final
// sigma "ς" is a "σ" too, so a typed "Σ" finds "δοκιμές".
function fold(text: string): string {
  return lowerEach(text).replaceAll("ς", "σ");
}

function lowerEach(text: string): string {
  // Σ is the only letter toLowerCase folds by its neighbours, and none folds
  // shorter (checked over every code point, 2026-12-02). So without a Σ, and when
  // no letter grew, the whole string folds as its letters do, at a fraction of the
  // cost: a toLowerCase per letter put 500 non-ASCII names past 2 ms.
  if (!text.includes("Σ")) {
    const lower = text.toLowerCase();
    if (lower.length === text.length) return lower;
  }
  let out = "";
  for (const ch of text) {
    const lower = ch.toLowerCase();
    out += lower.length === ch.length ? lower : ch;
  }
  return out;
}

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

// 0 when the part after the grey prefix starts here, 1 at the start of a word, 2
// anywhere else. A space starts a word too: macOS folder names have them.
function rankAt(folded: string, at: number, prefixLength: number): number {
  if (at === prefixLength) return 0;
  if (at === 0 || "-_. ".includes(folded[at - 1])) return 1;
  return 2;
}

// Where a word counts in a name: after the grey prefix if it occurs there, since
// the prefix is what all those names share and a hit in it tells none apart; then
// the best rank; then the first. Null when the name doesn't hold the word.
function bestHit(
  folded: string,
  word: string,
  prefixLength: number
): { at: number; rank: number } | null {
  let best: { at: number; rank: number; after: boolean } | null = null;
  for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
    const after = at >= prefixLength;
    const rank = rankAt(folded, at, prefixLength);
    if (!best || (after && !best.after) || (after === best.after && rank < best.rank)) {
      best = { at, rank, after };
    }
    if (after && rank === 0) break;
  }
  return best;
}

// The tightest stretch of the name holding the word's letters in order, as the
// [start, end) of each letter; null when the name doesn't hold them. Of two equally
// tight stretches, one after the grey prefix wins, for the same reason as bestHit.
function tightestLetters(
  folded: string,
  letters: string[],
  prefixLength: number
): Array<[number, number]> | null {
  const last = letters.length - 1;
  let best: Array<[number, number]> | null = null;
  let bestSpan = Infinity;
  for (let start = folded.indexOf(letters[0]); start >= 0; start = folded.indexOf(letters[0], start + 1)) {
    // Forward, the first place the letters finish from this start.
    let end = start;
    for (let j = 1; j <= last; j++) {
      end = folded.indexOf(letters[j], end + letters[j - 1].length);
      // A later start can't finish either.
      if (end < 0) return best;
    }
    // Back from that end, the latest place of each letter: the shortest stretch
    // that finishes there.
    const at: Array<[number, number]> = [];
    let limit = end;
    for (let j = last; j >= 0; j--) {
      const pos = folded.lastIndexOf(letters[j], limit);
      at.unshift([pos, pos + letters[j].length]);
      if (j > 0) limit = pos - letters[j - 1].length;
    }
    const span = at[last][1] - at[0][0];
    const movesPastPrefix = best !== null && best[0][0] < prefixLength && at[0][0] >= prefixLength;
    if (span < bestSpan || (span === bestSpan && movesPastPrefix)) {
      best = at;
      bestSpan = span;
    }
    // Any start up to this stretch's own start gives the same stretch.
    start = at[0][0];
  }
  return best;
}

// Sorted, with overlapping and touching ranges joined, so a row draws one mark per run.
function mergeMarks(marks: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...marks].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Array<[number, number]> = [];
  for (const [start, end] of sorted) {
    const prev = out.at(-1);
    if (prev && start <= prev[1]) prev[1] = Math.max(prev[1], end);
    else out.push([start, end]);
  }
  return out;
}

function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Most recently changed first, then by name, so the order never depends on how
// the folder was read.
function byRecent<T extends FolderLike>(a: RankedFolder<T>, b: RankedFolder<T>): number {
  return b.entry.changedAt - a.entry.changedAt || compareNames(a.entry.name, b.entry.name);
}

interface Scored<T extends FolderLike> {
  item: RankedFolder<T>;
  // The rank for a plain match, the stretch's length for letters in order.
  score: number;
}

function sortScored<T extends FolderLike>(scored: Array<Scored<T>>): Array<RankedFolder<T>> {
  return scored.sort((a, b) => a.score - b.score || byRecent(a.item, b.item)).map((s) => s.item);
}

/**
 * Rank `entries` (one folder's subfolders) for the typed `filter`.
 *
 * Case is ignored, and each space-separated word must appear, in any order. A
 * name ranks by its worst word: 0 when the part after the grey prefix starts with
 * the word, 1 for a word start, 2 anywhere; ties go to the most recently changed.
 * Nothing typed lists every entry, most recently changed first.
 *
 * Only when no name holds a single typed word does it fall back to names holding
 * its letters in order, tightest first (`lettersInOrder`).
 */
export function filterFolders<T extends FolderLike>(entries: T[], filter: string): FilterResult<T> {
  const prefixes = sharedPrefixLengths(entries.map((e) => e.name));
  const words = fold(filter).split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    const items = entries.map((entry) => ({
      entry,
      marks: [],
      prefixLength: prefixes.get(entry.name) ?? 0,
    }));
    return { items: items.sort(byRecent), lettersInOrder: false };
  }

  const folded = entries.map((e) => fold(e.name));
  const plain: Array<Scored<T>> = [];
  entries.forEach((entry, i) => {
    const prefixLength = prefixes.get(entry.name) ?? 0;
    const marks: Array<[number, number]> = [];
    let rank = 0;
    for (const word of words) {
      const hit = bestHit(folded[i], word, prefixLength);
      if (!hit) return;
      rank = Math.max(rank, hit.rank);
      marks.push([hit.at, hit.at + word.length]);
    }
    plain.push({ item: { entry, marks: mergeMarks(marks), prefixLength }, score: rank });
  });
  if (plain.length > 0 || words.length > 1) {
    return { items: sortScored(plain), lettersInOrder: false };
  }

  // By code point, so a letter outside the BMP is never cut in half.
  const letters = Array.from(words[0]);
  const loose: Array<Scored<T>> = [];
  entries.forEach((entry, i) => {
    const prefixLength = prefixes.get(entry.name) ?? 0;
    const at = tightestLetters(folded[i], letters, prefixLength);
    if (!at) return;
    loose.push({
      item: { entry, marks: mergeMarks(at), prefixLength },
      score: at[at.length - 1][1] - at[0][0],
    });
  });
  return {
    items: sortScored(loose).slice(0, LETTERS_IN_ORDER_MAX),
    lettersInOrder: loose.length > 0,
  };
}

/**
 * How long ago a folder changed: "today" under a day (and for a time ahead of the
 * clock), then "N d", "N w" from a week, "N mo" from 60 days, "N y" from 365.
 * Whole units, rounded down, so "7 d" never shows the day before "1 w".
 */
export function ageText(changedAt: number, now: number): string {
  const days = Math.floor((now - changedAt) / DAY_MS);
  if (!(days >= 1)) return "today";
  if (days < 7) return `${days} d`;
  if (days < 60) return `${Math.floor(days / 7)} w`;
  if (days < 365) return `${Math.floor(days / 30)} mo`;
  return `${Math.floor(days / 365)} y`;
}

// An absolute path with "." and ".." resolved and no empty or trailing parts;
// ".." at the root stays at the root.
function normalizeFolder(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

/**
 * How the Project box reads: a path or a filter. `currentFolder` and `home` are absolute.
 * Returns the absolute folder to list and the filter to apply to it.
 *
 * "~", or text holding a "/", is a path: the folder is what comes before its last
 * "/" ("~" alone is the home folder) and the filter what comes after. "~/" starts
 * from `home`, "/" from the root, and anything else from `currentFolder`. Other
 * text filters `currentFolder` as typed.
 *
 * Only "~" and "~/" mean the home folder. "~name" is not read as another user's
 * home: theirs need not sit beside ours, and guessing would list the wrong folder.
 * It is plain text like any other.
 */
export function readQuery(
  query: string,
  currentFolder: string,
  home: string
): { folder: string; filter: string; isPath: boolean } {
  // A pasted path often comes with a space or a newline around it.
  const text = query.trim();
  if (text !== "~" && !text.includes("/")) {
    return { folder: currentFolder, filter: query, isPath: false };
  }
  let full: string;
  if (text === "~") full = `${home}/`;
  else if (text.startsWith("~/")) full = home + text.slice(1);
  else if (text.startsWith("/")) full = text;
  else full = `${currentFolder}/${text}`;
  const cut = full.lastIndexOf("/");
  return { folder: normalizeFolder(full.slice(0, cut)), filter: full.slice(cut + 1), isPath: true };
}
