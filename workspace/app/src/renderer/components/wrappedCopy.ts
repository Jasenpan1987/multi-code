// Copying from Claude Code's classic view without the screen's line breaks
// (rough-edges Story 3).
//
// The classic view lays its text out itself and ends every screen row with a line
// break of its own, so xterm marks no row as wrapped and its selection copies a
// break wherever the CLI wrapped a long line. Claude Code 2.1.337 at 60 columns:
//
//   ⏺ The failing file is
//     /Users/example/code/work/some-really-long-project-name/src
//     /components/deeply/nested/folder/Component.tsx and it
//     fails because the import path is wrong.
//
// Measured: prose breaks between words, the row ending short of the edge; a word
// that fits on a row moves to the next one whole; a word longer than a row (a path, a
// URL, a hash, a run of Chinese) starts where it fits best and is cut at the last
// column, or one before it when the next character is wide; the rows after the first
// are indented (2 columns in a message or a code block, 4 in a list item). A row
// after one whose last word ends at the edge holds one column less: the CLI starts it
// with the space between the two, out of sight, so a long word is cut there one
// column short of the edge (Claude Code 2.1.337 at 40 and 44 columns). The builder's
// own message is painted as a band to the row's end, its text stopping one column
// short; a diff's lines are painted bands that stop before the end.
//
// So each break is judged from the two rows around it, by what the layout could
// have made of one line. Rows drawn at an older width keep their breaks: on a width
// change the CLI redraws only the screen, and the rows above it stay as they were
// laid out (and as xterm rewrapped them, when the screen narrowed).
// Known limits (PRD Story 3, G-1302): two real lines join when the first ends at the
// edge, or so near it that the next one's first word could not have fit after it; a
// long word whose last part happens to fill its row to the edge takes the next word
// with it, no space between, and so does a word exactly one column shorter than a
// row right after a row that ends at the edge; a long word whose last part happens to
// end a column short of the edge, right under a row it was cut from, reads as a new
// word.

import type { IBuffer, IMarker, Terminal } from "@xterm/xterm";

/** One screen row, as xterm holds it. */
export interface CopyRow {
  // One entry per column: its character, " " when empty, "" for the right half of a
  // wide (CJK) character.
  cells: string[];
  // xterm itself wrapped the line onto this row (IBufferLine.isWrapped).
  wrapped?: boolean;
  // xterm itself wrapped this row's line onto the next row.
  continued?: boolean;
  // The column after the last cell anything was written to (a space counts; a cell
  // the cursor only moved over doesn't). The row's width when absent.
  contentEnd?: number;
  // Drawn before the screen last changed width.
  older?: boolean;
  // Above or below the selection: read only to judge the breaks next to it.
  outside?: boolean;
  // The column after the last cell the CLI painted a background on, 0 for none.
  backgroundEnd?: number;
}

// Borders, rules and bars: box drawing and block elements (a table's │, the input's
// ─ rules, a quote's ▎).
const BORDER = /[\u2500-\u259f]/;
// What starts a line of its own: a list item, a numbered one, a quote, a tool's
// result (⎿), a message (⏺).
const MARKER = /^(?:[-*+•◦▪‣>⎿⏺]|\d{1,3}[.)])(?:\s|$)/;

interface Shape {
  blank: boolean;
  // The first column with text, and the column after the last character.
  indent: number;
  end: number;
  // The widths of the text the row starts with and ends with, up to a blank.
  firstWord: number;
  lastWord: number;
  firstWide: boolean;
  lastWide: boolean;
  // The row's text is one word.
  oneWord: boolean;
  first: string;
  last: string;
  // The row's text from its first character on.
  lead: string;
  // Where a full row's text ends.
  edge: number;
  // In a painted band that stops short of the row's end (a diff's line).
  boxed: boolean;
}

interface Glyph {
  ch: string;
  col: number;
  width: number;
}

function glyphsOf(cells: string[]): Glyph[] {
  const glyphs: Glyph[] = [];
  for (let col = 0; col < cells.length; col++) {
    if (cells[col] === "") continue;
    glyphs.push({ ch: cells[col], col, width: cells[col + 1] === "" ? 2 : 1 });
  }
  return glyphs;
}

const isBlank = (g: Glyph) => g.ch.trim() === "";

