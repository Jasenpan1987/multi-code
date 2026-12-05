# Kanban: Rough edges (0.12.0)

**Generated:** 2026-12-05
**PRD Version:** 1.0
**Total Tasks:** 8
**Milestones:** M1 fixes (two lanes), M2 QA and review

Built on branch `projects` (the epic ships with it as 0.12.0). Two lanes in parallel, each
in its own worktree, merged `--no-ff` into `projects`, a GPT review per task: the UI lane
(renderer) and the main lane (main process, plus the sidebar's launch fold).

## Task Overview

```mermaid
graph TD
  subgraph UI[UI lane]
    T1501[T-1501: full-size avatars] --> T1502[T-1502: pencil and note mark]
    T1503[T-1503: copy without the screen's breaks]
  end
  subgraph MAIN[Main lane]
    T1504[T-1504: quit sheet on the window] --> T1505[T-1505: busy only from real input]
    T1505 --> T1506[T-1506: restore open sessions]
  end
  T1502 --> T1507[T-1507: QA]
  T1503 --> T1507
  T1506 --> T1507
  T1507 --> T1508[T-1508: review-loop, 3 rounds]
```

**Critical path:** T-1504 → T-1505 → T-1506 → T-1507 → T-1508. The UI lane runs alongside.

## Milestone 1: Fixes

### T-1501: Full-size avatars in every row
- **Type:** feature
- **Status:** done
- **Story:** 1
- **Description:** In `workspace/app/src/renderer/styles/global.css`, rows under a project
  header (`.group-body`) and one-session rows (`.group-solo`) use the small 24 px avatar
  (Clawd 22×16, OpenCode 16×20). Give every row the full size of 0.11 again (the `.avatar`
  base rule, 36 px; Clawd 3 px per art pixel, OpenCode 6), keeping the rows compact.
- **Acceptance:** in a dev build, every avatar is one full size; a row under a header and a
  one-session row are each at most 44 px, a header at most 22 px (measure over CDP).
- **Blocks:** T-1502
- **Blocked by:** none
- **Parallel with:** T-1503, T-1504

### T-1502: A pencil only where it edits; a footnote mark for a row's note
- **Type:** feature
- **Status:** done
- **Story:** 2
- **Description:** The pencil `✎` appears in five places (`App.tsx` header button,
  `NoteBars.tsx` "Your note" and "Notes you left", `ContactList.tsx` the row mark and the
  "N notes" jump). Keep it only on the header button, after the text ("Note ✎",
  "Edit note ✎"), drawn with its tip pointing left in every theme. Drop it from the two
  titles and the jump. Replace the row's pencil mark with a footnote-style mark after the
  name (small, raised, the note colour), same tooltip and aria label.
- **Acceptance:** live in a dev build with notes: the five places read as described, light,
  dark and sepia; tests that match the old texts updated.
- **Blocks:** T-1507
- **Blocked by:** T-1501 (same files)

### T-1503: Copy from a Claude classic terminal without the screen's line breaks
- **Type:** feature
- **Status:** done
- **Story:** 3
- **Description:** Claude Code's classic view writes each screen row as its own line, so
  xterm's selection copies a newline wherever a long line wrapped. Add a pure function (new
  file next to `TerminalView.tsx`) that takes the selected rows (text and display widths),
  the column count and the start and end columns, and joins rows: a row filled to the last
  column (one short before a wide character) whose last token and the next row's first
  token are together wider than a row → joined with nothing between; otherwise, when the
  next row is indented and its first word could not have fit after the row's last
  character → joined with one space, the indent dropped; else a real newline. Never join
  across blank rows, before a list or quote marker, or at box-drawing characters. In
  `TerminalView.tsx`, a capture-phase `copy` listener uses it only for Claude terminals in
  the normal buffer (not fullscreen or OpenCode, which copy by themselves).
- **Acceptance:** unit tests on rows measured from the real CLI at 60 columns (a path cut
  mid-token, a sentence wrapped at a space, Chinese, a list, a code block, the input box);
  live in a dev build: a long path and a long sentence in a narrow window paste as one line.
- **Blocks:** T-1507
- **Blocked by:** none
- **Notes:** the diagnosis is in `docs/timeline/2026-12-05_rough-edges.md`.

### T-1504: The quit question as a sheet on the window
- **Type:** feature
- **Status:** done
- **Story:** 4
- **Description:** `workspace/app/src/main/index.ts` (~120-156): `before-quit` shows
  `dialog.showMessageBox(options)` with no parent, app-modal, centred on some screen, and the
  app takes no input while it is up. Show the main window first (restore if minimized),
  then `dialog.showMessageBox(win, options)` as a sheet; keep the parentless box only when
  no window exists. While it asks, a second quit request brings the window and sheet to the
  front instead of being swallowed. "Quit Anyway" quits in one go; Cancel keeps all running.
- **Acceptance:** live in a dev build (fake HOME, a stand-in CLI marked working): the sheet
  hangs on the window, IPC keeps answering while it shows, a second quit focuses it, Quit
  Anyway exits once.
- **Blocks:** T-1505
- **Blocked by:** none
- **Parallel with:** T-1501, T-1502, T-1503

### T-1505: A session counts as working only from real input
- **Type:** feature
- **Status:** done
- **Story:** 4
- **Description:** `process-manager.ts` `noteWrite` (~744) marks a session busy on every
  write, focus reports (`ESC [ I` / `ESC [ O`) and mouse reports from xterm included, so
  almost every quit asks. Count only what `carriesInput` says is input. Esc and typed text
  still count.
