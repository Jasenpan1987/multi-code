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
// are indented (2 columns in a message or a code block, 4 in a list item). The
// builder's own message is painted as a band to the row's end, its text stopping one
// column short; a diff's lines are painted bands that stop before the end.
//
// So each break is judged from the two rows around it, by what the layout could
// have made of one line. Rows drawn at an older width keep their breaks: on a width
// change the CLI redraws only the screen, and the rows above it stay as they were
// laid out (and as xterm rewrapped them, when the screen narrowed).
// Known limits (PRD Story 3, G-1302): two real lines join when the first ends at the
// edge, or so near it that the next one's first word could not have fit after it; a
// long word whose last part happens to fill its row to the edge takes the next word
// with it, no space between.

import type { IBuffer } from "@xterm/xterm";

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
    return { blank: true, indent: 0, end: 0, firstWord: 0, lastWord: 0, firstWide: false, first: "", last: "", lead: "", edge, boxed };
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
    first: first.ch,
    last: last.ch,
    lead: glyphs.slice(firstAt).map((g) => g.ch).join(""),
    edge,
    boxed,
  };
}

/**
 * What stands between row `a` and the row `b` under it in the copied text: nothing
 * (a word the edge cut), a space (a line wrapped between two words) or a line break.
 */
function breakBetween(a: Shape, b: Shape): "" | " " | "\n" {
  // Blank rows, and a row back at the left edge, start something new.
  if (a.blank || b.blank || b.indent === 0) return "\n";
  if (a.boxed || b.boxed) return "\n";
  if (BORDER.test(a.last) || BORDER.test(b.first) || MARKER.test(b.lead)) return "\n";
  // Cut mid-word: the row is full, and the word across the break is too wide to
  // have moved down whole.
  const full = a.end >= a.edge || (a.end === a.edge - 1 && b.firstWide);
  if (full && a.lastWord + b.firstWord > b.edge - b.indent) return "";
  // Wrapped between words: the next row's first word could not have fit after this
  // row's last character.
  if (a.end + 1 + b.firstWord > a.edge) return " ";
  return "\n";
}

/**
 * The text of a selection over `rows`, from column `startCol` of the first row to
 * column `endCol` (exclusive) of the last, as it was written: a line the CLI broke
 * only at the screen's edge comes back as one line, the next row's indent dropped.
 * Each line's trailing blanks go, as xterm's own copy drops empty cells.
 */
export function copyText(rows: CopyRow[], cols: number, startCol: number, endCol: number): string {
  const shapes = rows.map((row) => shapeOf(row, cols));
  // The lines done, and the one being built in the pieces its rows gave; only its
  // last pieces can end in blanks, so trimming it costs no more than they are long.
  const lines: string[] = [];
  let pieces: string[] = [];
  const trimLine = () => {
    while (pieces.length > 0) {
      const last = pieces[pieces.length - 1].trimEnd();
      if (last !== "") {
        pieces[pieces.length - 1] = last;
        return;
      }
      pieces.pop();
    }
  };
  rows.forEach((row, i) => {
    const from = i === 0 ? startCol : 0;
    let to = i === rows.length - 1 ? endCol : cols;
    // Where xterm wraps a line on by itself, its copy leaves out the cells nothing
    // was written to (the last column a wide character didn't fit in).
    if (rows[i + 1]?.wrapped) to = Math.min(to, row.contentEnd ?? to);
    const part = row.cells.slice(from, to).join("");
    if (i === 0) {
      pieces = [part];
      return;
    }
    // A line xterm wrapped by itself is copied as xterm does.
    if (row.wrapped) {
      pieces.push(part);
      return;
    }
    trimLine();
    const above = rows[i - 1];
    // Rows from an older width, and around a line xterm rewrapped, keep their breaks.
    const kept = above.older || row.older || above.wrapped || row.continued;
    const gap = kept ? "\n" : breakBetween(shapes[i - 1], shapes[i]);
    if (gap === "\n") {
      lines.push(pieces.join(""));
      pieces = [part];
      return;
    }
    const rest = part.trimStart();
    if (gap === " " && pieces.length > 0 && rest !== "") pieces.push(" ");
    pieces.push(rest);
  });
  trimLine();
  lines.push(pieces.join(""));
  return lines.join("\n").replace(/\u00a0/g, " ");
}

/**
 * Rows `startRow` to `endRow` (inclusive, absolute in the buffer) as `copyText`
 * reads them, `cols` wide; the rows above `drawnFrom` were drawn at an older width.
 */
export function bufferRows(
  buffer: IBuffer,
  startRow: number,
  endRow: number,
  cols: number,
  drawnFrom = 0
): CopyRow[] {
  const rows: CopyRow[] = [];
  const cell = buffer.getNullCell();
  for (let y = startRow; y <= endRow; y++) {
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
    rows.push({
      cells,
      wrapped: line?.isWrapped ?? false,
      continued: buffer.getLine(y + 1)?.isWrapped ?? false,
      contentEnd,
      older: y < drawnFrom,
      backgroundEnd,
    });
  }
  return rows;
}