function shapeOf(row: CopyRow, cols: number): Shape {
  const glyphs = glyphsOf(row.cells);
  const painted = row.backgroundEnd ?? 0;
  const edge = painted >= cols ? cols - 1 : cols;
  const boxed = painted > 0 && painted < cols;
  const firstAt = glyphs.findIndex((g) => !isBlank(g));
  if (firstAt < 0) {
    return {
      blank: true,
      indent: 0,
      end: 0,
      firstWord: 0,
      lastWord: 0,
      firstWide: false,
      lastWide: false,
      oneWord: false,
      first: "",
      last: "",
      lead: "",
      edge,
      boxed,
    };
  }
  let lastAt = glyphs.length - 1;
  while (isBlank(glyphs[lastAt])) lastAt--;
  let firstWord = 0;
  for (let i = firstAt; i < glyphs.length && !isBlank(glyphs[i]); i++) firstWord += glyphs[i].width;
  let lastWord = 0;
  for (let i = lastAt; i >= 0 && !isBlank(glyphs[i]); i--) lastWord += glyphs[i].width;
  const first = glyphs[firstAt];
  const last = glyphs[lastAt];
  return {
    blank: false,
    indent: first.col,
    end: last.col + last.width,
    firstWord,
    lastWord,
    firstWide: first.width === 2,
    lastWide: last.width === 2,
    oneWord: firstWord === last.col + last.width - first.col,
    first: first.ch,
    last: last.ch,
    lead: glyphs.slice(firstAt).map((g) => g.ch).join(""),
    edge,
    boxed,
  };
}

type Gap = "" | " " | "\n";

/**
 * What stands between row `a` and the row `b` under it in the copied text: nothing
 * (a word the edge cut), a space (a line wrapped between two words) or a line break.
 * `edge` is where a full row `a` ends; `c` is the row under `b`, if known.
 */
// Row `b` starts something new rather than going on from row `a`.
function startsAnew(a: Shape, b: Shape): boolean {
  // Blank rows, and a row back at the left edge, start something new.
  if (a.blank || b.blank || b.indent === 0) return true;
  if (a.boxed || b.boxed) return true;
  return BORDER.test(a.last) || BORDER.test(b.first) || MARKER.test(b.lead);
}

function breakBetween(a: Shape, b: Shape, edge: number, c: Shape | undefined): Gap {
  if (startsAnew(a, b)) return "\n";
  const atEdge = a.end >= edge;
  if (atEdge || (a.end === edge - 1 && b.firstWide)) {
    // A word ended at the edge and the next, too long for a row, was cut a column
    // short (not between two wide characters: Chinese runs on without spaces), or
    // two when a wide character from the row below didn't fit in the last one.
    const wideBelow = c !== undefined && !startsAnew(b, c) && c.firstWide;
    const cutShort =
      (b.end === b.edge - 1 && !(a.lastWide && b.firstWide)) || (b.end === b.edge - 2 && wideBelow);
    if (atEdge && b.oneWord && cutShort) return " ";
    // Cut mid-word: the word across the break is too wide to have moved down whole.
    if (a.lastWord + b.firstWord > b.edge - b.indent) return "";
  }
  // Wrapped between words: the next row's first word could not have fit after this
  // row's last character.
  if (a.end + 1 + b.firstWord > edge) return " ";
  return "\n";
}

/**
 * The text of a selection over `rows`, from column `startCol` of its first row to
 * column `endCol` (exclusive) of its last, rows marked `outside` left out: a line the
 * CLI broke only at the screen's edge comes back as one line, the next row's indent
 * dropped. Each line's trailing blanks go, as xterm's own copy drops empty cells.
 */
