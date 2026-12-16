# PRD: Session search

**Version:** 1.1
**Last Updated:** 2026-12-16
**Status:** approved
**Owner:** Jasen

## Overview

One box, opened with ⌘F or a bar at the top of the sidebar, gets the builder to any
session in the sidebar fast. Typing finds a session by its name, project, worktree, note or
first message, or by something the builder or the agent said in it. Enter selects the
session; from a match in the conversation, the builder lands on that line when the terminal
can show it.

## Background & Context

- The sidebar holds 43 sessions in 25 projects. Cmd+1…9 reaches the first nine rows only;
  the rest need scrolling and opening folds.
- The builder often remembers what a session was about, not its name.
- Every comparable product starts with a filter over names, and its users then ask for
  search over the conversation. They value landing on the match most.
- Designed with a clickable mock: `.omt/probes/session-search/session-search.html`.

(source: docs/timeline/2026-12-16_session-search-ideation.md)

## Users & Stakeholders

| Role | Who | How they interact |
|------|-----|-------------------|
| Builder | Jasen (and future open-source users) | Runs dozens of sessions across many projects and switches between them all day |

## User Stories

### Story 1: Open the box from anywhere

**As a** Multi-Code user
**I want to** open a search box with one key or one click
**So that** finding a session starts at once, wherever I am

**Acceptance Criteria:**
- [ ] ⌘F opens the box over the app, with the cursor in it. It works with the focus in a terminal, the sidebar or the toolbox.
- [ ] A bar at the top of the sidebar, above the list, reads "🔍 Find a session" with `⌘F` at its right end, as in the mock. A click on it opens the box.
- [ ] Esc, ⌘F again, or a click outside the box closes it. Closing without a pick gives the focus back to where it was.
- [ ] Keys typed in the box never reach a terminal.
- [ ] While another dialog is open (New, Rename, Note, Duplicate, a confirmation), ⌘F does nothing. ⚠️ Assumption (G-1404).

### Story 2: With nothing typed, the sessions waiting for me, then my recent ones

**As a** Multi-Code user
**I want to** see the sessions waiting for me and the ones I used last as soon as the box opens
**So that** going to one of them needs no typing

**Acceptance Criteria:**
- [ ] With nothing typed, the box lists every session in the sidebar in two sections, as in the mock: "Waiting for you" (sessions with unread alerts), then "Recent" (the rest, the most recently selected first).
- [ ] "Waiting for you" is left out when no session waits.
- [ ] The session on screen comes last, marked "on screen". So ⌘F then Enter opens a session waiting for you, else the session selected before this one.
- [ ] "Selected" means any way the sidebar selects a session: a click, Cmd+1…9, Option+Shift+↑/↓, or this box.
- [ ] When each session was last selected is kept across restarts. Sessions never selected follow, in sidebar order. ⚠️ Assumption (G-1402).
- [ ] Each row shows the backend's icon, the session's name, its worktree (⑂ name) if any, the project's label in the project's colour, and its state: working, stopped, or its unread count.

### Story 3: Type to find a session by its name and details

**As a** Multi-Code user
**I want to** type part of a name, a project, a worktree, a note or the first message
**So that** I reach a session in a few keys

**Acceptance Criteria:**
- [ ] The list filters with each key. Matching ignores case. Words separated by spaces must all appear, each in any of the fields (`web login`).
- [ ] The fields are: the session's name as the sidebar shows it, the project's name as its header shows it, the worktree's name, the session's note, and its first message.
- [ ] The matched text is highlighted.
- [ ] A row whose match is not in the name or the project shows one more line naming the field: "Worktree: …", "Note: …" or "First message: …", with the match in sight.
- [ ] Order: a match at the start of a field first, then at the start of a word, then anywhere. Ties: the most recently selected first.
- [ ] Chinese text matches by characters. While an input method is still composing, the list waits for the composed characters.
- [ ] These results show under the heading "Sessions".

### Story 4: Find a session by what was said in it

**As a** Multi-Code user
**I want to** type something I remember the agent or I said
**So that** I find a session whose name I've forgotten

