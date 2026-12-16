# Kanban: Session search

**Generated:** 2026-12-16
**PRD Version:** 1.0
**Total Tasks:** 8
**Milestones:** M1 find by name and details, M2 find by what was said, M3 QA and review

Built on branch `feat/session-search`, one task at a time, in order. Each task ends with its
tests passing, `pnpm lint`, `pnpm type`, a check that it works, and a commit. The design
reference is the mock `.omt/probes/session-search/session-search.html`: where the PRD is
silent, do what the mock does.

## Task Overview

```mermaid
graph TD
  T1601[T-1601: remember the last selection] --> T1605
  T1604[T-1604: matching and order] --> T1605[T-1605: the box and the bar]
  T1602[T-1602: conversation text index] --> T1603[T-1603: index in the app and over IPC]
  T1603 --> T1606[T-1606: Said in a session]
  T1605 --> T1606
  T1606 --> T1607[T-1607: land on the line]
  T1607 --> T1608[T-1608: QA and review]
```

Critical path: T-1604 → T-1605 → T-1606 → T-1607 → T-1608, with T-1602 → T-1603 to be done
before T-1606.

## Milestone 1: find a session by its name and details

After M1, ⌘F or the bar opens the box; it lists sessions waiting for you, then recent ones,
and finds a session by name, project, worktree, note and first message.

### T-1601: remember when each session was last selected
- **Type:** data
- **Status:** done
- **Story:** Story 2
- **Description:** Add `lastSelectedAt?: number` (epoch ms) to `SavedContact` (`main/store.ts`) and `Instance` (`shared/types.ts`). An IPC call `mark-selected(id)` (preload, `ipc-handlers.ts`, `process-manager.ts`) sets it to now and saves contacts.json. The renderer calls it from `handleSelect` in `App.tsx`, the one place every selection goes through (a click, Cmd+1…9, the unread keys, a jump). Carry it through Duplicate? No: a duplicate is a new contact, never selected yet. Document the field in CLAUDE.md, Data Storage.
- **Acceptance:** A unit test in `process-manager.*.test.ts` (mock `./store`): marking sets the field, saves, and shows in `listInstances()`; an unknown id does nothing. After a restart the value is still there.
- **Blocks:** T-1605
- **Blocked by:** none
- **Parallel with:** T-1602, T-1604
- **Notes:** A save per selection is fine: contacts.json is small and written atomically. Never write it for a selection of the session already selected.

### T-1604: session matching and order (pure functions)
- **Type:** feature
- **Status:** done
- **Story:** Story 2, Story 3
- **Description:** A new `renderer/components/sessionSearch.ts` with tests. (1) `emptyList(instances, unread, selectedId)`: "Waiting for you" (unread > 0, not the one on screen), then "Recent" by `lastSelectedAt` newest first, never-selected after in sidebar order, the one on screen last with an "on screen" flag. (2) `matchSessions(query, items)`: split on spaces, ignore case; every word must appear in one of the fields name (as the sidebar shows it), project (as its header shows it), worktree, note text, first message; score per word 3 at a field's start, 2 at a word's start, 1 anywhere, summed; ties by `lastSelectedAt`. Each result says which field to show on a second line when the match is not in the name or project, and the highlight ranges per field. (3) `snippet(text, words)`: the text from a word's start a little before the first match, as the mock does.
- **Acceptance:** Vitest cases from the mock's data: `inv`, `web`, `税`, `dark`, `ocr`, two words in two fields, nothing typed, ordering ties, a Chinese match.
- **Blocks:** T-1605
- **Blocked by:** none
- **Parallel with:** T-1601, T-1602
- **Notes:** The name and project text must be the same strings the sidebar draws (`shared/projectGroups.ts` and the shared name-start helpers), not `alias` or the folder name directly.