export function copyText(rows: CopyRow[], cols: number, startCol: number, endCol: number): string {
  const shapes = rows.map((row) => shapeOf(row, cols));
  // What stands before each row, "wrap" where xterm itself wrapped the line on. Read
  // top down, as each row's edge depends on the break above it.
  const gaps: (Gap | "wrap")[] = [];
  let edge = shapes[0]?.edge ?? cols;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const above = rows[i - 1];
    let gap: Gap | "wrap";
    if (row.wrapped) gap = "wrap";
    // Rows from an older width, and around a line xterm rewrapped, keep their breaks.
    else if (above.older || row.older || above.wrapped || row.continued) gap = "\n";
    else gap = breakBetween(shapes[i - 1], shapes[i], edge, shapes[i + 1]);
    gaps[i] = gap;
    // After a word that ended at the edge, the row holds one column less.
    edge = gap === " " && shapes[i - 1].end >= edge ? shapes[i].edge - 1 : shapes[i].edge;
  }
  const first = rows.findIndex((row) => !row.outside);
  if (first < 0) return "";
  let last = rows.length - 1;
  while (rows[last].outside) last--;
  // The lines done, and the one being built in the pieces its rows gave; only its
  // last pieces can end in blanks, so trimming it costs no more than they are long.
  const lines: string[] = [];
  let pieces: string[] = [];
  const trimLine = () => {
    while (pieces.length > 0) {
      const end = pieces[pieces.length - 1].trimEnd();
      if (end !== "") {
        pieces[pieces.length - 1] = end;
        return;
      }
      pieces.pop();
    }
  };
  for (let i = first; i <= last; i++) {
    const row = rows[i];
    const from = i === first ? startCol : 0;
    let to = i === last ? endCol : cols;
    // Where xterm wraps a line on by itself, its copy leaves out the cells nothing
    // was written to (the last column a wide character didn't fit in).
    if (rows[i + 1]?.wrapped) to = Math.min(to, row.contentEnd ?? to);
    const part = row.cells.slice(from, to).join("");
    if (i === first) {
      pieces = [part];
      continue;
    }
    const gap = gaps[i];
    // A line xterm wrapped by itself is copied as xterm does.
    if (gap === "wrap") {
      pieces.push(part);
      continue;
    }
    trimLine();
    if (gap === "\n") {
      lines.push(pieces.join(""));
      pieces = [part];
      continue;
    }
    const rest = part.trimStart();
    if (gap === " " && pieces.length > 0 && rest !== "") pieces.push(" ");
    pieces.push(rest);
  }
  trimLine();
  lines.push(pieces.join(""));
  return lines.join("\n").replace(/\u00a0/g, " ");
}

// How far above a selection its context is read: back to a blank row, at most this.
const CONTEXT_ROWS = 200;

/**
 * Rows `startRow` to `endRow` (inclusive, absolute in the buffer) as `copyText`
 * reads them, `cols` wide; the rows above `drawnFrom` were drawn at an older width.
 * With them, marked `outside`, the rows above back to a blank one and the row below:
 * a break is judged from the rows around it.
 */
export function bufferRows(
  buffer: IBuffer,
  startRow: number,
  endRow: number,
  cols: number,
  drawnFrom = 0
): CopyRow[] {
  const cell = buffer.getNullCell();
  const readRow = (y: number, outside: boolean): CopyRow => {
    const line = buffer.getLine(y);
    const cells: string[] = [];
    let backgroundEnd = 0;
    let contentEnd = 0;
    for (let x = 0; x < cols; x++) {
      const c = line?.getCell(x, cell);
      if (!c) {
        cells.push(" ");
        continue;
      }
      const chars = c.getChars();
      cells.push(c.getWidth() === 0 ? "" : chars || " ");
      if (chars !== "") contentEnd = x + c.getWidth();
      if (!c.isBgDefault()) backgroundEnd = x + 1;
    }
    return {
      cells,
      wrapped: line?.isWrapped ?? false,
      continued: buffer.getLine(y + 1)?.isWrapped ?? false,
      contentEnd,
      older: y < drawnFrom,
      outside,
      backgroundEnd,
    };
  };
  const above: CopyRow[] = [];
  for (let y = startRow - 1; y >= 0 && above.length < CONTEXT_ROWS; y--) {
    if ((buffer.getLine(y)?.translateToString(true).trim() ?? "") === "") break;
    above.unshift(readRow(y, true));
  }
  const rows = [...above];
  for (let y = startRow; y <= endRow; y++) rows.push(readRow(y, false));
  if (endRow + 1 < buffer.length) rows.push(readRow(endRow + 1, true));
  return rows;
}

/**
 * Where the rows drawn at the screen's present width begin in `terminal`'s normal
 * buffer, the `drawnFrom` of `bufferRows`, kept up as its width changes. On a width
 * change the classic view redraws only the screen, from its top row: the rows above
 * it stay as laid out for the old width, and keep their breaks. The mark is the last
 * row above the screen, which clearing the screen leaves alone; none while nothing
 * is above it. A taller screen takes rows back from above it: the mark moves up to
 * the row above the screen again, before a redraw can erase it. When the width
 * changes while the alternate buffer is shown, the CLI redraws there instead, and
 * the normal buffer's rows are all older, up to the row it goes on from when it is
 * shown again. A mark erased on the screen (a redraw) gives way to the row above the
 * screen, if any, as everything above the screen is older at most; one whose row
 * left the scrollback goes, with everything older.
 */