**Acceptance Criteria:**
- [ ] Under "Sessions", a section "Said in a session" lists sessions where one message contains every typed word. A message is one of the builder's prompts or one of the agent's replies. Tool calls, tool output and the agent's thinking are not searched.
- [ ] Only the session each sidebar row resumes is searched, for Claude Code and OpenCode both. Removed sessions and sessions not in the sidebar are not.
- [ ] The section shows once at least two characters are typed.
- [ ] One row per session. It shows the session's name, the project's label, who said it ("You", "Claude" or "OpenCode"), and a snippet of the newest matching message, the match in sight and highlighted. "+N more" says how many other messages in it match.
- [ ] A session already listed under "Sessions" is not listed again.
- [ ] Rows: the most recently selected session first.
- [ ] A message written while the box is closed is found the next time the box opens. ⚠️ Assumption: a few seconds' delay is fine.
- [ ] Right after Multi-Code starts, while the conversations are still being read, the section says "Reading N sessions…" and fills in as they are read.
- [ ] A session whose conversation can't be read (Claude Code deletes transcripts after about 30 days) is still found by its name and details; it just has nothing under "Said in a session".

### Story 5: Pick a result and land on it

**As a** Multi-Code user
**I want to** press Enter or click a result and be there
**So that** I can go on with that session at once

**Acceptance Criteria:**
- [ ] ↑ and ↓ move the highlight across both sections, and the list scrolls to keep it in sight. The mouse moves the highlight too. The first row is highlighted after each key.
- [ ] Enter or a click selects that session, as a click on its sidebar row does. The box closes, and the focus goes to the session's terminal.
- [ ] Whatever folds the session away opens: its project's fold, its project's "N stopped" line, or "Stopped projects". The sidebar scrolls to show its row.
- [ ] A stopped session is selected, not started, as a click on its row does.
- [ ] From "Said in a session", in a Claude Code session drawn by its classic renderer whose terminal still holds the line: the terminal scrolls to put the line in sight and marks it for a moment.
- [ ] Otherwise (OpenCode, Claude Code's fullscreen renderer, a stopped session, or a line no longer in the terminal): a bar above the terminal quotes the matched message, who said it and when. ✕ closes it, and it goes away when another session is selected.

### Story 6: Nothing matches

**As a** Multi-Code user
**I want to** know at once when nothing matches
**So that** I stop looking in the box

**Acceptance Criteria:**
- [ ] With no result in either section, the box says "No session in the list matches."
- [ ] The footer of the box shows the keys (↑ ↓ move, Enter open, Esc close) and "Sessions in the list only".

## Non-Functional Requirements

- **Performance:** The box opens within 100 ms of ⌘F. Results update within 50 ms of a key press for name and details, and within 200 ms for "Said in a session", once read. Measured load: 25 Claude Code transcripts, 117 MB, about 1.1 million characters of prompts and replies; 9 OpenCode sessions, 907 messages, 8.7 MB. Reading them at launch must not slow the terminals or the sidebar.
- **Security and privacy:** Transcripts and OpenCode's database are read only, never written. Nothing leaves the Mac. No copy of the conversation text is written to disk: it is kept in memory and read again at each launch. ⚠️ Assumption (G-1403).
- **Scalability:** Built for up to 200 sessions in the sidebar.
- **Accessibility:** Everything works from the keyboard alone.

## Technical Constraints

- The sessions' state still comes from hooks and the OpenCode service's events, never from transcripts (CLAUDE.md, Architecture).
- Multi-Code puts nothing into the OpenCode service and changes no setting of either CLI (CLAUDE.md, Architecture).
- Only Claude Code's classic renderer can be scrolled from outside the CLI. OpenCode and Claude Code's fullscreen renderer scroll themselves (`shared/replyStart.ts`).
- The UI stays compact and information-dense.

## Dependencies

- The projects epic's sidebar: project headers and colours, worktree grouping, the "N stopped" line and "Stopped projects" (`docs/specs/projects/prd.md`).
- The existing transcript readers for both backends and the terminal's scroll-to-line, from the phone link and "come back to the conclusion".

## Out of Scope

- Finding text inside a terminal. ⌘F opens the search box instead (G-1409).
- Search by tool output: "which agent hit this error", "which agent touched this file".
- Removed sessions, sessions not in the sidebar, and a contact's earlier sessions (before a `/clear`). Long-term history search is a separate tool's job.
- Pinyin initials (G-1405).
- Matching letters in order, as the New dialog's "Letters in this order" does.
- Search on the phone.
- Jumping to the matched message inside OpenCode (G-1406).

## Open Questions

See `docs/specs/session-search/gaps.md`. No blocker. Every open point has an assumption the
builder can change cheaply.

## Success Metrics

- The builder reaches any session in the sidebar with ⌘F, a few keys and Enter, in under
  3 seconds.
- The builder finds a session by something said in it when they don't remember its name.
- The builder stops scrolling and opening folds to find a session.

## Changelog

- v1.1 (2026-12-16): ⌘F instead of ⌘K, as the builder asked (G-1409).
- v1.0 (2026-12-16): First version. The button and the empty box's order follow the mock, as the builder asked.