- **Acceptance:** unit tests: a focus report and a mouse move leave an idle session idle;
  typing marks it busy; `unfinishedInstances` lists only working ones; live: quitting with
  idle sessions after moving the mouse over them asks nothing.
- **Blocks:** T-1506
- **Blocked by:** T-1504 (same lane)

### T-1506: Sessions open when Multi-Code stopped start again at launch
- **Type:** feature
- **Status:** done
- **Story:** 5
- **Description:** Keep a live marker per contact in `contacts.json` (`store.ts`, persisted
  by `process-manager.ts`): set when its session starts (any way), cleared when the builder
  stops or removes it, or when its CLI ends by itself while Multi-Code runs; left as it is
  when Multi-Code quits (cleanup's kills), crashes or the Mac restarts. At load, start every
  marked contact in stored order with its own session, Claude Code and OpenCode; one that
  can't start stays stopped with its reason. Nothing is written to the agent. The sidebar's
  launch fold (`useSidebarFold.ts`, `foldAtStart`) must read the list after the restore
  (today it can read it before `load-contacts`). Update CLAUDE.md's Data Storage line for
  `contacts.json`.
- **Acceptance:** unit tests for the marker's life (start, Stop, Remove, exit by itself,
  quit's cleanup); live: quit with two sessions running and one stopped, relaunch: the two
  run again in their own sessions, the stopped one stays stopped, "Stopped projects" opens
  only if nothing runs.
- **Blocks:** T-1507
- **Blocked by:** T-1505 (same lane)

## Milestone 2: QA and review

### T-1507: QA in a dev build
- **Type:** qa
- **Status:** done
- **Story:** all
- **Description:** OMT qa over every acceptance criterion of the PRD in an isolated dev
  build (fake HOME, stand-in CLIs, own user-data-dir), light, dark and sepia, screenshots;
  a report `docs/specs/rough-edges/qa-report.md`.
- **Acceptance:** each criterion passed or the bug it raised, fixed and re-checked.
- **Blocks:** T-1508
- **Blocked by:** T-1502, T-1503, T-1506

### T-1508: Review-loop, three rounds
- **Type:** qa
- **Status:** done
- **Story:** all
- **Description:** cross-model-review review-loop over `git diff master...projects` (this
  epic and the projects epic), gpt-6.2-sol (Gemini Neon if it can't be used), three rounds,
  fixing accepted findings after each.
- **Acceptance:** three rounds run; fixes tested; the not-fixed list given to the builder.
- **Blocks:** release
- **Blocked by:** T-1507

## Legend

- **Blocks:** This task must complete before the listed tasks can start
- **Blocked by:** This task cannot start until the listed tasks complete
- **Parallel with:** These tasks have no dependency and can be worked simultaneously

## Changelog

- 2026-12-05: Generated from PRD v1.0. Two lanes: UI (T-1501..T-1503), main (T-1504..T-1506).
- 2026-12-05: T-1504..T-1506 done and merged (04c356b). Quit asks as a sheet on the window,
  a second quit brings it forward, and Quit Anyway asks again if another session started
  working under the sheet; only real input (not focus, mouse or the terminal's replies to
  the CLI's queries) makes a session busy; `open: true` in contacts.json marks a session to
  start again at launch (kept through quit and crashes; cleared by Stop, Remove, the CLI
  ending, or a failed start), and the sidebar's launch fold reads the list after the restore.
  Each had a GPT review. Not checked live: an OpenCode restore (unit-tested; the real service
  was left alone) and the box with no window (unchanged).
- 2026-12-05: T-1501..T-1503 done and merged (cbdc713). Every avatar full size (rows 41 and
  43 px); the pencil only on "Note ✎" / "Edit note ✎", mirrored so its tip points left; a
  raised `*` marks a row's note; copying from Claude's classic view joins the rows it broke
  (`wrappedCopy.ts`), keeping blank lines, list items, tables, the input box, quotes, diff
  lines and rows drawn at an older width. Each had a GPT review (T-1503 two). A third copy
  limit found (G-1308). T-1507 QA is next.
- 2026-12-05: T-1507 done (`qa-report.md`, eef8f58): 27 criteria, 23 pass, 4 fail; the
  projects regression pass (9 flows) passes; OpenCode restore checked in isolation. Bug 1
  (medium): after a row that ends at the edge the CLI cuts the next long word one column
  short, and the copy puts a space inside the path; fixing in vs/fix-copy. Bug 2 (low): a
  restored session that can't start shows no reason and flashes running; fixing in
  vs/fix-restore.
- 2026-12-05: QA bugs fixed and merged: bug 2 (38b08bd, a session that can't start says why
  from the first list, for a restore and a manual Start), bug 1 (38c8519, after a row ending
  at the edge the CLI's next row is one column narrower; 28 captures from the real CLI copy
  right). Each had a GPT review. Full test run: 2462 passed. T-1508 started.
- 2026-12-05: T-1508 done (ca71de5). Review-loop over `git diff master...projects` in four
  areas (folders and New, sidebar, main process, copy), gpt-6.2-sol, three rounds after a
  first launch that ran without area paths (its copy findings were fixed first). Accepted
  and fixed: the copy's older-width boundary in five cases (alternate buffer, saved cursor,
  same-chunk output, height-only resize, an erased marker), no restore on a userData another
  Multi-Code holds (`contacts.lock`), no pick saved for a refused start. Round 3's one fix
  (an erased marker) was not reviewed again. The rest is in `.omt/rough-edges-decisions.md`.
- 2026-12-06: After the builder's look: "▸ N stopped" back under the rows, one-session rows indented, a colour per project with a stripe on its rows and a header bubble. Released as 0.12.0 with the projects epic (GitHub Release v0.12.0, master 51825d2).