export function trackDrawnWidth(terminal: Terminal): { drawnFrom: () => number; dispose: () => void } {
  let cols = terminal.cols;
  let olderUpTo: IMarker | undefined;
  // The width changed while the alternate buffer was shown.
  let changedAway = false;
  // The row the normal buffer goes on from once the alternate one closes: its
  // cursor's, which ESC[?1049h saves and the closing restores. Marked as it opens.
  let resumeAt: IMarker | undefined;
  // The marked row was on the screen when last looked at.
  let markOnScreen = false;
  const lookAtMark = () => {
    markOnScreen = olderUpTo !== undefined && olderUpTo.line >= terminal.buffer.normal.baseY;
  };
  // Drops the mark without taking its loss for an erase.
  const unmark = () => {
    const marker = olderUpTo;
    olderUpTo = undefined;
    marker?.dispose();
  };
  // `offset` rows from the cursor of the buffer shown, the normal one; `row` is the
  // row under the mark plus one, counted from the buffer's top.
  const mark = (offset: number, row: number) => {
    unmark();
    if (row <= 0) return;
    const marker = terminal.registerMarker(offset);
    olderUpTo = marker;
    lookAtMark();
    marker.onDispose(() => {
      // Not dropped here: erased with its row, or its row left the scrollback.
      if (olderUpTo !== marker) return;
      olderUpTo = undefined;
      const normal = terminal.buffer.normal;
      const scrollback = terminal.options.scrollback ?? 1000;
      const trimmed = !markOnScreen && normal.length >= terminal.rows + scrollback;
      if (!trimmed && terminal.buffer.active.type === "normal") markAboveScreen();
    });
  };
  const markAboveScreen = () => {
    const buffer = terminal.buffer.active;
    mark(-buffer.cursorY - 1, buffer.baseY);
  };
  const onWriteParsed = terminal.onWriteParsed(lookAtMark);
  // The marked row is on the normal screen: a taller screen took it in.
  const markedOnScreen = () => olderUpTo !== undefined && olderUpTo.line >= terminal.buffer.normal.baseY;
  const onAltOpen = terminal.parser.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
    if (terminal.buffer.active.type === "normal" && params.includes(1049)) {
      resumeAt?.dispose();
      resumeAt = terminal.registerMarker(0);
    }
    // xterm opens it as before.
    return false;
  });
  const onResize = terminal.onResize((size) => {
    const normalShown = terminal.buffer.active.type === "normal";
    if (normalShown && markedOnScreen()) markAboveScreen();
    if (size.cols === cols) return;
    cols = size.cols;
    if (!normalShown) {
      changedAway = true;
      return;
    }
    // After the output already on its way, which was laid out for the old width.
    terminal.write("", () => {
      if (terminal.buffer.active.type !== "normal") {
        changedAway = true;
        return;
      }
      changedAway = false;
      markAboveScreen();
    });
  });
  const onBufferChange = terminal.buffer.onBufferChange((buffer) => {
    if (buffer.type !== "normal") return;
    // As it is shown, before anything more is written to it. Its cursor is still
    // where the alternate buffer's was: the saved one comes back only after this.
    const cursor = buffer.baseY + buffer.cursorY;
    const resume = resumeAt && resumeAt.line >= 0 ? resumeAt.line : cursor;
    resumeAt?.dispose();
    resumeAt = undefined;
    if (changedAway) {
      changedAway = false;
      mark(resume - 1 - cursor, resume);
    } else if (markedOnScreen()) {
      markAboveScreen();
    }
  });
  return {
    // A marker whose row left the scrollback is gone, and so is everything older.
    drawnFrom: () => (olderUpTo && olderUpTo.line >= 0 ? olderUpTo.line + 1 : 0),
    dispose: () => {
      onAltOpen.dispose();
      onResize.dispose();
      onBufferChange.dispose();
      onWriteParsed.dispose();
      unmark();
      resumeAt?.dispose();
    },
  };
}
