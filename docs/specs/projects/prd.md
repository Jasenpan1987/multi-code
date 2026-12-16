# PRD: Projects

**Version:** 1.8
**Last Updated:** 2026-12-11
**Status:** approved
**Owner:** Jasen

## Overview

Two changes about projects. The New dialog's Open folder mode becomes a small folder browser:
it opens in the folder the builder picked from last time, typing filters that folder, and a
click or Enter on a project starts the session, so no trip through the macOS picker. The
sidebar groups sessions under their project folder, with folding, so a long list stays short
and each project's sessions sit together.

## Background & Context

- Finding an existing project's folder in the macOS picker takes the builder a long time and
  tires the eyes. Most of the company's repos share one long prefix, and `~/code/work` alone
  holds 80 folders. The builder wants to type the part that tells them apart and click.
- The sidebar lists 35 sessions from 23 project folders in one list, which the builder finds
  messy. T3 Code's sidebar can group threads by project; the builder wants that.
- Both designs were settled with clickable mocks: `.omt/probes/t3-ideas/project-search.html`
  (v2, the folder browser) and `.omt/probes/t3-ideas/group-by-project.html`.
- The Open folder mode, Clone from Git, the folder picker's New Folder button and the
  refusal of a missing path come from the `new-project` epic; this epic keeps them.

(source: docs/timeline/2026-12-01_projects-ideation.md; docs/specs/new-project/prd.md)

## Users & Stakeholders

| Role | Who | How they interact |
|------|-----|-------------------|
| Builder | Jasen (and future open-source users) | Starts sessions on existing projects; runs many sessions across many projects |

## User Stories

### Part A: the New dialog finds a folder by browsing and typing

### Story A1: Open folder is a folder browser

**As a** Multi-Code user
**I want to** see the folders of one folder and move through them in the New dialog
**So that** I can reach a project without the macOS picker

**Acceptance Criteria:**
- [ ] In Open folder mode the dialog shows a Project box, a path line above a list, and the list of folders in the current folder. Browse… stays next to the box and opens today's macOS picker.
- [ ] The cursor is in the Project box when the dialog opens.
- [ ] The path line shows the current folder from the home folder (`~ / code / work`); clicking any part of it goes to that folder.
- [ ] The list shows folders only: no files, no hidden folders (name starting with `.`), no `node_modules`.
- [ ] Each row shows the folder's name and how long ago it changed ("today", "3 d", "2 w", "4 mo"), and `›` when it has folders inside. No icons.
- [ ] A row whose folder already has a session in Multi-Code shows "● running" when a session with the chosen backend runs there, else "N in Multi-Code"; hovering it names those sessions.
- [ ] With nothing typed, the first row is "Use this folder: <name>", then the folders, most recently changed first. ⚠️ Assumption: recent change, not name (G-1204).
- [ ] A folder Multi-Code can't read shows "Can't read this folder", and going up still works.
- [ ] Listing a folder never reads inside a folder macOS asks permission for (`~/Desktop`, `~/Documents`, `~/Downloads`, iCloud Drive, each volume under `/Volumes`): such a row shows `›` and its own time, and is not taken for a project. Going into one asks macOS, as Finder does. (added v1.1)
- [ ] The home folder's list leaves out `Library`, as Finder does. (added v1.1)
- [ ] "Changed" is the folder's own modification time. (added v1.1)

**Notes:** Clone from Git, Backend and Alias are unchanged. Esc closes the dialog (it had no Esc before; added v1.1).

### Story A2: It opens where I picked last

**As a** Multi-Code user
**I want to** the browser to open in the folder I picked from last time
**So that** my usual projects are one keystroke away and other folders one step up

**Acceptance Criteria:**
- [ ] Before the first pick ever, the browser opens in the home folder.
- [ ] After a pick, the next New opens in the folder the picked folder is in. A pick is: a session started from the browser, "Go to it" (Story A6), or a folder chosen with Browse….
- [ ] The starting folder is kept across restarts of Multi-Code.
- [ ] If that folder no longer exists, the browser opens in the nearest folder above it that exists.

### Story A3: Move up and down

**As a** Multi-Code user
**I want to** go into a folder and back out with the keyboard or the mouse
**So that** depth doesn't matter, as in a file browser

**Acceptance Criteria:**
- [ ] → (cursor at the end of the box), Tab, or a click on `›` goes into the highlighted folder; the box empties.
- [ ] ← or Backspace in an empty box goes up one folder, with the folder you came from highlighted.
- [ ] ↑ and ↓ move the highlight; the list scrolls to keep it in sight.
- [ ] Going up stops at the disk's root `/`. ⚠️ Assumption (G-1205).

### Story A4: Type to filter the folder