### T-1605: the box, the bar and ⌘F
- **Type:** feature
- **Status:** done
- **Story:** Story 1, Story 2, Story 3, Story 5 (selecting), Story 6
- **Description:** A new `renderer/components/SessionSearch.tsx` (and its CSS) drawn as the mock draws the palette: the input ("Find a session: name, project, note, or something said in it"), sections "Waiting for you" / "Recent" or "Sessions", rows with the backend icon, name, ⑂ worktree, the project label in its colour, the state (working, stopped, unread count, on screen), the matched text highlighted, the footer (↑ ↓ move, Enter open, Esc close, "Sessions in the list only"), "No session in the list matches." A bar "🔍 Find a session ⌘F" at the top of the sidebar (`ContactList.tsx`) opens it. ⌘F in `App.tsx` toggles it, from any focus, and does nothing while a `.dialog-overlay` is open. ↑ ↓ and the mouse move the highlight; the first row is highlighted after each key. Enter or a click calls `openSession(id, "search")`; add `"search"` to `SelectSource` so the fold, the "N stopped" line or "Stopped projects" opens (`sessionJump.ts`). Esc, ⌘F or a click outside closes it and gives the focus back. While an IME composes, the list waits for `compositionend`.
- **Acceptance:** Component tests for keys, IME, the dialog guard and focus return. In a dev build with fake contacts (isolated `--user-data-dir`), driven over CDP: open with ⌘F and with the bar, pick a session in a folded project and one in "Stopped projects", check the row shows and the terminal has the focus, screenshot light and dark.
- **Blocks:** T-1606
- **Blocked by:** T-1601, T-1604
- **Parallel with:** T-1602, T-1603
- **Notes:** Keys typed in the box must never reach a terminal. The bar costs one row of height; keep it compact.

## Milestone 2: find a session by what was said in it

After M2, "Said in a session" lists sessions by their prompts and replies, and picking one
lands on the line or quotes it.

### T-1602: conversation text index (main process module)
- **Type:** feature
- **Status:** done
- **Story:** Story 4
- **Description:** A new `main/backends/sessionText.ts` with tests. For each tracked session (instance id, backend, session id, cwd) it keeps, in memory only, the builder's prompts and the agent's replies: who, text, time, in order. No tool calls, tool output, thinking or sidechains. Claude Code: read the transcript JSONL once, then only the bytes added since (keep the offset; a shorter file or another session id reads from the start). OpenCode: read `session_message` by `seq`, then only rows above the last seq, read-only, as `opencodeDb.ts` does. Reuse the existing row-to-entry code (`claudeTranscriptEntries`, `claudeTurnEntries`, the OpenCode equivalents) rather than a second parser. `search(query)`: every word in one message, ignore case; per instance the newest match, how many others match, and the instance's first prompt; plus how many sessions are still unread. Never write any file.
- **Acceptance:** Vitest with JSONL fixtures and a temporary SQLite db: prompts and replies found, tool output not, an appended line found after a refresh, a `/clear` (new session id) drops the old text, a removed instance is dropped. A read-only timing run over the builder's real sidebar sessions (25 Claude transcripts, 117 MB; 9 OpenCode sessions): report the first full read time and the search time.
- **Blocks:** T-1603
- **Blocked by:** none
- **Parallel with:** T-1601, T-1604, T-1605
- **Notes:** Reading must yield between files (and inside a big file) so the main process never stalls the terminals. Tests must not read the real HOME (tech-conventions).

### T-1603: the index in the app and over IPC
- **Type:** integration
- **Status:** done
- **Story:** Story 4
- **Description:** `process-manager.ts` owns one index: tracks every contact's current session (it already follows `/clear` and the OpenCode session a terminal shows), starts the background read after launch, drops removed contacts. IPC `search-said(query)` (preload, `ipc-handlers.ts`) refreshes what changed since the last read, then answers with the hits and the count still being read. Opening the box triggers the refresh; nothing polls.
- **Acceptance:** A test that a contact's session change moves the index to the new session. In a dev build: a message typed in a session is found the next time the box opens.
- **Blocks:** T-1606
- **Blocked by:** T-1602
- **Parallel with:** T-1604, T-1605
- **Notes:** The renderer never gets the whole text, only hits.

### T-1606: "Said in a session" in the box
- **Type:** feature
- **Status:** done
- **Story:** Story 3 (first message), Story 4
- **Description:** In `SessionSearch.tsx`, from two typed characters, call `search-said` and show the section under "Sessions": one row per session not already listed above, with name, project label, "You" / "Claude" / "OpenCode", the snippet with the match highlighted, "+N more"; rows by `lastSelectedAt`. "Reading N sessions…" while the index is still reading. Use the index's first prompt for the "First message" field of Story 3 for every session (today `firstMessage` is read only for rows named after their folder). Drop answers that arrive after a newer key.
- **Acceptance:** Component tests with a stubbed `search-said`. In a dev build with fake sessions: a word from a reply finds its session; a session already listed above is not repeated.
- **Blocks:** T-1607
- **Blocked by:** T-1603, T-1605
- **Parallel with:** none
- **Notes:** —

