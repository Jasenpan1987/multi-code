# QA Report: Rough edges (T-1507)

**Date:** 2026-12-05
**Scope:** epic `rough-edges`, PRD v1.1: Stories 1 to 5, the non-functional requirements and
constraints, a regression pass over the projects epic's main flows, and OpenCode in isolation.
**Build:** branch `vs/qa-rough` at `projects` head `7096efb`, `pnpm build`.

## Summary

- **Criteria:** 27 checked (24 story criteria, 2 non-functional requirements, 1 constraint
  line): **23 pass, 4 fail, 0 not testable**. Parts of six passes can only be checked by the
  builder (listed under "Needs a human").
- **Bugs:** 2. **Bug 1 (medium):** copying from Claude's classic view breaks a long path
  when the row before it ends exactly at the screen's edge. It was reproduced with the real
  CLI's bytes (2.1.337) at 40 and 44 columns, live in the dev build. Three of the four fails
  come from it (Story 3, criteria 1 to 3). It is not one of the PRD's three known limits.
  **Bug 2 (low):** a restored session that can't start shows no reason, and the first list
  draws it as running for about 55 ms. A manual Start does the same today.
- **Automated:** `pnpm type` and `pnpm lint` clean. `pnpm test`: 124 files and 2446 tests
  pass, 28 skipped (2 files skipped, as before).
- **Regression (projects epic):** the 9 main flows pass.
- **OpenCode:** tested in isolation with no login and no copy of the builder's config: a
  session restores in its own session, and a copy event in its terminal is not intercepted.
  OpenCode's own drag-to-copy was not run, because it writes the system clipboard.

## How it was tested

The dev instance ran isolated: its own `--user-data-dir`, a fake `HOME`, a `PATH` without the
real install folders, a CDP port for the page and a Node inspector port for the main process,
both checked free first. Every `Runtime.evaluate` was checked for `exceptionDetails`. Mouse
and keys went through `Input.dispatch*`, and screenshots through `Page.captureScreenshot`.

- **`claude` was a stand-in** at `$HOME/.local/bin/claude`. It logs its start (folder,
  arguments, instance and spawn ids) and every byte its terminal sends it. It sends Claude's
  alert hooks through the `--settings` file Multi-Code gave it: SessionStart at start,
  UserPromptSubmit and Stop for each line typed (`hang` never stops, `exit` exits). It sends
  Claude's startup queries (XTVERSION, DECRQM 2026) and turns on focus reporting. It takes
  commands from a control file (print, raw bytes, exit, mouse tracking, a ticking counter).
  It prints in the classic renderer's way: rows end in `\r\r\n` and words are placed by
  cursor moves. The builder's message is a painted band, and long words are wrapped by
  wrap-ansi's `hard` rule.
- **The real CLI, with no model call.** Claude Code 2.1.337 was run in a second fake `HOME`
  with no credentials, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, `DISABLE_AUTOUPDATER=1`.
  It was given `--resume` of a crafted transcript and killed after 7 s, with nothing typed. It
  only drew the conversation. Those bytes, and the captured bytes in `wrappedCopy.test.ts`,
  were played into the app's terminal through the stand-in.
- **Copy** was a CDP drag over the terminal, then a `copy` event fired on the terminal's
  textarea with its own `DataTransfer`. The system clipboard was never used.
- **The quit question.** A native sheet can't be clicked from a script. In the main
  process, `dialog.showMessageBox` was wrapped. With a window, the real sheet was shown with
  an `AbortSignal`, read, and closed by the test within 2 s (a safety timeout of 8 s was
  never reached). The answer (Quit Anyway or Cancel) was then given to the app's code. The
  parentless box (no window) can't be aborted on macOS, so it was never shown: its call and
  arguments were recorded. `sheet-begin` / `sheet-end` came from the window's events. A quit
  was `app.quit()` over the inspector, or SIGTERM to the instance's own pid. A crash was
  `kill -9`.
- **The first draws at launch.** The main process was started paused (`--inspect-brk`) and
  hooked before anything ran: the answers of `load-contacts`, `list-instances` and
  `get-sidebar-fold`, with times. A recorder in the page logged every change of the sidebar's
  rows from before the first row was drawn.
