// Copying from Claude Code's classic view without the screen's line breaks
// (rough-edges Story 3). The rows are the real CLI's (Claude Code 2.1.337, classic
// view, 60 columns), from sessions resumed with no credentials.

import { describe, expect, it } from "vitest";
import { Terminal } from "@xterm/xterm";
import { bufferRows, copyText, trackDrawnWidth } from "./wrappedCopy";
import type { CopyRow } from "./wrappedCopy";

const COLS = 60;
// Wide in a terminal: CJK and full-width forms, enough for the text here.
const WIDE = /[⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;

/** A screen row as xterm holds it; `band` paints it to the row's end. */
function row(text: string, painted: "band" | number = 0, cols = COLS): CopyRow {
  const cells: string[] = [];
  for (const ch of text) cells.push(...(WIDE.test(ch) ? [ch, ""] : [ch]));
  if (cells.length > cols) throw new Error(`wider than the screen: ${text}`);
  while (cells.length < cols) cells.push(" ");
  return { cells, backgroundEnd: painted === "band" ? cols : painted };
}

const copyAll = (rows: CopyRow[]) => copyText(rows, COLS, 0, COLS);

describe("copyText", () => {
  it("joins a path the edge cut with nothing between, and wrapped words with a space", () => {
    const rows = [
      "⏺ The failing file is",
      "  /Users/example/code/work/some-really-long-project-name/src",
      "  /components/deeply/nested/folder/Component.tsx and it",
      "  fails because the import path is wrong.",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      "⏺ The failing file is /Users/example/code/work/some-really-long-project-name/src/components/deeply/nested/folder/Component.tsx and it fails because the import path is wrong."
    );
  });

  it("joins a URL and a hash cut by the edge", () => {
    const rows = [
      "  See https://example.com/docs/very/long/path/that/goes/on/a",
      "  nd/on/for/a/while?query=1&other=2 for details. The bad",
      "  commit is 3f9a1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef01",
      "  23456789abcdef01234567 and it broke the build.",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      "  See https://example.com/docs/very/long/path/that/goes/on/and/on/for/a/while?query=1&other=2 for details. The bad commit is 3f9a1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef0123456789abcdef01234567 and it broke the build."
    );
  });

  it("joins Chinese cut by the edge with nothing between", () => {
    const rows = [
      "  这是一段很长的中文句子用来测试中文在终端里面换行的时候会不",
      "  会被截断以及复制的时候会不会多出换行符号来这句话还要再长一",
      "  点才行",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      "  这是一段很长的中文句子用来测试中文在终端里面换行的时候会不会被截断以及复制的时候会不会多出换行符号来这句话还要再长一点才行"
    );
  });

  it("joins a row one column short when the next character is wide", () => {
    // 5 + 27 × 2 = 59: the next character didn't fit in the last column.
    const rows = ["⏺ 1. 这是一个很长的中文列表项用来测试宽字符在最后一列放不下", "     的时候会怎么换行呢"].map((t) =>
      row(t)
    );
    expect(copyAll(rows)).toBe("⏺ 1. 这是一个很长的中文列表项用来测试宽字符在最后一列放不下的时候会怎么换行呢");
  });

  it("keeps list items apart, joining each item's own rows", () => {
    const rows = [
      "  - First item in the list that is long enough to wrap onto",
      "    a second row of the screen",
      "  - Second item: /Users/example/code/work/another-long-folde",
      "    r-name/with/a/file-name.ts",
      "  - Short item",
      "",
      "  1. A numbered item that also needs to be long enough to",
      "     wrap onto the next row here",
      "  2. Second",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      [
        "  - First item in the list that is long enough to wrap onto a second row of the screen",
        "  - Second item: /Users/example/code/work/another-long-folder-name/with/a/file-name.ts",
        "  - Short item",
        "",
        "  1. A numbered item that also needs to be long enough to wrap onto the next row here",
        "  2. Second",
      ].join("\n")
    );
  });

  it("joins a nested item's rows, and an item filled to the edge", () => {
    const rows = [
      "  - Outer item that is long enough to wrap onto a second row",
      "    of the screen",
      "    - Nested item that is long enough to wrap onto a second",
      "      row of the screen too",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      [
        "  - Outer item that is long enough to wrap onto a second row of the screen",
        "    - Nested item that is long enough to wrap onto a second row of the screen too",
      ].join("\n")
    );
  });

  it("joins a code line wrapped at a space", () => {
    const rows = [
      "  const someVeryLongVariableName = await",
      "  fetchTheThingFromTheServer(withAnArgument, andAnother);",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      "  const someVeryLongVariableName = await fetchTheThingFromTheServer(withAnArgument, andAnother);"
    );
  });

  it("keeps real line breaks: blank rows, short lines, a next word that would have fit", () => {
    const rows = [
      "⏺ A heading that is quite long and needs to wrap onto the",
      "  next row",
      "",
      "  Short line one.",
      "  Short line two.",
      "  A line that ends near the edge of the row so the next one",
      "  starts earlyyy",
      "  next line starts with a short word.",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      [
        "⏺ A heading that is quite long and needs to wrap onto the next row",
        "",
        "  Short line one.",
        "  Short line two.",
        "  A line that ends near the edge of the row so the next one starts earlyyy",
        "  next line starts with a short word.",
      ].join("\n")
    );
  });

  it("never joins at borders: the input box, a table, a quote", () => {
    const lines = [
      "  ┌──────────────────┬──────────────────────────────────┐",
      "  │     Column A     │             Column B             │",
      "  ├──────────────────┼──────────────────────────────────┤",
      "  │ a value that is  │ another value that is long       │",
      "  │ long             │ enough to wrap                   │",
      "  └──────────────────┴──────────────────────────────────┘",
      "",
      "  ▎ A quote that is long enough to wrap onto a second row of",
      "  ▎ the screen in the terminal",
      "",
      "────────────────────────────────────────────────────────────",
      "❯ ",
      "────────────────────────────────────────────────────────────",
      "  ⏵⏵ auto mode on (shift+tab to cycle) · ← for agents",
      "                                        ◐ medium · /effort",
    ];
    expect(copyAll(lines.map((t) => row(t)))).toBe(lines.map((l) => l.trimEnd()).join("\n"));
  });

  it("reads the builder's own message, painted to the row's end, as text one column short", () => {
    const rows = [
      "❯ Please list the files under",
      "  /Users/example/code/work/some-really-long-project-name/sr",
      "  c/components/deeply/nested/folder/Component.tsx and tell",
      "  me why it fails",
    ].map((t) => row(t, "band"));
    expect(copyAll(rows)).toBe(
      "❯ Please list the files under /Users/example/code/work/some-really-long-project-name/src/components/deeply/nested/folder/Component.tsx and tell me why it fails"
    );
    const mixed = [
      "❯ 看看这个文件为什么报错了，路径是 /Users/example/code/work",
      "  /some-really-long-project-name/src/index.ts",
      "  谢谢你帮我看一下这个问题到底出在哪里",
    ].map((t) => row(t, "band"));
    expect(copyAll(mixed)).toBe(
      "❯ 看看这个文件为什么报错了，路径是 /Users/example/code/work/some-really-long-project-name/src/index.ts 谢谢你帮我看一下这个问题到底出在哪里"
    );
  });

  it("keeps a diff's lines, painted bands that stop short of the edge, as they are", () => {
    const lines = [
      "⏺ Update(src/a.ts)",
      "  ⎿  Added 1 line, removed 1 line",
      "      1 -const value = computeSomethingVeryLong(first",
      "        -Argument, secondArgument, thirdArgument);",
      "      1 +const value = computeSomethingElseThatIsLong",
      "        +er(firstArgument, secondArgument, third);",
    ];
    const rows = lines.map((t, i) => row(t, i >= 2 ? 53 : 0));
    expect(copyAll(rows)).toBe(lines.join("\n"));
  });

  it("copies only the selected columns of the first and last rows", () => {
    const rows = [
      "  See the file /Users/example/code/work/some-really-long-pro",
      "  ject-name/src/index.ts for the details.",
    ].map((t) => row(t));
    // From the path's "/" to the end of "index.ts".
    expect(copyText(rows, COLS, 15, 24)).toBe("/Users/example/code/work/some-really-long-project-name/src/index.ts");
    // Ending in the next row's indent: nothing of it.
    expect(copyText(rows, COLS, 15, 1)).toBe("/Users/example/code/work/some-really-long-pro");
    expect(copyText([rows[0]], COLS, 2, 5)).toBe("See");
  });

  it("joins a line xterm wrapped itself as xterm does", () => {
    const first = row("x".repeat(COLS));
    const second = { ...row("yy more"), wrapped: true };
    expect(copyAll([first, second])).toBe("x".repeat(COLS) + "yy more");
  });

  // After a row whose last word ends at the edge, the CLI starts the next row with
  // the space between them, out of sight: that row holds one column less. A word too
  // long for a row is cut there, one column short of the edge (QA, Bug 1).
  it("joins a long path that starts after a row ending at the edge (40 columns)", () => {
    const rows = [
      "⏺ Please look at the file called exactly",
      "  /Users/example/code/work/some-really-",
      "  long-project-name/src/index.ts for the",
      "  bug, and then the next line of this",
      "  reply follows here.",
    ].map((t) => row(t, 0, 40));
    expect(copyText(rows, 40, 0, 40)).toBe(
      "⏺ Please look at the file called exactly /Users/example/code/work/some-really-long-project-name/src/index.ts for the bug, and then the next line of this reply follows here."
    );
  });

  it("joins a long path that starts after a row ending at the edge (44 columns)", () => {
    const rows = [
      "⏺ The routes are defined elsewhere. See also",
      "  /Users/example/code/work/acme-corp-api-pa",
      "  yments-gateway/src/index.ts for the",
      "  routes, and the tests next to it.",
    ].map((t) => row(t, 0, 44));
    expect(copyText(rows, 44, 0, 44)).toBe(
      "⏺ The routes are defined elsewhere. See also /Users/example/code/work/acme-corp-api-payments-gateway/src/index.ts for the routes, and the tests next to it."
    );
  });

  it("joins Chinese, and a word going on in Chinese, that start after a row ending at the edge", () => {
    // The Chinese row holds 37 columns: 18 characters, the last column left empty.
    const chinese = [
      "⏺ Please look at the file called exactly",
      "  这是一段很长的中文句子用来测试中文在",
      "  终端里面换行的时候会不会被截断以及复制",
      "  的时候会不会多出换行符号来 and then",
      "  more.",
    ].map((t) => row(t, 0, 40));
    expect(copyText(chinese, 40, 0, 40)).toBe(
      "⏺ Please look at the file called exactly 这是一段很长的中文句子用来测试中文在终端里面换行的时候会不会被截断以及复制的时候会不会多出换行符号来 and then more."
    );
    const mixed = [
      "⏺ Please look at the file called exactly",
      "  " + "x".repeat(37),
      "  界rest and more words.",
    ].map((t) => row(t, 0, 40));
    expect(copyText(mixed, 40, 0, 40)).toBe(
      "⏺ Please look at the file called exactly " + "x".repeat(37) + "界rest and more words."
    );
  });

  it("reads a wide character under a word as its going on only from a row that can continue it", () => {
    // The row below starts a block of its own: the word ends on the second row.
    const rows = [
      row("⏺ Please look at the file called xxxquux", 0, 40),
      row("  " + "x".repeat(36), 0, 40),
      { ...row("界 is separate", 0, 40), outside: true },
    ];
    expect(copyText(rows, 40, 0, 40)).toBe("⏺ Please look at the file called xxxquux" + "x".repeat(36));
  });

  it("keeps the space before a Chinese run after a word that ends in a wide character at the edge", () => {
    const rows = [
      "⏺ Please look at the file called now x界",
      "  " + "漢".repeat(18),
      "  " + "漢".repeat(3),
    ].map((t) => row(t, 0, 40));
    expect(copyText(rows, 40, 0, 40)).toBe("⏺ Please look at the file called now x界 " + "漢".repeat(21));
  });

  it("reads the row after one ending at the edge as one column narrower", () => {
    // "hhh" would have fit on the second row at the full width.
    const rows = [
      "⏺ Please look at the file called exactly",
      "  aaaa bbbb cccc dddd eeee ffff gggg",
      "  hhh zz end.",
    ].map((t) => row(t, 0, 40));
    expect(copyText(rows, 40, 0, 40)).toBe(
      "⏺ Please look at the file called exactly aaaa bbbb cccc dddd eeee ffff gggg hhh zz end."
    );
  });

  it("joins a path selected on its own from the row one column short, reading the row above", () => {
    const rows = [
      { ...row("⏺ Please look at the file called exactly", 0, 40), outside: true },
      row("  /Users/example/code/work/some-really-", 0, 40),
      row("  long-project-name/src/index.ts for the", 0, 40),
    ];
    expect(copyText(rows, 40, 2, 32)).toBe("/Users/example/code/work/some-really-long-project-name/src/index.ts");
  });

  // Known limit: a word that ends exactly at the edge of the row it fills reads as cut
  // there, and takes the next word with it.
  it("joins the next word to a long word that ends exactly at the edge", () => {
    const rows = [
      "  nd/on/for/a/while?query=1&other=2 for details. Commit 3f9a",
      "  1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef0123456789abcdef",
      "  is the one that broke it.",
    ].map((t) => row(t));
    expect(copyAll(rows)).toBe(
      "  nd/on/for/a/while?query=1&other=2 for details. Commit 3f9a1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef0123456789abcdefis the one that broke it."
    );
  });
});

// The CLI's own bytes (Claude Code 2.1.337 at 60 columns), written into a real
// xterm: each row ends in "\r\r\n", words are placed by cursor moves, the builder's
// message is a band of background colour.
const CLI_OUTPUT = [
  "\x1b[48;5;237m\x1b[38;5;246m❯ \x1b[38;5;231mPlease list the files under \x1b[39m                              \x1b[49m",
  "\x1b[48;5;237m  \x1b[38;5;231m/Users/example/code/work/some-really-long-project-name/sr\x1b[39m \x1b[49m",
  "\x1b[48;5;237m  \x1b[38;5;231mc/components/deeply/nested/folder/Component.tsx and tell \x1b[39m \x1b[49m",
  "\x1b[48;5;237m  \x1b[38;5;231mme why it fails\x1b[39m                                           \x1b[49m",
  "",
  "\x1b[38;5;231m⏺\x1b[3G\x1b[39mThe\x1b[7Gfailing\x1b[15Gfile\x1b[20Gis",
  "\x1b[3G/Users/example/code/work/some-really-long-project-name/src",
  "\x1b[3G/components/deeply/nested/folder/Component.tsx\x1b[50Gand\x1b[54Git",
  "\x1b[3Gfails\x1b[9Gbecause\x1b[17Gthe\x1b[21Gimport\x1b[28Gpath\x1b[33Gis\x1b[36Gwrong.",
  "",
  "\x1b[3GSee\x1b[7G\x1b]8;id=mb8qjn;https://example.com/docs/very/long/path/that/goes/on/and/on/for/a/while?query=1&other=2\x07https://example.com/docs/very/long/path/that/goes/on/a\x1b]8;;\x07",
  "\x1b[3G\x1b]8;id=mb8qjn;https://example.com/docs/very/long/path/that/goes/on/and/on/for/a/while?query=1&other=2\x07nd/on/for/a/while?query=1&other=2\x1b[37G\x1b]8;;\x07for\x1b[41Gdetails.\x1b[50GThe\x1b[54Gbad",
  "\x1b[3Gcommit\x1b[10Gis\x1b[13G3f9a1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef01",
  "\x1b[3G23456789abcdef01234567\x1b[26Gand\x1b[30Git\x1b[33Gbroke\x1b[39Gthe\x1b[43Gbuild.",
  "",
  "\x1b[3G这是一段很长的中文句子用来测试中文在终端里面换行的时候会不",
  "\x1b[3G会被截断以及复制的时候会不会多出换行符号来这句话还要再长一",
  "\x1b[3G点才行",
].join("\r\r\n");

// Claude Code 2.1.337 at 40 columns: a row that ends at the edge, then a path.
const CLI_OUTPUT_40 = [
  "\x1b[38;5;231m⏺\x1b[3G\x1b[39mPlease\x1b[10Glook\x1b[15Gat\x1b[18Gthe\x1b[22Gfile\x1b[27Gcalled\x1b[34Gexactly",
  "\x1b[3G/Users/example/code/work/some-really-",
  "\x1b[3Glong-project-name/src/index.ts\x1b[34Gfor\x1b[38Gthe",
  "\x1b[3Gbug,\x1b[8Gand\x1b[12Gthen\x1b[17Gthe\x1b[21Gnext\x1b[26Gline\x1b[31Gof\x1b[34Gthis",
  "\x1b[3Greply\x1b[9Gfollows\x1b[17Ghere.",
  "",
].join("\r\r\n");

describe("bufferRows", () => {
  it("reads the rows above a selection as context, so a path selected alone copies whole", async () => {
    const terminal = new Terminal({ cols: 40, rows: 10, allowProposedApi: true });
    await new Promise<void>((resolve) => terminal.write(CLI_OUTPUT_40, resolve));
    const buffer = terminal.buffer.active;
    // From the path's "/" (row 1) to the end of "index.ts" (row 2).
    const rows = bufferRows(buffer, 1, 2, 40);
    expect(rows[0].outside).toBe(true);
    expect(copyText(rows, 40, 2, 32)).toBe("/Users/example/code/work/some-really-long-project-name/src/index.ts");
    expect(copyText(bufferRows(buffer, 0, 4, 40), 40, 0, 40)).toBe(
      "⏺ Please look at the file called exactly /Users/example/code/work/some-really-long-project-name/src/index.ts for the bug, and then the next line of this reply follows here."
    );
    terminal.dispose();
  });

  it("reads the CLI's rows from xterm so that each line copies whole", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    await new Promise<void>((resolve) => terminal.write(CLI_OUTPUT, resolve));
    const buffer = terminal.buffer.active;
    const rows = bufferRows(buffer, 0, 17, COLS);
    // The band reaches the row's end; the rows under it have no background.
    expect(rows[0].backgroundEnd).toBe(COLS);
    expect(rows[5].backgroundEnd).toBe(0);
    expect(copyText(rows, COLS, 0, COLS)).toBe(
      [
        "❯ Please list the files under /Users/example/code/work/some-really-long-project-name/src/components/deeply/nested/folder/Component.tsx and tell me why it fails",
        "",
        "⏺ The failing file is /Users/example/code/work/some-really-long-project-name/src/components/deeply/nested/folder/Component.tsx and it fails because the import path is wrong.",
        "",
        "  See https://example.com/docs/very/long/path/that/goes/on/and/on/for/a/while?query=1&other=2 for details. The bad commit is 3f9a1c2b7d4e5f60718293a4b5c6d7e8f9012345abcdef0123456789abcdef01234567 and it broke the build.",
        "",
        "  这是一段很长的中文句子用来测试中文在终端里面换行的时候会不会被截断以及复制的时候会不会多出换行符号来这句话还要再长一点才行",
      ].join("\n")
    );
    terminal.dispose();
  });

  it("keeps a space written before a line xterm wrapped, not the cell a wide character left empty", async () => {
    const copyOf = async (data: string) => {
      const terminal = new Terminal({ cols: 4, rows: 4, allowProposedApi: true });
      await new Promise<void>((resolve) => terminal.write(data, resolve));
      const text = copyText(bufferRows(terminal.buffer.active, 0, 1, 4), 4, 0, 4);
      terminal.dispose();
      return text;
    };
    expect(await copyOf("abc 界")).toBe("abc 界");
    expect(await copyOf("abc界")).toBe("abc界");
  });

  it("keeps the breaks of rows above the screen when its width changed", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const lines = ["  This is a separate line with its own ending", "  Another line.", ...Array(40).fill("  x")];
    await new Promise<void>((resolve) => terminal.write(lines.join("\r\r\n"), resolve));
    terminal.resize(48, 30);
    // What TerminalView marks: the row above the screen, from whose top the CLI
    // redraws. Clearing the screen leaves it alone.
    const marker = terminal.registerMarker(-terminal.buffer.active.cursorY - 1);
    await new Promise<void>((resolve) => terminal.write("\x1b[H\x1b[2J", resolve));
    expect(marker.line).toBeGreaterThanOrEqual(1);
    const buffer = terminal.buffer.active;
    expect(copyText(bufferRows(buffer, 0, 1, 48, marker.line + 1), 48, 0, 48)).toBe(lines.slice(0, 2).join("\n"));
    // Drawn at the present width, the same two rows read as one line wrapped
    // between words (the known limit of PRD Story 3).
    expect(copyText(bufferRows(buffer, 0, 1, 48), 48, 0, 48)).toBe(
      "  This is a separate line with its own ending Another line."
    );
    terminal.dispose();
  });

  it("keeps the breaks of rows drawn on a wider screen, which xterm wrapped when it narrowed", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    await new Promise<void>((resolve) => terminal.write(CLI_OUTPUT, resolve));
    const before: string[] = [];
    for (let y = 0; y <= 17; y++) before.push(terminal.buffer.active.getLine(y)!.translateToString(true).trimEnd());
    terminal.resize(47, 30);
    const buffer = terminal.buffer.active;
    let last = buffer.length - 1;
    while (last > 0 && buffer.getLine(last)!.translateToString(true).trim() === "") last--;
    expect(copyText(bufferRows(buffer, 0, last, 47), 47, 0, 47)).toBe(before.join("\n"));
    terminal.dispose();
  });
});

