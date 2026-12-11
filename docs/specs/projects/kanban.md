# Kanban: Projects

**Generated:** 2026-12-02
**PRD Version:** 1.0 (approved 2026-12-02)
**Total Tasks:** 11
**Milestones:** M1 New dialog folder browser (Part A) · M2 Sidebar by project (Part B) · M3 QA and release

Two lanes that share no files: Part A changes the New dialog and a new folder-listing module;
Part B changes the sidebar, the stored order and the settings. They can run in parallel
(for example in two worktrees) and meet at T-1411.

## Task Overview

```mermaid
graph TD
  subgraph A[M1: New dialog folder browser]
    T1401[T-1401: list a folder, remember the start folder] --> T1403[T-1403: browser UI and moving]
    T1402[T-1402: filter, rank, prefix, typed path] --> T1403
    T1403 --> T1404[T-1404: start, Go to it, Start another]
  end
  subgraph B[M2: Sidebar by project]
    T1405[T-1405: project groups and block moves] --> T1406[T-1406: fold state, project moves, new-session place]
    T1406 --> T1407[T-1407: grouped sidebar]
    T1407 --> T1408[T-1408: first message as row name]
    T1407 --> T1409[T-1409: drag, + and menus]
    T1407 --> T1410[T-1410: keys and jumps]
  end
  T1404 --> T1411[T-1411: QA in a dev build]
  T1408 --> T1411
  T1409 --> T1411
  T1410 --> T1411
```

**Critical path:** T-1405 → T-1406 → T-1407 → T-1409 → T-1411 (Part B). Part A's longest chain
(T-1401 → T-1403 → T-1404) is shorter and fits beside it.

## Milestone 1: New dialog folder browser (Part A)

After M1, New → Open folder is a folder browser: it opens where the last pick was, typing
filters the folder, a click or Enter on a project starts the session.

### T-1401: List a folder, and remember where the browser starts
- **Type:** data
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** A1, A2, A3
- **Description:** A new main-process module (e.g. `main/folder-list.ts`) and IPC for the
  New dialog's browser. `list-folder(path)` resolves `~`, and returns the folder's path,
  its parent (none at `/`), and its subfolders: name, when it last changed, whether it is a
  git repo (`.git` is a folder or a file, so worktrees count), and whether it has folders
  in it. Files, hidden folders (name starts with `.`) and `node_modules` are left out, also
  when deciding "has folders in it". A folder that can't be read returns that as a result,
  not a throw. `browse-start()` returns the remembered folder, else the home folder; a
  remembered folder that is gone gives its nearest existing ancestor. `remember-pick(path)`
  saves the folder the picked one is in, in `settings.json`, so it survives a restart;
  Browse… (`select-directory`) saves its pick the same way. Expose through `preload.ts`
  and `shared/types.ts`. Why: the builder loses time finding projects in the macOS picker.
- **Acceptance:** unit tests on temp folders (never the real HOME, see
  tech-conventions "Tests must not read the real HOME"): hidden, `node_modules` and files
  left out; a `.git` file counts as a repo; an unreadable folder gives the "can't read"
  result; the start folder survives a reload of the settings; a deleted start folder falls
  back to its nearest existing ancestor; nothing is written outside `settings.json`.
- **Blocks:** T-1403
- **Blocked by:** none
- **Parallel with:** T-1402, T-1405
- **Notes:** "Last changed": the folder's own modification time. (The newer of it and
  `.git/index` was built first; on the builder's real folders it ranked worse, 2026-12-05.)
  Check on the builder's real folders that this puts the projects in use first. Read only
  names, times and `.git`; never file contents. Target: 500 subfolders listed within
  200 ms. The 2026-11-04 `lastPickedParent` (in memory) and `clone-default-parent` should
  read the same remembered folder, so Browse and Clone into start there too.

