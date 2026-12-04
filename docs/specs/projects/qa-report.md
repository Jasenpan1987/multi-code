# QA Report: Projects (T-1411)

**Date:** 2026-12-05
**Scope:** epic `projects`, PRD v1.1: Parts A (A1 to A7) and B (B1 to B6), the
non-functional requirements, themes, the phone's list, and a regression smoke of what the
epic touched.
**Build:** branch `vs/qa-projects` at the epic's head (`5e8b931`), `pnpm build`.

## Summary

- **Criteria:** 68 checked (the PRD's criteria and its non-functional requirements): 67
  pass, 0 fail, 1 not testable here (Browse… opens the macOS picker). Six passes have a
  part only the builder can check; they are listed under "Needs a human".
- **Bugs:** 4 (1 medium, 3 low), plus 1 low one that predates the epic. None breaks a
  criterion as written. The medium one: project headers whose folders share a long
  prefix all read the same (`acme-corp-...`) once the "N stopped" pill is in the header.
- **Automated:** `pnpm type` and `pnpm lint` clean. `pnpm test`: 118 files and 2284 tests
  pass, 28 skipped (the two `*.live.test.ts` files and one OpenCode database test, as
  before). The 5 `cloneRepo` tests in `src/main/new-project.test.ts` passed in the full
  run, and failed every time the file ran alone (3 runs, same 5). See Bug 5.
- **Measured:** 500 folders list in 29 to 50 ms when New opens on them, and in 69 to 90 ms
  when moving in. Each key filters 500 folders in 2 to 28 ms. 12 running sessions take
  578 px of the 603 px list in the 1200×800 window, with the startup notes bar open.
  Master's flat list is 684 px for the same 12.
- **The unexplained selection change:** not reproduced in 19 minutes of watching. The
  test window did receive input from someone at the desk, and the code has no path that
  selects a session by itself. Details below.

## How it was tested

An isolated dev instance: `--user-data-dir` and `HOME` both in temp folders, a `PATH`
without the real install folders, the phone server on a private loopback port, and the
Tailscale checks read from a file (`MULTICODE_DEV_REMOTE_PORT`,
`MULTICODE_DEV_REMOTE_CHECKS`), so no `tailscale` command ran. It was driven over CDP:
every `Runtime.evaluate` was checked for `exceptionDetails`, keys went through
`Input.dispatchKeyEvent` (held keys with `autoRepeat`), and screenshots through
`Page.captureScreenshot`.

- **No real CLI ran.** `claude` was a stand-in script in the fake home. It logs its start
  (folder, arguments, Multi-Code's instance and spawn ids) and every line its terminal
  sends it, then waits. OpenCode is not installed in the fake home, so every OpenCode item
  shows disabled with its reason.
- **Real alerts without a real CLI.** Unread alerts were not set in the renderer. The test
  posted hook deliveries (`Stop`, `PermissionRequest`, `UserPromptSubmit`) to the dev
  instance's own `/alert` endpoint, as the CLI's hook would, using the curl config the
  instance wrote and the ids the stand-in logged. To make a session "working", the test
  wrote `busy` into the fake home's session registry for the stand-in's pid. A first
  message came from a transcript written in the CLI's own row layout.
- **Test data.** `~/code/work` holds 85 folders: 21 `acme-corp-admin-*`, 6
  `acme-corp-api-*`, 3 `acme-corp-portal-*` and 55 others. Most have a `.git` folder,
  and four are real git repos. It also has one `.git` file (a worktree), a
  `node_modules`, a hidden folder, two files, `archive/` with repos inside,
  `monorepo/packages/{web,api,worker}`, a chmod-000 folder and a name ending in a space.
  Folder times were set so the order and the age texts are known. `~/code/big` holds 500
  folders and `~/code/study` 27. The home also has `Desktop` (with a `.git` inside, to show
  it is not read), an empty `Documents`, `Downloads` and `Library`.
- **Contacts.** `contacts.json` has 35 contacts in 23 folders: 15 folders with one contact
  and 8 with 2 to 4. Aliases are mostly set, four unset, three equal to the folder's name.
  Three are OpenCode, three have notes, none has a session id.
- **Someone at the desk used the test window.** The dev window opens in front of the
  builder's own apps. A logger in the page recorded every trusted input. Some of it did
  not come from the test: the window gaining focus and real mouse moves at 00:30, a Cmd
  key at 00:30:45, and a click on the notifications header's "3 stopped" pill at
  00:32:21 (local times). "Stopped projects" also opened at about 00:28 before the logger
  was on, almost certainly the same way. Every check this touched was redone.

Screenshots are in the QA run's screenshot folder (not committed). Their names are given
below.

## Results

### Part A: the New dialog's folder browser

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| A1.1 | Project box, path line above the list, the folder's list; Browse… beside the box | Pass | Label, box, `Browse…`, path line, list present; dialog 640 px, list 332 px. `10-new-dialog-home-light` |
| A1.1b | Browse… opens today's macOS picker | Not testable | A native picker can't be driven over CDP. Needs a human |
| A1.2 | Cursor in the Project box on open | Pass | `document.activeElement` is `#fx-box` on every opening |
| A1.3 | Path line from home (`~ / code / work`); a click on a part goes there | Pass | `~ / code / work`; from a typed `~/code/work/monorepo/packages/` a click on `code` went to `~/code`, on `~` to home |
| A1.4 | Folders only: no files, hidden folders or `node_modules` | Pass | `~/code/work`: 85 rows = 85 folders on disk; `README.md`, `todo.txt`, `.cache`, `node_modules` absent. Home: `notes.txt`, `.local`, `.claude` absent |
| A1.5 | Name, age ("today", "3 d", "2 w", "4 mo"), `›` when it has folders; no icons | Pass | The four folders set to those ages show exactly those texts. `›` on `archive`, `monorepo`, `multi-tool`; none on `scratch` (only a hidden folder inside) or `sandbox` (only `node_modules`). `11-work-listing-light` |
| A1.6 | "● running" for a session of the chosen backend, else "N in Multi-Code"; hover names them | Pass | "● running" on each folder with a running Claude session, "1 in Multi-Code" / "2 in Multi-Code" on the others. The hover reads e.g. `payments: Claude Code, running` / `refunds: …` / `acme-corp-api-payments: Claude Code, stopped`. With OpenCode chosen, every tag reads "N in Multi-Code". First live check of this tag |
| A1.7 | Nothing typed: "Use this folder: <name>" first, then most recently changed first | Pass | "Use this folder: work" (home: "Use this folder: Home"), then all 85 in the disk's mtime order, 0 mismatches |
| A1.8 | "Can't read this folder", and going up still works | Pass | chmod-000 `locked`: the message with "Go up with ←, or use Browse…"; ← came back with `locked` highlighted. `16-cant-read-light` |
| A1.9 | Never reads inside macOS-protected folders: `›`, its own time, not a project; going in asks macOS | Pass | Fake-home `Desktop` (holds a `.git`) and `Documents` (empty) show `›`, their own time and no Start. A click on `Desktop` goes in. The macOS prompt itself: needs a human |
| A1.10 | Home leaves out `Library` | Pass | Home lists `standin` (the test's own folder), `Desktop`, `Documents`, `Downloads`, `code` |
| A1.11 | "Changed" is the folder's own modification time | Pass | Order equals `stat` mtime order for all 85 |
| A1.12 | Esc closes the dialog | Pass | Esc in the box closed it |
| A2.1 | Before the first pick, opens in home | Pass | `lastPickedParent` null, path line `~`, on two openings |
| A2.2 | After a pick (start, Go to it, Browse…) the next New opens in the picked folder's parent | Pass | A start in `scratch` → `~/code/work`. Go to it on `~/code/study/rust-book` → `~/code/study`. Browse…: needs a human |
| A2.3 | Kept across restarts | Pass | After quitting and relaunching, New opened in `~/code/work` |
| A2.4 | A start folder that is gone: the nearest existing folder above | Pass | Picked `…/work/gone-parent/proj`, removed `gone-parent`: New opened in `~/code/work`; the saved value stays for when it comes back |
| A3.1 | → (caret at the end), Tab, or a click on `›` goes in; the box empties | Pass | → into `code`, Tab into `work`, a click on `monorepo`'s `›`; box `""` each time |
| A3.2 | ← or Backspace in an empty box goes up, the folder left highlighted | Pass | `work` → `code` (highlight `work`) → `~` (highlight `code`) → `/tmp` (highlight the home folder). ← with text in the box moves the caret only |
| A3.3 | ↑ ↓ move the highlight; the list keeps it in sight | Pass | 30 × ↓: highlighted row inside the list's box (scrollTop 743); 5 × ↑: still inside |
| A3.4 | Going up stops at `/` | Pass | ← at `/` stays at `/`; the "← in an empty box: up" hint goes |
| A4.1 | Filters with each key; ignores case; space-separated words in any order | Pass | `api pay`, `API PAY`, `pay api`: 1 match, `acme-corp-api-payments` |
| A4.2 | Matched letters yellow | Pass | `mark` background rgb(255, 226, 122). `12-filter-rep-light` |
| A4.3 | Grey prefix: shared by 5 or more, longest ending in `-`, shorter than the name | Pass | `acme-corp-admin-` (21 share it), `acme-corp-api-` (6), and only `acme-corp-` on the portal rows (3 share `acme-corp-portal-`) |
| A4.4 | Order: after the prefix, then a word start, then anywhere; ties most recent first | Pass | `rep`: `acme-corp-admin-reports`, `reporting-ui`, `cost-reports`, `monorepo`, `interview-prep` |
| A4.5 | "Letters in this order" only when nothing matches plainly | Pass | `admntf` → `acme-corp-admin-notifications` under that heading, marks `adm`,`n`,`t`,`f`; `notif` shows a plain "1 match" |
| A4.6 | Heading gives the count; no match says so and points to ←, a path, Browse… | Pass | "85 folders · most recently changed first", "5 matches", "1 match". `zzzz`: "Nothing in ~/code/work has “zzzz”. Go up with ←, type a path, or use Browse…" |
| A5.1 | Click or Enter on a project starts there with the Backend and Alias; dialog closes | Pass | Enter on `scratch` with Alias `qa scratch`: one stand-in start in `scratch`, row "qa scratch". An empty Alias gives the folder's name (`notes-plain`, `archive`) |
| A5.2 | A project is a git repo or a folder with no folders; any other folder goes in | Pass | `archive` and `notes-plain` go in. `feature-wt` (`.git` file) and `sandbox` (only `node_modules`) are projects |
| A5.3 | Highlighted project row has Start; "Use this folder" starts in the current folder | Pass | Start shown on the highlighted row. "Use this folder: archive" → Start started a session in `archive` |
| A5.4 | Create starts on the highlighted row, project or not | Pass | `notes-plain` highlighted, Create → session in `notes-plain` |
| A6.1 | A folder with a running session of the backend: the question, Go to it, Start another; nothing starts | Pass | "A Claude Code session is already running here: admin users"; 0 starts. `14-already-running-question-light`, `32-dialog-question-*` |
| A6.2 | Enter or Create means Go to it: dialog closes, sidebar switches to it | Pass | Both ways: dialog closed, the running session selected |
| A6.3 | A held Enter only raises the question; Go to it takes a fresh Enter; held keys never reach the terminal | Pass | Enter + 6 repeats: question only. Fresh Enter + 12 repeats, with the terminal focused as its deferred focus would: 0 lines reached the session. A control fresh Enter afterwards: 1 line. Never checked live before |
| A6.4 | Start another needs an Alias; empty: today's warning, cursor in Alias | Pass | Warning "An instance with this backend is already running…", "Alias (required)", focus in Alias, 0 starts. With an alias, Create started the second session at the top of its project. `15-start-another-warning-light`. See Bug 3 |
| A7.1 | `~` or `/` start, or a `/` inside: lists the folder before the last `/`, filtered by the rest | Pass | `~/code/study/rust` → `~/code/study`, 4 matches. An absolute path under the fake home works the same. `monorepo/packages/w` from `~/code/work` → `…/packages`, `web`, `worker` |
| A7.2 | With a typed path, → completes it with the folder and a `/` | Pass | `~/code/stu` + → → `~/code/study/` |
| A7.3 | A missing folder: "No folder <path>", nothing starts | Pass | `~/code/nope/x` and `/nonexistent-folder/abc`: "No folder ~/code/nope." Enter and Create give "This folder does not exist: …" and start nothing. A missing last part (`~/code/work/nope-project`) reads as a filter ("Nothing in ~/code/work has …"), and Enter and Create refuse it the same way |

### Part B: the sidebar by project

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| B1.1 | One header per folder, with the folder's name | Pass | 8 headers for the 8 folders with 2 to 4 contacts. See Bug 1: two of them read the same |
| B1.2 | A click folds or unfolds; folded: count, red unread total, blue dot while one works | Pass | `acme-corp-admin-notifications` folded: 4 and a red 1 (a stopped session's alert). `multi-tool`: 3 and red 1, then 2. `acme-corp-api-payments`: 3 and the working dot. `03-folded-headers-light` |
| B1.3 | One session: no header; its name, and the project's name under it when they differ | Pass | 15 one-session rows. `admin users` / `acme-corp-admin-users`; `docs-site` and `acme-corp-admin-billing` have no second line |
| B1.4 | Folding kept across restarts | Pass | The fold state saved before quitting came back exactly |
| B1.5 | An alert never unfolds a project | Pass | `Stop` and `PermissionRequest` posted into the folded `multi-tool` and `acme-corp-api-payments`: both stayed folded, counts went up |
| B1.6 | The grouped list replaces the single list; no switch | Pass | No switch anywhere in the UI |
| B2.1 | A row under a header shows the session's name | Pass | e.g. `notif-api`, `notif-ui`, `notif-tests` |
| B2.2 | Named after its folder: its first message in grey italics, else "New session" | Pass | Fixture transcripts: "Fix the unread count on the bell icon", and an alias equal to the folder name: "Add the refund webhook retry with backoff". New sessions read "New session" (italic, rgb(85, 85, 85)). A fresh `+` session stayed "New session" after a lone `/model` in the CLI's row layout, and showed its first prompt once a turn started, cut to one line. The re-read after `/clear` needs a real CLI. `28-first-message-row-light` |
| B2.3 | Avatar, context figure, note mark, unread badge, Start as today | Pass | Avatar (smaller under a header), ✎, red badge, ▶. The context figure is not testable here: the stand-in writes no usage |
| B3.1 | Inside a project: running first, then stopped, each in the builder's order | Pass | e.g. `c01` running, then `c06`, `c16`, `c35` |
| B3.2 | "N stopped" button in the header with its unread total; a click shows them, "hide stopped" folds them | Pass | "3 stopped" with a red 1 for the stopped `notif-ui`'s alert; titles "Show the 3 stopped sessions"; "hide stopped" folds again |
| B3.3 | Projects with a running session first, in the builder's order; others under "Stopped projects (N)", folded by default | Pass | First launch: one line "▶ STOPPED PROJECTS (23)". `00-first-launch` |
| B3.4 | The last running session stops: to Stopped projects; one starts: back to its place | Pass | `customer-portal` went to its stored place among the stopped projects and back; `contacts.json` unchanged |
| B3.5 | The builder's fold wins (a mark); a selected stopped session stays drawn; every way but a row click opens what folds it away | Pass | Folding the selected session's header kept it folded, with the left mark and the tooltip "The session shown is in here". A selected stopped `tf apply` drawn under `tf plan`, and the pill leaves it out of N. Openers: Option+Shift+↓/↑ (folded header plus stopped rows), the notes jump (folded header, shut Stopped projects), the startup notes bar (Stopped projects, then two folded headers), New → Go to it (a folded header), a new session from `+` on a folded header. Each unfolded what hid it |
| B4.1 | A header or a one-session row moves the project in its section; a session moves inside its project only | Pass | A header moved above another project and a one-session row above `multi-tool`; a stopped one-session row moved among the stopped projects. A session drag reordered `multi-tool`. A session dropped on another project's row and a running project dropped on a stopped one showed no line and changed nothing. `20-after-drags-light` |
| B4.2 | Order kept across restarts | Pass | `contacts.json` order identical before and after quitting; the sidebar drew it the same after relaunch |
| B4.3 | A new or duplicated session at the top of its project; a new folder makes a project at the top | Pass | `scratch`, `notes-plain`, `archive` at the very top. "admin users 2" (Start another), "tokens 2" (Duplicate → New session) and the `+` sessions above their project's others |
| B5.1 | Hovering a header shows `+`; its two items start a session there at once, no dialog | Pass | `+` hidden (`display: none`) until hovered. "New Claude Code session" started at once, selected at the top of the project. "New OpenCode session" is disabled: "OpenCode isn't installed." `21-…`, `22-plus-menu-light` |
| B5.2 | Header right-click: the two, "Fold all other projects", "Unfold all", "Open in VS Code" | Pass | The items in that order. Fold all others folded the other 8 headers. Unfold all cleared every fold and opened Stopped projects. Open in VS Code: needs a human. `23-header-menu-light` |
| B5.3 | One-session row right-click: today's menu plus "New … session in <project>" | Pass | Rename…, Leave a note…, Duplicate…, then "New Claude Code session in design-system", "New OpenCode session in design-system" (disabled), Restart, Remove…. Rows under a header get today's menu only. `24-solo-menu-light` |
| B6.1 | Cmd+1…9: the first nine rows in sight, folded ones skipped | Pass | Hints while Cmd is held: 1 to 9 on the visible rows, the folded project skipped. Cmd+3, Cmd+9 and Cmd+1 went to the 3rd, 9th and 1st of them. `05-cmd-held-digits` |
| B6.2 | Option+Shift+↓/↑: next or previous unread in list order, opening what hides it | Pass | ↓ to a visible session, then one stopped inside a folded header (unfolded), then one inside another folded header (unfolded); ↑ back |
| B6.3 | The "N notes" jump opens what folds a noted session away | Pass | Four jumps: a folded header (unfolded), a stopped noted row, a noted session in the shut Stopped projects (opened), then back round |

### Non-functional requirements and constraints

| # | Requirement | Result | Evidence |
|---|-------------|--------|----------|
| N1 | 500 folders listed within 200 ms of opening, or of moving in | Pass | `listFolder` of 500: 6 to 11 ms. New opening straight on them (to 501 rows in the DOM): 29, 50, 42 ms. Tab into them: 85, 69, 90 ms |
| N2 | Filtering keeps up with typing in 500 folders | Pass | From each `input` to the list's update: 7 to 17 ms (`big-04`), 2 to 28 ms by letters in order (`bg47`). A burst of 8 keys had settled when the last key landed |
| N3 | Reads only names, times and `.git`; writes nothing but Multi-Code's own state | Pass | `folder-list.ts` uses only `readdir`, `stat`, `lstat`. After the whole run nothing under the test tree had changed except `.git/index` in the four real repos, which the Git section's `git status` refreshes. The browser's only write is `lastPickedParent` in `settings.json` |
| N4 | Grouped sidebar no taller than today's list, every project unfolded, rules on | Pass | The 35 sessions with every project unfolded and the rules on (Stopped projects open, 7 stopped sessions behind their pills): 1303 px. Master's flat list: 35 × 57 px = 1995 px. With every pill open too it would be about 1550 px |
| N5 | Header ≤ 22 px, row under a header ≤ 36 px, one-session row ≤ 44 px | Pass | 22, 35, 43 px |
| N6 | 12 running sessions fit the default 1200×800 window's list | Pass | 578 px of a 603 px list, with the startup notes bar (98 px) and "3 notes" line open. `02-twelve-running-light` |
| N7 | No new dependencies; state only in Multi-Code's data folder | Pass | No change to any `package.json` or the lockfile. Folds and the start folder are in `settings.json` |

Timings were taken to the DOM update (MutationObserver), with the window behind other
windows (`visibilityState` hidden), so they do not include painting.

### Themes and skins

| Check | Result | Evidence |
|-------|--------|----------|
| Sidebar in light, dark, sepia | Pass | Folded headers, pills, badges, working dot and first-message rows read in all three; the sidebar keeps its blue. `30-sidebar-light`, `30-sidebar-dark`, `30-sidebar-sepia` |
| Dialog in light, dark, sepia | Pass | The dialog stays light in every theme, as the app's other dialogs do (none is themed). Grey prefix, yellow marks, tags, Start and the question all read. `31-dialog-*`, `32-dialog-question-*` |
| OpenCode skin (an OpenCode session selected), sidebar and dialog, three themes | Pass | The chrome and the grouped sidebar turn green, and headers, pills and badges follow. `33-opencode-skin-sidebar-*`, `34-opencode-skin-dialog-*` |

### Regression smoke

| Area | Result | Evidence |
|------|--------|----------|
| Duplicate: Fork / New session / other tool | Pass (Fork not testable) | New session landed selected at the top of its project ("tokens 2"). The other tool is disabled ("OpenCode isn't installed."). Fork is disabled with "Nothing to fork yet: no message has been sent in this session": the stand-in writes no transcript, so a fork can't be run here. `25-duplicate-dialog-light` |
| Session notes bar | Pass | Selecting a noted session shows "Your note" with Edit and Got it; Edit opens the note dialog |
| Startup notes bar | Pass | Its order follows the grouped list: refunds, etl backfill, sdk-js at first launch; etl backfill, refunds, sdk-js after the drags and a restart (each one checked against the stored order). Each click opened what hid that session. `40-after-restart-light`, `41-after-startup-bar-jumps-light` |
| Cmd+1…9, Option+Shift+↓/↑ | Pass | B6 above |
| Drag within a project | Pass | B4.1 above |
| Git section | Pass | Branch, new 2, modified 1, files listed |
| Toolbox Terminal | Pass | Opened a shell in the project's folder. `26-toolbox-terminal-light` |
| Phone section opens | Pass | "Phone link: OFF", "Paired phones: None yet"; nothing paired from it. `27-phone-section-light` |
| Clone from Git tab | Pass | Git URL, Clone into, Folder name, Alias, Clone; nothing cloned |
| Folded sidebar strip | Pass | Shows its unread dot |
| Quit | Pass | With every session stopped first, the app quit and removed its spawn files (`alert-settings.json`, `alert-hook.curl`, `opencode/`) |

### The phone's list

The phone link was turned on in the dev instance on its loopback port. A pairing was made
through `createRemotePairing`, and the phone harness's minimal client
(`scripts/mobile-harness/client.ts`) connected to read the real `instances` frames. No
real phone, no Tailscale. Afterwards the device was revoked and the phone link turned off.

| Check | Result | Evidence |
|-------|--------|----------|
| The list equals `aliveFirst` over the stored order | Pass | On connect: identical to running-then-stopped over main's `listInstances()` |
| A new session at the top of its project | Pass | A `+` session in `multi-tool`: the next frame has it right before that project's first stored contact; still identical to `aliveFirst` |
| Nothing private reaches the phone | Pass | No `firstMessage` field; no note text in the frame |

## Bugs

### Bug 1: headers with a shared prefix all read the same (medium)

- **Steps:** have two projects whose folders share a long prefix, each with a running
  and a stopped session (here `acme-corp-admin-notifications` and
  `acme-corp-api-payments`).
- **Expected:** the headers can be told apart.
- **Actual:** both read `acme-corp-...`. The "N stopped" pill takes the header's right
  side, and the ellipsis cuts the part of the name that differs. Only the tooltip shows
  the full path. `acme-corp-admin-users` (no pill) reads `acme-corp-admin-us...`. The
  builder's real repos share one long prefix (PRD Background), so this hits their list.
  The v1.1 change that moved "N stopped" into the header to save height leaves about 120
  px for the name. The one-session rows have the same cut (`acme-corp-...` for
  `acme-corp-admin-billing`), as in today's flat list. `02-twelve-running-light`,
  `30-sidebar-dark`.
- **Suspect:** `renderer/components/ContactList.tsx` (`renderProject`, `.group-name`) and
  `.group-name` in `renderer/styles/global.css`. Options: drop the shared prefix as the
  browser greys it, cut in the middle, or let the name wrap.

### Bug 2: a late terminal focus can land behind an open dialog (low)

- **Steps:** use New → Go to it while the window isn't drawing frames (behind other
  windows). Open New again, choose Start another so the cursor goes to Alias, then type.
- **Expected:** typing goes into the Alias box.
- **Actual:** Go to it focuses the terminal in `requestAnimationFrame`, and that callback
  waits for the next frame. When the frame came, the focus moved to that session's
  terminal behind the open dialog. The alias typed next, "admin users 2", and its Enter
  went to the session (the stand-in logged the line). In a visible window the frame comes
  within milliseconds, so this needs paused frames: a window behind others, minimized, on
  another Space, or under a screen lock. The same deferred focus is used by the unread
  keys, the notes jump, the startup notes bar and the secretary bar (the bars had it
  before this epic).
- **Suspect:** `renderer/App.tsx`, `openSession` (`requestAnimationFrame(() =>
  getTerminal(id)?.focus())`). The callback could give up if a dialog is open, or if the
  selection or focus has moved since.

### Bug 3: Enter in the Alias box does nothing (low)

- **Steps:** New → a folder with a running session → Start another with no alias. The
  warning shows and the cursor goes to Alias. Type an alias and press Enter.
- **Expected:** Enter starts the session, as the dialog's key line ("Enter start or open")
  suggests for a keyboard-led flow.
- **Actual:** nothing happens until Create is clicked. Master had no Enter in Alias
  either, but this epic is what sends the builder's cursor there in the middle of a
  keyboard flow.
- **Suspect:** `renderer/components/NewInstanceDialog.tsx`, the Alias input (no
  `onKeyDown`).

### Bug 4: after a restart the sidebar is one line by default (low)

- **Steps:** quit and relaunch Multi-Code with "Stopped projects" folded (its default).
- **Expected:** the builder sees their projects.
- **Actual:** every session is stopped after a launch, so every project is under the
  folded "Stopped projects (N)". The whole list is that one line until it is opened.
  `00-first-launch`. This is what B3 says (folded by default) and what a saved fold
  restores, so it is not against the PRD. It is the first thing the builder sees on every
  launch, though, and the success metric speaks of running sessions on one screen.
- **Suspect:** a product call, not code: open "Stopped projects" while nothing runs, or
  keep the default. `shared/projectGroups.ts` (`stoppedProjectsOpen`).

### Bug 5: `cloneRepo` tests fail when their file runs alone (low, predates the epic)

- **Steps:** `npx vitest run src/main/new-project.test.ts` in `workspace/app`.
- **Expected:** 25 pass.
- **Actual:** the same 5 fail every time (3 runs): "stops git on Cancel…", "runs one clone
  at a time" (5 s timeout), "starts no git when cancelled while the environment is
  read", "still clones when the login-shell env can't be read", "kills git and removes
  its folder when Multi-Code quits" (5 s timeout). In the full `pnpm test` run they pass.
  That is the reverse of the "flaky under load" note. The epic doesn't touch this file,
  and the decisions log records these 5 failing on master.
- **Suspect:** `src/main/new-project.test.ts` (state shared between tests, or the
  login-shell env lookup in `cloneRepo`).

## The selection change nobody asked for

An earlier agent saw the selection jump once, by itself, to the next unread session.

**Not reproduced.** The selected id was watched over about 19 minutes in two runs. The
first ran from 00:50:10 to 00:58:50 local time, the second from 00:59:56 to 01:10:36.
Unread sessions were present the whole time. During the watch:

- 178 mouse moves went over every sidebar row and header (over CDP; each took about 5 s
  to land while the window was hidden).
- 7 window blur/focus cycles happened.
- Stop alerts arrived on two sessions that were not selected.
- Stop and PermissionRequest alerts arrived on the selected one.

The selection stayed on `c01` throughout, and the page's logger recorded no selection
event.

**The code has no path for it.** Main sends the renderer `instance-activity`,
`instance-exit`, `instance-working`, `instance-session-id`, `instance-read-on-phone`,
`pty-output`, `remote-status` and the shell events. None of them selects. Every call that
changes the selection in `App.tsx` comes from the builder:

- a row click;
- Cmd+digit or Option+Shift+↓/↑;
- the notes jump, the startup notes bar or the secretary bar;
- New → Go to it, a new or duplicated session, Start, Restart, or Remove.

A Duplicate that finishes late only selects if the builder hasn't moved. A jump that is
overtaken drops its select.

**What does happen: the dev window gets the builder's input.** It opens in front of the
builder's apps, and the logger caught input that was not the test's:

- the window gaining focus and real mouse moves over the sidebar at 00:30;
- a Cmd keydown at 00:30:45 (most likely the start of a Cmd+Tab);
- a click on a header's "3 stopped" pill at 00:32:21;
- "Stopped projects" opening at about 00:28, before the logger was on.

Option+Shift+↓ is also macOS's own "select to the end of the paragraph" in text
editors. A builder doing that in their editor while the dev window had focus would
produce exactly this: a jump to the next unread session. That is the most likely
explanation for the earlier sighting. It also means a dev test window can take real
keystrokes meant for another app. Agents running one should log trusted input, as this
run did, and discard any check it touched.

## Needs a human

Only the builder can check these:

- **A real phone.** Pair the installed build and look at the session list. Its flat
  order follows the stored order, so after a drag inside a project, that project's
  sessions can sit apart on the phone while the desk shows them together. Also check
  that several sessions still named after the same folder are told apart (the first
  message stays off the phone).
- **The real `opencode`:** "New OpenCode session" from `+` and the menus; the "● running"
  tag with OpenCode chosen; Duplicate → Fork of an OpenCode session.
- **A real `claude`:** Duplicate → Fork; a row's first message re-read after `/clear`;
  the context figure on rows under a header.
- **Open in VS Code** from a header's menu.
- **The native Browse… picker:** it opens at the browser's folder, and its pick becomes
  the next start folder.
- **macOS privacy:** on the real home, the first New shows no permission prompt, and
  going into `~/Desktop`, `~/Documents` or `~/Downloads` asks as Finder does. Also
  iCloud Drive and a volume under `/Volumes`.
- **The installed app:** the order of the builder's real folders (most recently changed
  first, "Changed" being the folder's own time), and the sidebar with their real 35
  sessions. Do Bug 1's headers read apart, and does Bug 4's one-line start bother them?