### T-1607: land on the matched line, or quote it
- **Type:** feature
- **Status:** done
- **Story:** Story 5
- **Description:** Picking a "Said in a session" row passes the matched message to the session's page. Claude Code in its classic renderer (`showsScrollback`), terminal holding the line: scroll it into sight and mark it for 2.5 s, reusing `replyNeedle` / `findReplyStart` from `shared/replyStart.ts` with the matched line of the message as the needle. Otherwise (OpenCode, Claude's fullscreen renderer, a stopped session, the line not found): a bar above the terminal, "Found here:", the quoted message, who said it and when, ✕ to close; it goes when another session is selected.
- **Acceptance:** Unit tests for picking the needle and the fallback choice. In a dev build: a Claude classic session scrolls to an old line; a stopped session shows the bar.
- **Blocks:** T-1608
- **Blocked by:** T-1606
- **Parallel with:** none
- **Notes:** Never write to the session's terminal to move it.

## Milestone 3: QA and review

### T-1608: QA and cross-model review
- **Type:** qa
- **Status:** done
- **Story:** all
- **Description:** Walk every acceptance criterion of the PRD in a dev build with fake contacts and an isolated `--user-data-dir`, over CDP, with screenshots; write `qa-report.md`. A cross-model review of the whole epic's diff, fix what is real. Bring `README.md` and `README.zh-CN.md` up to date. List the checks only the builder can do (real sessions, real IME).
- **Acceptance:** Every criterion checked or listed for the builder; review findings fixed or answered.
- **Blocks:** none
- **Blocked by:** T-1607
- **Parallel with:** none
- **Notes:** —

## Legend

- **Blocks:** This task must complete before the listed tasks can start
- **Blocked by:** This task cannot start until the listed tasks complete
- **Parallel with:** These tasks have no dependency and can be worked simultaneously

## Changelog

- 2026-12-16: Generated from PRD v1.0.
- 2026-12-16: T-1601 done. T-1604 done (the module is `searchMatch.ts`: `sessionSearch.ts` and `SessionSearch.tsx` differ only in case). T-1605 done with ⌘F instead of ⌘K (PRD v1.1, G-1409); its dev-build check found the last-selected time lost when a start or restart rebuilt the instance, fixed with a test. No DOM test library in the project, so the box's keys and clicks were checked over CDP.
- 2026-12-17: T-1602 done. The index is `main/session-text.ts`; each backend reads through a new `Backend.readMessagesFrom` (Claude by byte offset, OpenCode by `seq`, its last row read again). Measured over the builder's 38 sidebar sessions, read-only: the first full read 0.2 to 0.4 s, the longest main-process stall 10 ms (1 MB chunks), a second refresh 7 ms, a search under 1 ms.
- 2026-12-17: T-1603 done: `ProcessManager.searchSaid`, IPC `search-said`; the index reads every session 5 s after the launch's restore, and each search reads what is new for up to 150 ms. Its dev-build check moves to T-1606, which has the UI to drive it.
- 2026-12-17: T-1606 done. Checked in a dev build with fake Claude transcripts: hits by a reply and by a prompt, a stopped session, the first message of a renamed row from main, no session listed twice, a message written while the app runs found at the next open (T-1603's check). "Reading N sessions…" is covered by tests only.
- 2026-12-17: T-1607 done. A pick tries any terminal drawn into its scrollback (a stopped Claude session's too, while its terminal still holds the line), else quotes the match. Checked in a dev build with a stand-in CLI that draws a conversation between filler: the row scrolled into sight and marked (seen in a screenshot: a hidden window doesn't redraw its DOM rows); the bar for a running session without the line and for a stopped one; ✕ and another selection close it. The full suite's `cloneRepo` block fails the same on the code before this task (a race in its fake git, see the final report).
- 2026-12-17: T-1608 done: QA report, README in both languages, cross-model review (main clean in round 2, renderer in round 3) and `/code-review`; nine findings fixed, three answered with measurements (qa-report.md, Review).
