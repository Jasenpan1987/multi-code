# PRD: Rough edges (0.12.0)

**Version:** 1.2
**Last Updated:** 2026-12-05
**Status:** approved (from the builder's answers, 2026-12-05)
**Owner:** Jasen

## Overview

Five fixes the builder hit in daily use, released with the projects epic as 0.12.0: the
sidebar avatars back to their full size, the note pencil only where it edits, copied text
free of the screen's line breaks, a quit that asks once and in plain sight, and the
sessions that were open coming back at the next launch.

## Background & Context

Raised by the builder on 2026-12-05 after a demo of the projects epic; the copy and quit
causes come from two investigations the same day.
(source: docs/timeline/2026-12-05_rough-edges.md)

## Users & Stakeholders

| Role | Who | How they interact |
|------|-----|-------------------|
| Builder | Jasen (and future open-source users) | Runs many sessions, copies paths out of them, quits and reopens Multi-Code daily |

## User Stories

### Story 1: Full-size avatars

**As a** Multi-Code user
**I want to** see every session's avatar at its full size
**So that** the sidebar is easy to read

**Acceptance Criteria:**
- [ ] Every row's avatar is the full size of 0.11 (Clawd 3 px per art pixel, OpenCode's mark 6), rows under a header and one-session rows alike.
- [ ] Rows stay compact: a row under a header and a one-session row at most 44 px; a header at most 22 px.

**Notes:** This replaces the projects PRD's v1.3 line ("every avatar is the small one").

### Story 2: A pencil only where it edits

**As a** Multi-Code user
**I want to** see the pencil only on what edits a note
**So that** it means one thing

**Acceptance Criteria:**
- [ ] The session header's button reads "Note ✎" or "Edit note ✎": the pencil after the text, its tip pointing left.
- [ ] "Notes you left" (the startup bar), "Your note" (the note bar) and the sidebar's "N notes" jump have no pencil.
- [ ] A row with a note shows a footnote-style mark after its name instead of a pencil; its tooltip is as today. ⚠️ Assumption: a small raised mark in the note colour (G-1301).
- [ ] The pencil looks the same in the light, dark and sepia themes.

### Story 3: Copied text without the screen's line breaks

**As a** Multi-Code user
**I want to** paste what I copied from a session as it was written
**So that** a path or a sentence the screen wrapped isn't broken in two

**Acceptance Criteria:**
- [ ] In a Claude Code terminal in its classic view, text the CLI broke onto the next row only because the row was full pastes as one line.
- [ ] A word, path, URL or hash cut in the middle is joined with nothing between the parts; Chinese text likewise.
- [ ] A line wrapped between two words is joined with one space, and the next row's indent is dropped.
- [ ] Real line breaks stay: blank lines, list items, and any row break where the next row's first word would have fit on the row before.
- [ ] The input box's borders and other box-drawing lines are never joined.
- [ ] Copying from OpenCode and from Claude Code's fullscreen view is unchanged (they copy by themselves and already join wrapped rows).
- [ ] ⚠️ Known limits: two real lines may be joined when the first fills the row to its end and the next one's first word could not have fit after it; rows drawn at an older window width stay as they were (G-1302); when a long word's last part exactly fills its row, the next word is joined to it with no space, about 1 in 50 long words (G-1308); a word exactly one column shorter than a row, right after a row that ends at the edge, is joined to the next word with no space, since its rows look the same as a long word cut there (G-1309).

### Story 4: A quit that asks once, where I can see it

**As a** Multi-Code user
**I want to** quit with one command, asked only when a session really works
**So that** I don't hunt for a dialog or quit twice

**Acceptance Criteria:**
- [ ] The "sessions still working" question opens as a sheet on the Multi-Code window, on whatever screen the window is; a minimized or hidden window is brought back first. With no window at all, it shows in front, as today.
- [ ] While it asks, Multi-Code stays responsive: terminals keep updating, and answering the sheet works at once.
- [ ] A session counts as working only by what it does: focus changes, mouse movement and clicks in a terminal never make it count.
- [ ] A second Cmd+Q (or Dock Quit) while it asks brings the window and its sheet to the front; it never does nothing.
- [ ] "Quit Anyway" quits at once; "Cancel" keeps everything running.
- [ ] The window's red close button closes the window only, as today; Multi-Code and its sessions keep running, and the Dock icon brings the window back.

### Story 5: Open sessions come back

**As a** Multi-Code user
**I want to** find the sessions I had open running again when I reopen Multi-Code
**So that** a restart costs me nothing

**Acceptance Criteria:**
- [ ] A session that was running when Multi-Code stopped, by Quit, a crash, a force quit or a Mac restart, starts again by itself at the next launch, in its own conversation (as Start does), Claude Code and OpenCode alike. ⚠️ Assumption: a crash and a restart count too, not only a quit (G-1303).
- [ ] A session the builder stopped (Stop), removed, or whose CLI ended by itself while Multi-Code ran (`/exit`, a crash of the CLI) does not start again.
- [ ] A session that can't start (its folder gone, the CLI missing) stays stopped with its reason, as a failed Start does today.
- [ ] Restoring sends nothing to the agent: a session cut off by Quit Anyway is reopened, not continued.
- [ ] The sidebar shows the restored sessions as running from the start; "Stopped projects" opens at launch only if nothing runs after the restore.

## Non-Functional Requirements

- **Performance:** the restore starts sessions in the stored order, without holding up the window.
- **Privacy and safety:** nothing new is sent anywhere; the copy fix reads only the selected rows; the restore marker is one more field in `contacts.json`.

## Technical Constraints

- macOS only, as the rest of Multi-Code. No new dependencies.
- The CLIs are run as they are: no setting is changed in the builder's own config (the `tui` view stays the builder's choice).

## Dependencies

- The projects epic (branch `projects`): the sidebar rows and the launch rule for "Stopped projects" (`foldAtStart`).

## Out of Scope

- The red close button quitting Multi-Code (the builder chose to keep the window-only close).
- Changing Claude Code's view for the builder; `/copy` in Claude Code already copies a reply's exact text.
- Restoring the selected session, scroll position or window layout.
- Fork into a new worktree (later, as its own epic).

## Open Questions

See `docs/specs/rough-edges/gaps.md`. None blocks the work: three assumptions are taken as
written and listed for the builder to confirm.

## Success Metrics

- A path copied out of a narrow Claude terminal pastes as one working path.
- Quitting with idle sessions takes one Cmd+Q and no dialog; with a working one, one sheet on the window.
- After a quit and relaunch, the sessions that were open are running again without a click.

## Changelog

- v1.2 (2026-12-05): QA bug 1 fixed (after a row ending at the edge the CLI's next row is one column narrower); one more known limit of the copy (G-1309).
- v1.1 (2026-12-05): A third known limit of the copy, found while building (G-1308).
- v1.0 (2026-12-05): Written from the builder's answers; approved with them.