- **Test data.** 13 contacts in 11 folders under the fake home: two projects with two
  sessions, a git repo with a linked worktree (`data-pipeline` and `data-pipeline-wt-ingest`),
  two noted sessions, one OpenCode contact, and a folder later deleted. Two contacts had a
  transcript (so they resume with `--resume`), the rest only a session id (`--session-id`).
- **Input from the desk.** A logger in the page recorded trusted input not sent by the test.
  The only foreign input was mouse moves (16:51 and 17:02 local time, as the window came to
  the front), with no clicks or keys. Mouse reporting was off then, so nothing reached a
  session, and no check was redone. The machine was heavily loaded during the run (load
  average up to 118), so the timings below are on the slow side.

## Results

### Story 1: full-size avatars

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 1.1 | Every row's avatar at 0.11's full size (Clawd 3 px per art pixel, OpenCode 6), under a header and alone alike | Pass | Clawd 33×24 (11×8 art at 3 px) and OpenCode 24×30 (4×5 at 6 px), in rows under a header and one-session rows, in all three themes. `34-*-sidebar`, `52-opencode-restored` |
| 1.2 | A row under a header and a one-session row at most 44 px; a header at most 22 px | Pass | 41 px under a header (Claude and OpenCode), 43 px one-session, 22 px headers, in light, dark and sepia |

### Story 2: a pencil only where it edits

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 2.1 | Header button "Note ✎" / "Edit note ✎", pencil after the text, tip pointing left | Pass | "Note✎" and "Edit note✎". The pencil is the button's last child, `.note-pencil`, `transform: matrix(-1, 0, 0, 1, 0, 0)`. Zoomed ×5: the tip points down-left, towards the text. `35-31-all3-edit-note-button-x5`, `35-33-all3-note-button-x5` |
| 2.2 | "Notes you left", "Your note" and "N notes" have no pencil | Pass | "Notes you left", "Your note", "2 notes". The only element in the page with ✎ is `.note-pencil` |
| 2.3 | A noted row shows a footnote-style mark after its name; tooltip as today | Pass | A bold `*`, 14 px, raised 3.3 px above the name, `rgb(143, 91, 0)`. Title "Your note, Today 15:44: …" with the note's text, aria-label "Has a note". `35-32-all3-noted-row-x3` |
| 2.4 | The pencil looks the same in light, dark and sepia | Pass | Same glyph, transform and colours in the three zoomed shots |