### T-1402: Filter, rank, grey prefix and typed paths (pure logic)
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** A4, A7
- **Description:** Pure functions in the renderer (e.g. `renderer/components/folderFilter.ts`)
  with unit tests, no DOM. (1) Filter and rank a folder's entries for the typed text:
  case-insensitive; space-separated words must all appear; rank 0 when the part after the
  grey prefix starts with the text, 1 for a match at a word start (after `-`, `_`, `.`, or
  the name's start), 2 anywhere; ties by most recent change; with nothing typed, most
  recent change first. Only when there is no plain match: names holding a single word's
  letters in order ("Letters in this order"), tightest first. (2) The grey prefix of each
  name: the longest prefix ending in `-` that 5 or more entries of the folder share and that
  is shorter than the name. (3) The highlight ranges for each row. (4) The age text:
  "today", "N d", "N w", "N mo". (5) Read the box as a path or a filter: text starting with
  `~` or `/`, or holding a `/`, is a path; return the folder before the last `/`
  (relative paths read from the current folder) and the filter after it.
- **Acceptance:** tests cover the mock's cases: `rep` puts `<prefix>reports` before
  `cost-reports`; `api pay` needs both words; `admntf` finds `…-admin-notifications` only
  when nothing matches plainly; a shared prefix needs 5 entries and never covers the whole
  name; `~/code/study/rust` → folder `~/code/study`, filter `rust`; `packages/w` from
  `~/x/repo` → `~/x/repo/packages`, `w`.
- **Blocks:** T-1403
- **Blocked by:** none
- **Parallel with:** T-1401, T-1405
- **Notes:** Mock: `.omt/probes/t3-ideas/project-search.html` (`filterKids`, `prefixesIn`,
  `view`). Keep each key under one frame for 500 entries.

### T-1403: The browser in Open folder mode, and moving through folders
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** A1, A3, A4, A7
- **Description:** In `NewInstanceDialog.tsx`, Open folder mode replaces the Project
  Directory field with the browser: the Project box (focused on open, placeholder "Filter
  this folder, e.g. port"), Browse… beside it, a path line (each part clickable), and the
  list. Rows: name with grey prefix and yellow match, age, `›` when it has folders, the
  Multi-Code tag ("● running" for a running session of the chosen backend in that folder,
  else "N in Multi-Code"; hover names them), no icons. First row "Use this folder: <name>"
  when nothing is typed. Heading with the count. Keys in the box: ↑/↓ move the highlight
  and keep it in sight; → (cursor at the end), Tab, or a click on `›` go in (box empties;
  with a typed path, → completes it with the folder and `/`); ← or Backspace in an empty
  box go up to the parent, highlighting the folder you came from, stopping at `/`. A
  typed path lists that folder; a missing one shows "No folder <path>". A folder that
  can't be read shows "Can't read this folder". The dialog opens at `browse-start()`.
  Browse… opens the system picker at the browser's current folder. Clone from Git, Backend
  and Alias stay as they are.
- **Acceptance:** in a dev build (isolated `--user-data-dir`, tech-conventions "Verifying
  UI changes without a human"): every A1, A3, A4, A7 criterion, driven over CDP on a temp
  folder tree; 500 subfolders list within 200 ms; light, dark and sepia themes.
- **Blocks:** T-1404
- **Blocked by:** T-1401, T-1402
- **Parallel with:** Part B tasks
- **Notes:** The dialog grows to about 640 px wide and the list to about 360 px high, as in
  the mock. Styles in `global.css`, with the three themes. The existing "This folder does
  not exist" message and the IME rules of the dialog stay.

### T-1404: Start, Go to it, Start another
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** A2, A5, A6
- **Description:** In the browser: a click or Enter on a project (a git repo, or a folder
  with no folders in it) starts the session there with the chosen Backend and Alias (empty
  Alias: the folder's name), as Create does today, and the dialog closes; on any other
  folder they go in. The highlighted project row shows a Start button. "Use this folder"
  starts in the current folder. Create starts on the highlighted row, project or not.
  Picking a folder where a session with the chosen backend runs shows under its row
  "A <backend> session is already running here: <name>" with Go to it and Start another,
  and starts nothing yet. Enter or Create then mean Go to it: close the dialog and switch to
  that session. Start another keeps today's rule (`hasRunningInstanceAt`): with Alias empty,
  show today's warning and put the cursor in Alias. Every start and Go to it calls
  `remember-pick`.
- **Acceptance:** dev build over CDP: each A5 and A6 criterion; after a pick, the next New
  opens in the picked folder's parent, also after restarting the app; a plain folder opens
  instead of starting; two Enters on a running project never start a second session.
- **Blocks:** T-1411
- **Blocked by:** T-1403
- **Parallel with:** Part B tasks
- **Notes:** The session start itself is unchanged (`createInstance`).

## Milestone 2: Sidebar by project (Part B)

After M2, the sidebar groups sessions under their project folders, with folding, drag,
a `+` per project, and the keys working across projects.

### T-1405: Project groups and block moves (pure logic)
- **Type:** data
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B1, B3, B4, B6
- **Description:** Pure functions in `shared/` (beside `shared/reorder.ts`) with unit
  tests. (1) `projectGroups(instances, fold, selectedId)`: from the contacts in stored
  order, group by `cwd` (exact path); a project's place is its first contact's place.
  Return two sections, projects with a running session then "Stopped projects", each in
  stored order; inside a project, running sessions then stopped, each in stored order.
  Mark what is shown: a one-session project has no header; folded projects hide their
  rows; a project with a running session hides its stopped rows unless shown ("▸ N
  stopped"); Stopped projects is folded by default; the selected session is never hidden
  (its project, its stopped rows and the section open). Give per project: name (the
  folder's last part), session count, unread total, any working. (2) The visible session
  rows top to bottom (for Cmd+1…9) and all sessions in list order (for Option+Shift+↓/↑
  and the notes jump). (3) `moveProjectInOrder(ids, contacts, dragCwd, targetCwd, before)`:
  move all of a project's contacts as one block next to the target project's block, the
  block keeping its inner order. (4) Where a new contact goes: before the first contact
  with its `cwd`, else at the top.
- **Acceptance:** tests: the builder's shape (35 sessions, 23 folders, 15 with one
  session) groups as the mock does; a project whose last session stops moves to Stopped
  projects and goes back to its place when one starts, without the stored order changing;
  the selected stopped session stays shown; block moves keep inner order and are no-ops
  when dropped in place, as `moveInOrder` is.
- **Blocks:** T-1406
- **Blocked by:** none
- **Parallel with:** T-1401, T-1402
- **Notes:** No new stored order: `contacts.json` keeps one list, so nothing migrates and
  the phone's list (`remote-host.ts`, `aliveFirst`) keeps working. Mock:
  `.omt/probes/t3-ideas/group-by-project.html` (`groups`, `groupHtml`).

### T-1406: Fold state, project moves, and where a new session goes
- **Type:** data
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B1, B3, B4
- **Description:** Main process. Keep the fold state in `settings.json` across restarts:
  folded projects (by `cwd`), projects whose stopped sessions are shown, and whether Stopped
  projects is open; read and set it over IPC (`preload.ts`, `shared/types.ts`). Add
  `move-project(dragCwd, targetCwd, before)`, applied with T-1405's block move against the
  stored order, as `moveInstance` is (the renderer sends the move, not the order). A new,
  duplicated or forked contact goes to the top of its project (T-1405 rule) instead of the
  top of the list. Update CLAUDE.md "Data Storage" (`settings.json` holds the sidebar's
  fold state and the browser's start folder).
- **Acceptance:** unit tests with a temp userData: fold state survives a reload; a project
  move keeps inner order and is refused for an unknown `cwd`; Duplicate and Fork land at
  the top of their project; a contact in a new folder lands at the top of the list.
- **Blocks:** T-1407
- **Blocked by:** T-1405
- **Parallel with:** T-1401 to T-1404
- **Notes:** `process-manager.ts` (`createInstance`, `duplicateInstance`, `forkInstance`,
  `moveInstance`), `settings-store.ts`, `ipc-handlers.ts`.

### T-1407: The grouped sidebar
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B1, B2, B3
- **Description:** `ContactList.tsx` draws T-1405's groups instead of `aliveFirst`'s single
  list. Project header: chevron, the folder's name; a click folds or unfolds; folded, it
  shows the session count, the red unread total and a blue working dot. One-session
  project: one row with the session's name and, when it differs, the project's name in
  small text under it. Rows under a header are indented and slightly shorter; they keep
  avatar, context figure, note mark, unread badge and Start. "▸ N stopped" and "▾ hide
  stopped" lines; the "Stopped projects (N)" section at the bottom. Fold actions go to
  T-1406's IPC. A row named after its folder shows "New session" in grey italics until
  T-1408 gives its first message. No alert unfolds anything.
- **Acceptance:** dev build with fake contacts (never the real `contacts.json`): every B1,
  B2 (except the first message), B3 criterion; with the builder's shape, the running
  sessions fit on one screen; the folded state is back after a restart; light, dark,
  sepia; the folded sidebar strip still shows its unread dot.
- **Blocks:** T-1408, T-1409, T-1410
- **Blocked by:** T-1406
- **Parallel with:** T-1403, T-1404
- **Notes:** Name tips, drag lines and the selected-row style carry over. Styles in
  `global.css`; the sidebar keeps its blue in every theme.

### T-1408: A never-renamed session shows its first message
- **Type:** data
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B2
- **Description:** For a contact whose name is still its folder's name, main reads the
  first message the builder typed in its current session (Claude: the transcript's first
  typed user text, as `claudeTranscript.ts` reads typed text; OpenCode: the first user
  message in its database, as `opencodeDb.ts` reads turns; read-only) and sends it with
  the contact. It is read again when the contact moves to another session (`/clear`,
  `/new`). The sidebar row shows it in grey italics, cut to one line; with no message
  yet, "New session".
- **Acceptance:** unit tests on fixture transcripts and a fixture database; dev build: a
  new session shows "New session", then its first message after the first prompt, and
  again after `/clear`.
- **Blocks:** T-1411
- **Blocked by:** T-1407
- **Parallel with:** T-1409, T-1410
- **Notes:** Never parse terminal output for it (tech-conventions "Agent state comes from
  the agent"). Keep it off the phone protocol.

### T-1409: Drag, the `+` button, and the menus
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B4, B5
- **Description:** In `ContactList.tsx`: drag a header, or a one-session row, to move the
  project among the projects of its section (`move-project`); drag a session to move it
  inside its own project only (`moveInstance`); show the insertion line as today. Hovering
  a header shows `+`, which opens "New Claude Code session" and "New OpenCode session";
  either starts a session in that folder at once, without the dialog and without asking
  for an alias, as Duplicate → New session does. Right-click a header: the same two, then
  "Fold all other projects", "Unfold all", "Open in VS Code". Right-click a one-session
  row: today's menu plus "New Claude Code session in <project>" and "New OpenCode session
  in <project>". A backend that isn't installed shows its item disabled with the reason,
  as Duplicate does.
- **Acceptance:** dev build over CDP: every B4 and B5 criterion; the order is back after a
  restart; a session can't be dropped into another project.
- **Blocks:** T-1411
- **Blocked by:** T-1407
- **Parallel with:** T-1408, T-1410
- **Notes:** Reuse the backend availability check of `DuplicateDialog.tsx`.

### T-1410: The keys and jumps across projects
- **Type:** feature
- **Status:** done (2026-12-02, merged into `projects`)
- **Story:** B6
- **Description:** `Cmd+1`…`Cmd+9` and the digits shown while Cmd is held follow the
  visible session rows of T-1405, top to bottom. `Option+Shift+↓/↑` and the "N notes"
  jump walk all sessions in list order and open whatever folds the target away. The
  startup notes bar (`App.tsx`, now `aliveFirst`) lists sessions in the grouped order.
- **Acceptance:** unit tests for the orders (`contactHotkeys.ts`, `sessionNotes.ts`); dev
  build: each B6 criterion, including a target inside a folded project, in "N stopped" and
  in Stopped projects.
- **Blocks:** T-1411
- **Blocked by:** T-1407
- **Parallel with:** T-1408, T-1409

## Milestone 3: QA and release

### T-1411: QA in a dev build
- **Type:** qa
- **Status:** done
- **Story:** all
- **Description:** In an isolated dev instance (`--user-data-dir=/tmp/...`, fake contacts
  in the builder's shape, a temp folder tree with a shared-prefix folder of 80 and one of
  500), driven over CDP: every acceptance criterion of Parts A and B, light, dark and
  sepia, screenshots; the performance targets; the phone list still in order. Then the
  installed-app check is the builder's, on the release build.
- **Acceptance:** a QA report in `docs/specs/projects/` with each criterion passed or the
  bug it raised.
- **Blocks:** release
- **Blocked by:** T-1404, T-1408, T-1409, T-1410

### T-1412: one avatar size
- **Type:** feature
- **Status:** done
- **Story:** B2 (v1.3)
- **Description:** A one-session row uses the small avatar, as rows under a header do.
- **Acceptance:** all avatars one size; a one-session row stays at most 44 px.
- **Blocked by:** none

### T-1413: worktree sessions under their main project
- **Type:** feature
- **Status:** done
- **Story:** B1 (v1.3)
- **Description:** Main reads a session folder's `.git` file to find the main working
  tree (gitdir, then commondir); `Instance.projectCwd` carries it, derived and never
  saved. Grouping, order, folds, jumps, `+` and the header menus use the project
  (`projectCwd ?? cwd`). A row in a worktree shows `⑂ <worktree folder>` in small grey.
- **Acceptance:** a session in `<repo>/.claude/worktrees/x` or `../repo-x` sits under
  `repo`'s header; bare repos, submodules and gone main folders stay apart; nothing is
  read inside a folder macOS asks permission for.
- **Blocked by:** none

### T-1414: a header for every project
- **Type:** feature
- **Status:** done
- **Story:** B1, B4, B5 (v1.7)
- **Description:** A one-session project gets a header like any other project, in both
  sections: it folds, shows `+` and has the header's menu. The one-session row and its
  special cases go (`hasHeader`, `soloProjectLine`, the row's project line and its
  "New … session in <project>" items).
- **Acceptance:** no project is drawn without a header; folding, revealing and "Fold all
  other projects" treat a one-session project as any other.
- **Blocked by:** none

### T-1415: a drag shows its gap
- **Type:** feature
- **Status:** done
- **Story:** B4 (v1.7)
- **Description:** The dragged row or project turns into a dashed gap in its place; the
  gap follows the pointer among its scope (the project's rows in its state, or its
  section's projects), crossing a neighbour's middle to swap, and the rest slide (FLIP,
  140 ms). Letting go over the list sends one intent; Esc or a release outside puts the
  order back. The drag carries its own data type, so a text field takes nothing.
- **Acceptance:** 3 dragged between 1 and 2 gives 1 3 2 4, and a pointer wiggling on the
  boundary leaves the gap still; Esc after the gap moved restores the order and saves
  nothing.
- **Blocked by:** T-1414

### T-1416: the stopped line stays in its place
- **Type:** feature
- **Status:** done
- **Story:** B3 (v1.8)
- **Description:** A project's body draws its running rows, then the "N stopped" line,
  then the stopped rows it shows (`projectBody`), so the line no longer moves below the
  stopped rows when opened. Open or shut it reads "N stopped"; only the arrow turns.
- **Acceptance:** the line's place is the same shut, open and shut again; a selected
  stopped session shows under the shut line.
- **Blocked by:** none

## Legend

- **Blocks:** This task must complete before the listed tasks can start
- **Blocked by:** This task cannot start until the listed tasks complete
- **Parallel with:** These tasks have no dependency and can be worked simultaneously

## Changelog

- 2026-12-02: Generated from PRD v1.0.
- 2026-12-02: T-1401, T-1402, T-1405 started in parallel (supervisor mode).
- 2026-12-02: T-1405 done (58 tests; GPT review: no findings). Builder's folds win over the
  selected session; jumps call `revealSession` (decisions file). T-1406 started.
- 2026-12-02: T-1402 done (32 tests; GPT review: per-letter case folding, no `~name`).
- 2026-12-02: T-1401 done (28 tests; GPT review + supervisor: no reads inside macOS-protected
  folders, `~/Library` hidden at home, no trimming in main). The order check on the builder's
  real folders is left to the builder (the permission check refused it). T-1403 started.
- 2026-12-02: T-1406 done (GPT review: save before using a new order, atomic settings.json).
  Merged with T-1401 by hand (both settings fields kept). `Instance.firstMessage` added on
  `projects` as the contract between T-1407 and T-1408. T-1407 (then T-1409, T-1410, same
  agent: they share ContactList.tsx) and T-1408 (main part) started.
- 2026-12-02: T-1408 done (GPT review: no read loop on a shrinking transcript, "none yet"
  re-read by a listing; the renderer merges `firstMessage`).
- 2026-12-02: T-1407 done (compact rows: the 12 running sessions take 598 px, today's list
  684 px; a drag inside a project keeps the project's place). T-1403 and T-1404 done (stand-in
  CLI for the start checks); a late GPT review of T-1404 found six real issues, fixes in
  progress. T-1409 and T-1410 started.
- 2026-12-02: T-1404 review fixes merged (held Enter never reaches the CLI; Start another by
  keyboard; start checks keyed by folder and backend, normalised, tokened).
- 2026-12-02: T-1409 and T-1410 done (GPT review: a late jump yields to a newer selection;
  menus stay inside the window). All of M1 and M2 is merged into `projects`. Stopped for the
  day at the builder's request. Next: T-1411 (QA in a dev build), then a review-loop over the
  whole epic, then the builder's check and the release.
- 2026-12-05: Audit: a folder is dated by its own time (checked on the builder's real folders);
  PRD v1.1. Review loop over the whole epic (GPT, four areas, six rounds, about 42 fixes; the
  rest is in `.omt/projects-decisions.md`). T-1411 QA running.
- 2026-12-05: T-1411 done: `qa-report.md`, 67 of 68 criteria pass, none fail (Browse… not
  testable). Bugs 1 to 3 fixed: a project name's shared start gives way first in the
  sidebar; a late terminal focus gives way to what took the focus since; Enter in Alias
  means Create. Bug 4 (the sidebar is one line after a restart) goes to the builder; bug 5
  (`cloneRepo` tests) predates the epic. Next: the builder's check, then the release.
- 2026-12-05: The builder chose to open "Stopped projects" when the sidebar starts with no
  session running (QA bug 4; PRD v1.2). GPT review of the QA fixes: a late focus also gives
  way to a dialog opened since; `_` in names and two names ending alike left as they are.

- 2026-12-05: PRD v1.3, the builder's calls: worktree sessions under their main project
  (T-1413), one avatar size (T-1412).
- 2026-12-05: T-1412 done (all avatars small; a one-session row is 41 px). T-1413 done:
  `git-worktree.ts` finds a worktree's main folder from its `.git` and `commondir`, never
  inside a folder macOS asks about; a main folder git names by its real path takes the
  contact's spelling (`/tmp` and `/private/tmp`); the tag sits at the end of the name's
  line, so the ellipsis cuts it before the name. Checked live with real worktrees.
- 2026-12-05: GPT review of T-1412/T-1413, 3 rounds: no lookup through a link into a
  protected folder, the protected check ignores case, projectCwd refreshed, "⑂" alone for a
  row named after its worktree, tests isolated from the developer's git settings.
- 2026-12-06: Released as 0.12.0 together with the rough-edges epic (GitHub Release v0.12.0, master 51825d2).
- 2026-12-11: PRD v1.7. T-1414 done: every project has a header (measured cost: 20 px per
  one-session project; on the builder's shape 819 to 879 px with Stopped projects shut).
- 2026-12-11: T-1415 done: the drag's gap (option B of the drag mock). Checked in a dev build
  through Chromium's own drag events (rows and projects, drop saved) and page events (Esc
  after the gap moved, release outside); the feel by hand is the builder's.
- 2026-12-11: PRD v1.8. T-1416 done: the stopped line stays right under the running rows,
  open or shut (measured in a dev build: the same place all three times).