// Where the rows drawn at the present width begin, as TerminalView keeps it.
describe("trackDrawnWidth", () => {
  const lines = ["  This is a separate line with its own ending", "  Another line.", ...Array(40).fill("  x")];
  const flush = (terminal: Terminal, data = "") =>
    new Promise<void>((resolve) => terminal.write(data, resolve));
  // The two separate rows at the top, copied at 48 columns from the normal buffer.
  const copyTop = (terminal: Terminal, drawnFrom: number) =>
    copyText(bufferRows(terminal.buffer.normal, 0, 1, 48, drawnFrom), 48, 0, 48);

  it("marks the rows above the screen when the width changes, and keeps the mark through a clear", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.join("\r\r\n"));
    terminal.resize(48, 30);
    await flush(terminal, "\x1b[H\x1b[2J");
    expect(drawn.drawnFrom()).toBe(terminal.buffer.normal.baseY);
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("marks the normal buffer's rows when the width changes while the alternate one is shown", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.join("\r\r\n") + "\r\r\n\x1b[?1049h");
    terminal.resize(48, 30);
    await flush(terminal, "a full-screen view\x1b[?1049l");
    expect(terminal.buffer.active.type).toBe("normal");
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("marks the normal buffer's rows when output on its way switches to the alternate one", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    // Laid out for 60 columns and still queued when the width changes: it ends by
    // switching to the alternate buffer before the mark is placed.
    terminal.write(lines.join("\r\r\n") + "\r\r\n\x1b[?1049h");
    terminal.resize(48, 30);
    await flush(terminal, "a full-screen view\x1b[?1049l");
    expect(terminal.buffer.active.type).toBe("normal");
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("marks the normal buffer's rows from its own cursor, restored when the alternate one closes", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    // Twelve rows, the cursor left on the last; the alternate buffer is opened there.
    await flush(terminal, lines.slice(0, 12).join("\r\r\n") + "\x1b[?1049h");
    terminal.resize(48, 30);
    // Its own cursor moved to the top before it closes.
    await flush(terminal, "\x1b[1;1Ha full-screen view\x1b[?1049l");
    expect(terminal.buffer.active.cursorY).toBe(11);
    expect(drawn.drawnFrom()).toBe(11);
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("keeps older rows marked when a taller screen takes in the marked row and a redraw erases it", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.join("\r\r\n"));
    terminal.resize(48, 30);
    await flush(terminal);
    expect(drawn.drawnFrom()).toBe(12);
    // One row taller, the cursor at the bottom: xterm takes the marked row onto the
    // screen, and the CLI's redraw erases the screen.
    terminal.resize(48, 31);
    await flush(terminal, "\x1b[H\x1b[2J");
    expect(drawn.drawnFrom()).toBe(11);
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  // A paragraph laid out for 48 columns, wrapped between words, and where it starts.
  const paragraph = ["  This paragraph is long enough that it wraps", "  onto the next row."];
  const copyRows = (terminal: Terminal, from: number, drawnFrom: number) =>
    copyText(bufferRows(terminal.buffer.normal, from, from + 1, 48, drawnFrom), 48, 0, 48);

  it("marks where the normal buffer goes on, when the same output closes the alternate one and goes on", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.slice(0, 12).join("\r\r\n") + "\x1b[?1049h");
    terminal.resize(48, 30);
    // One chunk: close the alternate buffer, then a paragraph at the new width.
    await flush(terminal, "\x1b[1;1H\x1b[?1049l\r\r\n" + paragraph.join("\r\r\n") + "\r\r\n");
    expect(drawn.drawnFrom()).toBe(11);
    expect(copyRows(terminal, 12, drawn.drawnFrom())).toBe("  This paragraph is long enough that it wraps onto the next row.");
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("leaves the mark where it is when only the height changes while the alternate buffer is shown", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.join("\r\r\n"));
    terminal.resize(48, 30);
    // The CLI redraws its screen at the new width: a paragraph at the top, the
    // cursor at the bottom.
    await flush(terminal, "\x1b[H\x1b[2J" + paragraph.join("\r\r\n") + "\x1b[30;1H");
    expect(drawn.drawnFrom()).toBe(12);
    await flush(terminal, "\x1b[?1049h");
    terminal.resize(48, 31);
    await flush(terminal, "a full-screen view\x1b[?1049l");
    // The taller screen took in the marked row: the mark is the row above it now.
    expect(drawn.drawnFrom()).toBe(11);
    expect(copyRows(terminal, 12, drawn.drawnFrom())).toBe("  This paragraph is long enough that it wraps onto the next row.");
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("marks the row above the screen again when a redraw erases the mark on the screen", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 30, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    // Twelve rows above the screen, the cursor on the last row when the alternate
    // buffer opens; the width changes while it is shown.
    await flush(terminal, lines.join("\r\r\n") + "\x1b[?1049h");
    terminal.resize(48, 30);
    await flush(terminal, "a full-screen view\x1b[?1049l");
    expect(drawn.drawnFrom()).toBe(41);
    // The CLI redraws its screen, erasing the marked row.
    await flush(terminal, "\x1b[H\x1b[2J");
    expect(drawn.drawnFrom()).toBe(12);
    expect(copyTop(terminal, drawn.drawnFrom())).toBe(lines.slice(0, 2).join("\n"));
    drawn.dispose();
    terminal.dispose();
  });

  it("drops the mark when its row leaves the scrollback, with everything older", async () => {
    const terminal = new Terminal({ cols: COLS, rows: 10, scrollback: 20, allowProposedApi: true });
    const drawn = trackDrawnWidth(terminal);
    await flush(terminal, lines.slice(0, 20).join("\r\r\n"));
    terminal.resize(48, 10);
    await flush(terminal);
    expect(drawn.drawnFrom()).toBe(10);
    // Thirty rows at the new width: the scrollback holds twenty, the marked row and
    // all above it go.
    await flush(terminal, "\r\r\n" + Array(30).fill("  y").join("\r\r\n"));
    expect(drawn.drawnFrom()).toBe(0);
    drawn.dispose();
    terminal.dispose();
  });
});