**As a** Multi-Code user
**I want to** type part of a folder's name and see only the matches
**So that** I don't read through 80 long names

**Acceptance Criteria:**
- [ ] The list filters with each key; matching ignores case. Words separated by spaces must all appear, in any order (`api pay`).
- [ ] The matched letters are highlighted in yellow.
- [ ] In each row, a name prefix shared by 5 or more folders of the current folder is grey: the longest such prefix that ends in `-` and is shorter than the name.
- [ ] Order: names whose part after the grey prefix starts with the typed text; then a match at the start of a word (after `-`, `_`, `.`, or at the name's start); then a match anywhere. Ties: most recently changed first.
- [ ] When no name contains the typed text, names that have its letters in order are listed under "Letters in this order" (`admntf` finds `…-admin-notifications`). Not shown when there are plain matches.
- [ ] The list's heading gives the number of matches. When nothing matches at all, the list says so and points to ←, a typed path and Browse….

### Story A5: Start a session with one click or Enter

**As a** Multi-Code user
**I want to** start the session the moment I pick the project
**So that** I don't have to press Create

**Acceptance Criteria:**
- [ ] A click or Enter on a project starts the session there with the chosen Backend and Alias (an empty Alias means the folder's name, as today); the dialog closes.
- [ ] A project is a folder that is a git repo, or a folder with no folders in it. A click or Enter on any other folder goes into it.
- [ ] The highlighted project row shows a Start button. "Use this folder" starts the session in the current folder.
- [ ] Create starts the session on the highlighted row, project or not.

### Story A6: A folder that already has a running session

**As a** Multi-Code user
**I want to** be offered the running session before a second one starts
**So that** I don't open duplicates by mistake

**Acceptance Criteria:**
- [ ] Picking a folder where a session with the chosen backend runs shows, under its row: "A <Claude Code|OpenCode> session is already running here: <name>", with Go to it and Start another. Nothing starts yet.
- [ ] Enter (or Create) means Go to it: the dialog closes and the sidebar switches to that session.
- [ ] A held Enter only raises the question; Go to it takes a fresh Enter. Keys held through Go to it or a start never reach the session's terminal. (added v1.1)
- [ ] Start another follows today's rule: a second session in that folder with that backend needs an Alias. With Alias empty, the dialog shows today's warning and puts the cursor in Alias.

### Story A7: Typed paths still work

**As a** Multi-Code user
**I want to** type or paste a path
**So that** I can jump anywhere at once

**Acceptance Criteria:**
- [ ] Text starting with `~` or `/`, or holding a `/`, is a path: the list shows the folder before its last `/`, filtered by the text after it (`~/code/study/rust`). A path without `~` or `/` at the start is read from the current folder (`packages/w`).
- [ ] While a path is typed, → on a highlighted folder completes the path with it and a `/`.
- [ ] A path to a folder that doesn't exist shows "No folder <path>" and starts nothing, as Open folder refuses one today.

### Part B: the sidebar groups sessions by project

### Story B1: Sessions sit under their project

**As a** Multi-Code user
**I want to** see each project's sessions together under its name
**So that** a list of 35 sessions isn't one long mix

**Acceptance Criteria:**
- [ ] A project is the folder a session runs in. All sessions in one folder are under one header with the folder's name. ⚠️ Assumption: the folder's name, not renamable (G-1202).
- [ ] A session whose folder is a linked git worktree (Claude's `--worktree`, `git worktree add`, or any other) belongs to the project of its repository's main folder, the main working tree, as if it ran there. Its row shows the worktree's folder name in small grey after the session's name (`⑂ feature-auth`). A bare repository's worktree, a submodule, or a worktree whose main folder is gone stays a project of its own. (added v1.3)
- [ ] Each project header has its own colour, fixed by the project's folder (dragging, starting, stopping or restarting never changes it); two adjacent headers never share one; no header is the sidebar's own blue or green; its text stays readable (at least 4.5:1). Rows under a header, and its "▸ N stopped" line, carry a thin stripe of that colour on the left. A stopped project's header is a paler version. Hovering a header shows a small bubble with the project's name and folder. (added v1.6)
- [ ] A click on a header folds or unfolds it. A folded header shows its number of sessions, the red total of their unread alerts, and a blue dot while one of them works.
- [ ] ~~A project with one session has no header: its row shows the session's name, and the project's name in small text under it when the two differ. Its row is indented as the rows under a header are, so every avatar and name starts on one line. (added v1.5)~~ (deprecated v1.7)
- [ ] Every project has a header, also one with a single session, in both sections. Its row sits under the header as any other (B2), and the header folds it, shows `+` and has the header's menu. (added v1.7)
- [ ] Folding is kept across restarts.
- [ ] An alert never unfolds a project by itself.
- [ ] The grouped list replaces today's single list; there is no switch. ⚠️ Assumption (G-1203).

### Story B2: What a row shows inside a project

**As a** Multi-Code user
**I want to** tell a project's sessions apart
**So that** rows don't all read as the project's name

**Acceptance Criteria:**
- [ ] A row under a header shows the session's name.
- [ ] A session whose name is still the folder's name shows its first message instead, in grey italics; one with no message yet shows "New session". ⚠️ Assumption (G-1201).
- [ ] Everything else on the row is as today: avatar, context figure, note mark, unread badge, Start button.
- [ ] ~~Every row has the small avatar, a one-session row too, so all avatars are one size. (added v1.3)~~ (deprecated v1.4: every row has the full-size avatar instead, `docs/specs/rough-edges/prd.md` Story 1)

### Story B3: Running first, the rest folded away

**As a** Multi-Code user
**I want to** see what runs, with stopped sessions and projects out of the way
**So that** the list fits on one screen

**Acceptance Criteria:**
- [ ] Inside a project, running sessions come first, then stopped ones, each in the builder's order.
- [ ] In a project with a running session, its stopped sessions fold away behind a "▸ N stopped" line right under its running rows (with their unread total). A click shows them under the line, which stays where it is and reads "▾ N stopped"; a click on it folds them again, as an accordion does. N counts every stopped session, open or shut. (changed v1.1 to a button in the header; changed back v1.5: in the header it left no room for the project's name; changed v1.8: the line stays in its place when open, where it used to move below the stopped rows as "▾ hide stopped")
- [ ] Projects with a running session come first, in the builder's order. Projects with none are under "Stopped projects (N)" at the bottom, folded by default, in the builder's order.
- [ ] When the sidebar starts with no session running (as after every launch), "Stopped projects" is open, whatever was saved; a click shuts it as usual. (added v1.2)
- [ ] A project whose last running session stops goes to Stopped projects; one whose session starts goes back to its place.
- [ ] ~~The session shown in the terminal is never folded away.~~ (changed v1.1) The builder's fold wins: a header (or the shut Stopped projects) that holds the session on screen stays folded and shows a mark. A stopped session that is selected stays drawn under its project's shut "▸ N stopped" line (changed v1.8: under the running rows, with the line below it). Every way of opening a session other than a click on its row (Option+Shift+↓/↑, the notes jump, the startup notes bar, New → Go to it, a new session) opens whatever folds it away first.

### Story B4: My order, by drag

**As a** Multi-Code user
**I want to** put projects and sessions in my own order
**So that** my main projects stay on top

**Acceptance Criteria:**
- [ ] Dragging a header moves the project among projects of its group (running or Stopped projects). Dragging a session moves it inside its project only, among the sessions in its own state (running or stopped). (changed v1.7: there is no one-session row to drag as its project)
- [ ] While dragging, the session or project being dragged is a dashed gap in its own place, as tall as it is (for a project, its whole block with its rows). The gap follows the pointer among the places it can land, and what it passes slides aside, so the list always shows the result of letting go. The gap moves past a neighbour once the pointer is beyond that neighbour's middle, so it doesn't flicker on a boundary. (added v1.7; the builder's pick of option B in `.omt/probes/drag-gap/drag-gap.html`)
- [ ] Letting go over the list puts it where the gap is. Esc, or letting go outside the list, puts everything back as it was and saves nothing. (added v1.7)
- [ ] The order is kept across restarts.
- [ ] A new or duplicated session goes to the top of its project; a session in a folder with no project yet makes a project at the top.

### Story B5: Start a session from a project

**As a** Multi-Code user
**I want to** start another session in a project from its header
**So that** I skip the New dialog for a project I already have

**Acceptance Criteria:**
- [ ] Hovering a header shows `+`; it opens "New Claude Code session" and "New OpenCode session". Either starts a session in that folder at once, without the dialog.
- [ ] Right-click on a header: the same two, then "Fold all other projects", "Unfold all", and "Open in VS Code".
- [ ] ~~Right-click on a one-session row: today's session menu, plus "New Claude Code session in <project>" and "New OpenCode session in <project>".~~ (deprecated v1.7: every project has a header, with its `+` and its menu)

### Story B6: The keys still work

**As a** Multi-Code user
**I want to** keep switching with the keyboard
**So that** grouping doesn't slow me down

**Acceptance Criteria:**
- [ ] `Cmd+1`…`Cmd+9` go to the first nine session rows in sight, top to bottom; folded sessions are skipped.
- [ ] `Option+Shift+↓/↑` goes to the next or previous session with unread alerts across all projects, in list order, and opens whatever folds it away.
- [ ] The "N notes" jump opens whatever folds a noted session away.

## Non-Functional Requirements

- **Performance:** the list shows within 200 ms of opening the dialog or moving into a folder of 500 folders, and filtering keeps up with typing in such a folder. ⚠️ Assumption: targets set by Claude.
- **Privacy and safety:** the browser reads only folder names, change times, and whether a folder is a git repo. It never reads file contents and writes nothing to disk except Multi-Code's own remembered state.
- **Compactness:** a header at most 22 px, a row under a header at most 41 px (the full-size avatar of `docs/specs/rough-edges/prd.md` Story 1 took it from 36 px). ~~The grouped sidebar is no taller than today's list for the same sessions when every project is unfolded and the folding rules are on; a one-session row at most 44 px (added v1.1; measured: the builder's 12 running sessions take 598 px, today's list 684 px).~~ (dropped v1.7: a header for every project costs 20 px per one-session project. Measured in a dev build on fake contacts of the builder's shape, 23 projects of which 15 have one session: 819 px to 879 px with Stopped projects shut, 1543 px to 1843 px with it open. The builder accepted it.)

## Technical Constraints

- macOS only, as the rest of Multi-Code. Browse… stays the system picker.
- No new dependencies.
- State stays in Multi-Code's own data folder, never in the CLIs' config or the projects.

## Dependencies

- None outside Multi-Code. Builds on the `new-project` epic (Open folder, Clone from Git) and today's sidebar order and alert counts.

## Out of Scope

- Searching several folders at once, or the whole disk (v1 of the mock did this; the builder chose a browser).
- Listing folders from Claude Code's or OpenCode's own history.
- Places or favorites in the browser; sort by name (G-1204).
- Renaming a project header (G-1202); grouping on the phone app (its rows name their project instead: mobile-v2 PRD v1.2, Story 2).
- Snooze (dropped by the builder, 2026-12-01).
- The cache-expiry hint, dev-server list, worktree in Duplicate and ⌘K search from the same research: no decision yet.
- Showing git branches or other git details in the browser.

## Open Questions

See `docs/specs/projects/gaps.md`.

None open. The five assumptions below were accepted by the builder on 2026-12-02 as written:
- G-1201: a never-renamed session's row: first message?
- G-1202: header name: the folder's name only?
- G-1203: grouping replaces today's list, no switch?
- G-1204: browser order: most recently changed?
- G-1205: going up past the home folder to `/`?

## Success Metrics

- The builder starts a session on an existing project by typing a few letters of its name and pressing Enter, without opening the macOS picker.
- With the builder's 35 sessions in 23 projects, the running sessions fit on one screen without scrolling.
- The builder finds a project's sessions together, without scanning the whole list.

## Changelog

- v1.0 (2026-12-02): Approved by the builder, with the assumptions of G-1201 to G-1205 accepted as written.
- v1.8 (2026-12-11): The builder's call: the "N stopped" line works as an accordion's header, staying right under the running rows when open, with the stopped rows under it (B3).
- v1.7 (2026-12-11): The builder's calls. Every project has a header, one with a single session too, in both sections ("even with only one, I want it to have a group"); the one-session row, its project line, its drag as a project and its extra menu items go, and the compactness limit is dropped, with the measured cost (B1, B4, B5). A drag shows a gap that follows the pointer while the rest slide aside, in place of a thin line on the edge it would land against, which the builder took for a row divider and so thought the drag was broken (B4).
- v1.6 (2026-12-06): The builder's call: a colour of its own for each project's header (fixed per folder), a stripe of it on its rows, and a bubble naming the project and its folder on hover.
- v1.5 (2026-12-06): The builder's calls after looking at it: "N stopped" goes back to a line of its own under the project's rows (in the header it squeezed the name out), and one-session rows are indented like the rows under a header (flush left, they stuck out).
- v1.4 (2026-12-05): The small avatar for every row is replaced: seeing it, the builder wants the full size for every row (`docs/specs/rough-edges/prd.md`, Story 1).
- v1.3 (2026-12-05): The builder's calls: a session in a git worktree sits under its repository's main project, its row naming the worktree (B1); every avatar is the small one (B2). "Fork into a new worktree" in Duplicate is left for later.
- v1.2 (2026-12-05): After QA, the builder chose that "Stopped projects" opens when the sidebar starts with no session running (B3), so the list is not one line after a launch.
- v1.1 (2026-12-05): Changes made while building, each decided by the supervisor and logged in `.omt/projects-decisions.md`: the builder's fold wins over the shown session and jumps open what hides it (B3); "N stopped" is a button in the header (B3); no reads inside macOS-protected folders, `Library` hidden at home, a folder dated by its own time (A1, the last after a check on the builder's real folders); Esc closes the dialog (A1); held keys never reach a session (A6); size limits for the sidebar (non-functional).
