# Projects: find a folder by browsing and typing, group sessions by project — ideation

**Date:** 2026-11-28 to 2026-12-01
**Type:** ideation (after a competitor read-through)
**Participants:** Jasen (builder), Claude
**Source:** (verbal, builder-described, in session); clickable mocks in `.omt/probes/t3-ideas/`
(not committed); read-only look at T3 Code's public source (`pingdotgg/t3code`, MIT)
**Outcome:** new epic `docs/specs/projects/`

## How it started

The builder asked what T3 Code (an open-source app that drives coding agents through their
SDKs and draws its own chat UI) does that Multi-Code could use. Five ideas were offered with
mocks: a cache-expiry hint, a list of the dev servers each session started, a worktree choice
in Duplicate, a ⌘K search over sessions, and snooze. The builder:

- dropped snooze as of no use;
- picked something else from T3 Code: its sidebar can group threads by project. The
  builder finds their own list, every session in one column, messy;
- added a pain point of their own: starting a session on an existing project means finding
  its folder in the macOS picker, which takes long and tires the eyes. Most of the
  company's repos share one long name prefix (`<company>-<team>-admin-…`), so the builder wants to type the
  part after it and click the match.

The other three ideas wait in `.omt/probes/t3-ideas/mock.html` with no decision.

## The builder's list, measured 2026-12-01 (counts only)

- 35 sessions in 23 project folders. 15 folders have one session; 8 have two to four. 30 of
  the 35 sessions are renamed. Nearly all sit under one parent folder (`~/code/work` in these
  docs), so grouping by the parent folder would not help: the group is the session's own
  folder.
- `~/code/work` holds 80 folders, 71 of them git repos. 21 share one three-part prefix; the
  longest name is 50 characters. `~/code/study` holds 27 folders and `~/code` 11 more.

## Sidebar grouping (mock `group-by-project.html`)

Sessions sit under a header per project folder. To keep 23 projects short, three rules were
mocked, each with an off switch for comparison: a one-session project is a single row with
the project's name under the session's; a project's stopped sessions fold into "▸ N stopped";
projects with nothing running go under "Stopped projects" at the bottom. Folded headers show
the session count, the unread total and a dot while one works; "+" on a header starts a
session there. The builder chose to put grouping in the same PRD before answering the mock's
open points (row name for a session never renamed, renaming a header, a switch or the only
layout); the PRD takes the mock's answers as assumptions.

## New dialog (mocks `project-search-v1.html`, then `project-search.html`)

- **v1:** one search box over every folder one level under the places the sessions live in,
  with the shared prefix grey, the match yellow, Enter to start. The builder liked it, and
  asked to drop the git / plain-folder icons on the rows as confusing.
- Asked how many levels to search, the builder answered that it should be a file browser,
  where depth does not matter, "like a file explorer". Then, more exactly: one default folder;
  the browser goes up and down from it; with none yet, it is the user's home folder; once a
  project is picked, the next time starts under that folder. Example: in `~/code` there is
  the work folder and the study folder; after picking from the work folder, New opens there next time; one step
  back is `~/code`.
- **v2** does that: one current folder with a clickable path above the list; typing filters
  that folder; → goes in, ← in an empty box goes up; a click or Enter on a project starts it,
  on a plain folder goes in; a typed path still works; the first open is the home folder, and
  each pick sets the next starting folder. The places column of an earlier v2 draft was
  removed, since going up is enough.
- Folders from Claude Code's or OpenCode's own history: not wanted (folders only).