### Story 3: copied text without the screen's line breaks

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 3.1 | Classic view: text broken only because the row was full pastes as one line | **Fail** (Bug 1) | Passes for: the captured CLI bytes at 60 columns (prose, the builder's band, a path, a URL, a hash, Chinese); the real CLI's reply with two hyphenated paths at 60; the stand-in's layout of every kind of text at 48, 52 and 100. Fails with the real CLI's bytes at 40 and 44 columns. `20-copy-60cols-real-bytes`, `21-*`, `22-*` |
| 3.2 | A word, path, URL or hash cut mid-way is joined with nothing; Chinese likewise | **Fail** (Bug 1) | Joined right in every case above, Chinese included, and a path selected on its own from mid-row to mid-row. In Bug 1's case a space lands inside the path: `…/acme-corp-api-pa yments-gateway/…` |
| 3.3 | A line wrapped between two words is joined with one space, the next row's indent dropped | **Fail** (Bug 1) | Right everywhere except Bug 1's case, where the space after the full row is lost: `See also/Users/…` |
| 3.4 | Real line breaks stay: blank lines, list items, a next word that would have fit | Pass | Blank rows, `-` and `1.` items, nested rows and short lines kept at 48, 52, 60 and 100 |
| 3.5 | The input box's borders and other box-drawing lines are never joined | Pass | The `─` rules, `❯ hello` and the status line stay four lines at every width |
| 3.6 | OpenCode's and Claude's fullscreen copy unchanged | Pass | Alternate buffer: Multi-Code's handler stands aside, and xterm's own copy keeps the row break. OpenCode: a copy event in its terminal is neither set nor prevented. Option+drag (column selection) is xterm's own block copy. OpenCode's own drag-to-copy: needs a human |
| 3.7 | Known limits (G-1302 older-width rows, two real lines joined, G-1308) | Pass (as documented) | G-1308 shows up in the offline replay of the stand-in's layout at 72 columns (`…abcdef01234567and it broke…`). Older-width rows are covered by the unit tests only, not live. Bug 1 is a fourth case, not on this list |

### Story 4: a quit that asks once, where I can see it

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 4.1 | A sheet on the window; a minimized or hidden window brought back first; no window: in front, as today | Pass | `showMessageBox` got the window; `sheet-begin` 134 ms after the quit. The window minimized before a quit came back (`isMinimized` false), hidden came back (`isVisible` true), each with its sheet. Window closed: the parentless box. The screen part (one display here): needs a human. `10-quit-sheet-page-under-sheet` |
| 4.2 | Responsive while it asks; answering works at once | Pass | Under the sheet: `listInstances` answered in 1 ms, and a session's output kept arriving (3 ticks in 1.5 s). The sheet closed 2 ms after it was answered. A real click: needs a human |
| 4.3 | Working only by what it does: focus, mouse movement and clicks never count | Pass | Idle sessions got focus reports (`ESC[I`, `ESC[O`), six SGR motion reports, two wheel reports and the terminal's own replies (`ESC[?2026;0$y`) and stayed idle. The quit then went through with no question, in under 1 s. A session given typed input became busy and was the only one named |
| 4.4 | A second Cmd+Q or Dock Quit while it asks brings the window and sheet to the front | Pass | A second `app.quit()` with the window minimized under the sheet restored it, and the page got `focus`. No second sheet. The real Cmd+Q and the Dock's Quit: needs a human |
| 4.5 | Quit Anyway quits at once; Cancel keeps everything running | Pass | Quit Anyway: the app was gone 1.3 s after the answer, one answer. Cancel: all sessions still running, the same states. Also: a session that started working under the sheet got a second question naming both ("2 sessions are still working") |
| 4.6 | The red close button closes the window only; the Dock icon brings it back | Pass | `win.close()`: no window, the 4 sessions' processes still running. `activate` (what the Dock icon sends) made a new window listing them running |

### Story 5: open sessions come back

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 5.1 | A session running when Multi-Code stopped (Quit, crash, force quit, Mac restart) starts again in its own conversation, Claude Code and OpenCode alike | Pass | After five quits (SIGTERM or `app.quit()`, one of them Quit Anyway) and one `kill -9`: every marked session started again with its own id (`--resume <id>` where a transcript exists, `--session-id <id>` otherwise, as Start). The `kill -9` included a session mid-turn. OpenCode: `--session ses_…` on the fake home's service. A Mac restart: needs a human |
| 5.2 | Stopped, removed, or ended by itself: not started again | Pass | Marker cleared and not restored for: Stop (`kill-instance`; see the note on Stop below), Remove of a running session, the CLI exiting by itself, and typing `exit`. Marker kept through quits and the crash |
| 5.3 | One that can't start stays stopped with its reason, as a failed Start does today | **Fail** (Bug 2) | Folder deleted, and OpenCode not installed: both stay stopped and lose their marker. No reason is shown (a manual Start shows none either), and both were drawn as running for about 55 ms first. `01-restore-gone-folder`, `02-restore-cli-missing` |
| 5.4 | Restoring sends nothing to the agent; a session cut off by Quit Anyway is reopened, not continued | Pass | Each restored stand-in got only the terminal's replies and a focus report, never text or Enter. The session cut off mid-turn by Quit Anyway was reopened the same way |
| 5.5 | The sidebar shows restored sessions as running from the start; "Stopped projects" opens at launch only if nothing runs | Pass | The first list the window got and drew already had them running, never stopped first. Saved shut with sessions restored: shut. Saved shut with nothing to restore: open from the first draw. `60-launch-nothing-running` |

### Non-functional requirements and constraints

| # | Requirement | Result | Evidence |
|---|-------------|--------|----------|
| N1 | The restore starts sessions in stored order, without holding up the window | Pass | Started in the stored order every time. The window draws at once. Its list waits for the restore: answered 11 ms after it was asked; 62 ms with an OpenCode contact (OpenCode's login-shell read first); 125 ms after the crash, under load. See "Observations" |
| N2 | Nothing new sent; the copy reads only the selected rows; the marker is one field in contacts.json | Pass | `contacts.json` gained only `"open": true`. The copy handler reads the selection's rows (`bufferRows` from the selection's start to its end) |
| C1 | No new dependencies; the CLIs run as they are | Pass | No `package.json` or lockfile change in the epic. No setting written to any CLI config |

## Regression: the projects epic's main flows

| Flow | Result | Evidence |
|------|--------|----------|
| Grouping and folding | Pass | A click folded `api-gateway` to "▶ api-gateway 2" and back |
| "N stopped" | Pass | "1 stopped" showed `billing a`; "hide stopped" folded it again |
| Stopped projects | Pass | A click shuts and opens it; launch rule in 5.5 |
| A worktree session under its main project | Pass | `ingest` sits under `data-pipeline` with "⑂ data-pipeline-wt-ingest" and the title "In the git worktree …" |
| New: filter, Enter to start | Pass | Opened in the last pick's parent, with the cursor in the box and "● running" tags. Typing `bill` gave "1 match", highlighted. A highlighted project plus Enter started a session there, selected at the top, and closed the dialog |
| New: "already running", Esc | Pass | Enter on `billing-service`: "A Claude Code session is already running here: billing b". Esc closed the dialog. `40-new-already-running` |
| `+` on a header | Pass | "New Claude Code session" started "New session" at the top of `data-pipeline`, selected. "New OpenCode session" was disabled with "OpenCode isn't installed." while it wasn't |
| Cmd+1…9, Option+Shift+↓ | Pass | Cmd+3 and Cmd+1 went to the 3rd and 1st rows in sight. Option+Shift+↓ went to the two unread sessions in list order |
| Startup notes bar | Pass | With Stopped projects shut, a click on "notes" selected it and opened the section |

## Bugs

### Bug 1: a long path after a row that ends at the edge pastes broken (medium)

- **Steps:** in a Claude Code terminal in the classic view, about 40 columns wide, have a
  reply where a row ends exactly at the screen's edge and the next word is longer than a row
  (a path, a URL). Real CLI 2.1.337, resumed with no credentials, at 40 columns:

  ```
  ⏺ Please look at the file called exactly
    /Users/example/code/work/some-really-
    long-project-name/src/index.ts for the
    bug, and then the next line of this
    reply follows here.
  ```

  Select the reply and copy.
- **Expected:** `⏺ Please look at the file called exactly
  /Users/example/code/work/some-really-long-project-name/src/index.ts for the bug, …` on one
  line.
- **Actual:** `⏺ Please look at the file called exactly/Users/example/code/work/some-really-
  long-project-name/src/index.ts for the bug, …`. The space before the path is lost and a
  space lands inside it. At 44 columns the same happens to the second path of another reply:
  `See also/Users/example/code/work/acme-corp-api-pa yments-gateway/src/index.ts`.
- **Cause:** after a row filled to the edge, the CLI cuts the next row's long word **one
  column short** of the edge (column 39 of 40, 43 of 44). In both captures the next row was
  cut at the same point. `breakBetween` reads the full row plus a word too wide to have moved
  as a word cut at the edge, so it joins with nothing. It reads the row cut one short as not
  full, so it takes it for a wrap between words and puts in a space. Each half is a
  plausible reading; together they swap the space and the cut.
- **How often:** of six real captures (one reply at 40 columns, another with two long paths
  at 44, 52, 60, 72 and 90), a path broke at 40 and 44; the rest pasted right. Any reply with a path or URL longer than a row
  can hit it when the row before ends at the edge. The success metric ("a path copied out of
  a narrow Claude terminal pastes as one working path") fails in this case. Not covered by
  G-1302 or G-1308.
- **Suspect:** `workspace/app/src/renderer/components/wrappedCopy.ts`, `breakBetween`. A full
  row followed by a row whose long first word ends one column short of the edge, and goes on
  into the row after it, reads as: a space, then a cut. The two captures make a unit test;
  their rows are in Bug 1's text above and in the 44-column example.

### Bug 2: a restored session that can't start shows no reason, and flashes running (low)

- **Steps:** have a session running, quit, then delete its folder (or uninstall its CLI) and
  relaunch.
- **Expected:** it stays stopped with its reason (PRD 5.3).
- **Actual:** it stays stopped, OFFLINE, with no reason, and loses its marker. The first list
  the window gets has it as `running`: it is drawn in the running projects for about 55 ms,
  then drops into Stopped projects. A manual Start on such a session does the same today
  (stopped, no reason), so the reason part predates the epic. The flash is new with the
  restore.
- **Suspect:** `workspace/app/src/main/process-manager.ts`, `restoreOnce` / `spawnProcess`.
  The pty spawns, and the child exits at once (missing working folder, missing binary).
  `startError` is set only for a refusal (OpenCode 1.x) or a thrown error. A check before the
  spawn (the folder exists, the binary was found) would give the reason and keep it stopped
  from the first draw.

## Observations (not bugs)

- **There is no Stop control.** Nothing in the renderer or the phone calls `kill-instance`.
  The UI's ways for a session to stop are the CLI's own exit (`/exit`) and Remove. Story 5's
  "Stop" was tested through that IPC, which clears the marker as designed.
- **The sidebar is empty until the restore is done.** By design, so it never draws restored
  sessions stopped. With an OpenCode session to restore, that wait includes OpenCode's
  login-shell read: 332 ms here with a two-line `.zshrc`. A real shell takes longer (the
  code's own comment says about 1.4 s, and 9.4 s was seen here under load, though that read
  was not awaited).
- **A dev window takes the focus at every launch,** and a quit question brings it forward,
  over whatever the builder is using. Agents running dev builds should expect it.
- Under a sheet, `BrowserWindow.isFocused()` reads false (the sheet is the key window). The
  page's `focus` events show the window did come forward.

## Needs a human

- **A real quit with a working session:** Cmd+Q, and the Dock's Quit. Check that the sheet
  hangs on the window, in front, on the screen the window is on (try it with the window on a
  second screen). Click Quit Anyway: it quits once. Click Cancel: everything goes on. With
  the sheet up and another app in front, a second Cmd+Q or Dock Quit brings it forward.
- **A Mac restart and a Force Quit** with sessions open: they come back at the next launch.
- **Copy from the real Claude in a narrow window:** paths and sentences, and Bug 1's case
  (a long path right after a row that ends at the edge).
- **OpenCode:** drag-select in a session and paste. It should be as before (OpenCode copies
  by itself).
- **On the real screen:** the pencil and the `*` in the three themes, and the `*` on a
  running, selected row (only stopped noted rows were shown here).
- **A launch with an OpenCode session open:** how long the sidebar stays empty with the real
  login shell.
- **Restored Claude sessions:** the resumed conversation shows in each terminal (the held
  output). The stand-in's banner did show; the real CLI prints more.

## Proposed kanban items

Not added to `kanban.md` (this task commits the report only):

- Fix Bug 1 in `wrappedCopy.ts`, with the two real captures as unit tests (medium).
- Bug 2: a check before the spawn for a missing folder or binary, so the restore and Start
  show the reason (low).

## Screenshots

Kept in the QA run's screenshot folder (not committed):

- Launch and restore: `00-first-launch-nothing-running`, `01-restore-gone-folder`,
  `02-restore-cli-missing`, `03-restored-gw-main`, `04-after-crash-restore`,
  `60-launch-nothing-running`
- Quit: `10-quit-sheet-page-under-sheet` (the page under the sheet; the native sheet isn't in
  a page screenshot)
- Copy: `20-copy-60cols-real-bytes`, `21-copy-40cols-real-cli`, `21-copy-44cols-real-cli`,
  `21-copy-60cols-real-cli`, `22-copy-48cols-standin`, `22-copy-52cols-standin`,
  `22-copy-100cols-standin`, `23-copy-alt-buffer`
- Themes: `30-{light,dark,sepia}-docs-selected`, `31-*-edit-note-button-x5`,
  `32-*-noted-row-x3`, `33-*-note-button-x5`, `34-*-sidebar`, and the three side by side:
  `35-31-all3-edit-note-button-x5`, `35-32-all3-noted-row-x3`, `35-33-all3-note-button-x5`
- Regression: `40-new-already-running`, `41-regression-end`, `42-after-plus`
- OpenCode: `50-opencode-started`, `51-opencode-session`, `52-opencode-restored`
