# QA report: Session search

**Date:** 2026-12-17
**PRD version:** 1.1
**Build:** branch `feat/session-search`, dev build (`pnpm build`), isolated `--user-data-dir`
and a fake `HOME`
**How:** driven over CDP (Chrome DevTools Protocol) with 10 fake contacts in 7 projects
(one folded, three in "Stopped projects", one in a git worktree, one with a note), a
stand-in `claude` that prints a line or a scripted conversation and logs any input it gets,
and fake Claude Code transcripts in the fake `HOME`. Screenshots read for each step. The
window stayed behind the builder's others: its DOM rows don't redraw there, so the
terminal checks were read from screenshots, which force a frame.

## Automated tests

- `pnpm type`, `pnpm lint`: clean.
- `pnpm test`: every test of this epic passes (2,571 passed in the last full run). The
  `cloneRepo` block of `src/main/new-project.test.ts` (5 tests) failed in the last full run
  and fails the same on the commit before T-1607 with this epic's files untouched: a race in
  its fake git, which reports "Cloning into" before it writes the file the test checks.
  Not this epic's; it passed in the run before.
- New tests: `process-manager.last-selected.test.ts` (6), `searchMatch.test.ts` (30),
  `SessionSearch.test.tsx` (4), `session-text.test.ts` (7),
  `process-manager.search-said.test.ts` (4), `readClaudeMessagesFrom` (5) and
  `readOpencodeMessagesFrom` (3).

## Stories

| Story | Criterion | Result | How |
|-------|-----------|--------|-----|
| 1 | ⌘F opens the box, cursor in it | Pass | CDP key event; focus in `.search-input` |
| 1 | The bar above the list opens it | Pass | Click on `.find-session`; screenshot |
| 1 | Esc, ⌘F again, a click outside close it; focus goes back | Pass | Three Esc runs, focus back on the bar each time; ⌘F toggles; mousedown on the overlay |
| 1 | Keys typed in the box never reach a terminal | Pass | The stand-in CLI logged no input after typing, Enter and Esc |
| 1 | ⌘F does nothing over another dialog | Pass | Note dialog open, ⌘F: no box |
| 2 | Waiting for you, then Recent, the one on screen last | Pass (Recent); tests only (Waiting) | Dev build had no unread alerts; `emptyList` and `SessionSearch.test.tsx` cover the section |
| 2 | Last selected kept across restarts | Pass | Restarted the dev build: `s2` kept 3000 through the restore (after a fix, see below) |
| 3 | Name, project, worktree, note, first message; two words in two fields | Pass | `pdf`, `staging`, `web readme`, `税率` (note), `dark` (first message from main), `ocr` in tests |
| 3 | IME: pinyin while composing doesn't filter | Pass | `Input.imeSetComposition "tui"` left the list as it was; `退` filtered it |
| 3 | Nothing matches | Pass | `zzzz`: "No session in the list matches." |
| 4 | Said in a session: prompts and replies, not tool output | Pass | `redis` found two replies; `invoice pdf` showed no "+N more", though its tool call and tool result both say "redis" |
| 4 | A session listed above isn't repeated | Pass | `dark`: `theme` under Sessions only |
| 4 | A message written while the app runs is found next time | Pass | Appended a prompt to a transcript, reopened the box: found |
| 4 | "Reading N sessions…" while reading | Tests only | `process-manager.search-said.test.ts` |
| 5 | Pick: selected, folds open, stopped not started | Pass | Folded `billing-api` opened; "Stopped projects" opened for `staging vpc`, which stayed stopped |
| 5 | Claude classic, line in the terminal: scrolled to and marked | Pass | Screenshot: the reply's row in sight, marked yellow |
| 5 | Otherwise a quote bar; ✕ and another selection close it | Pass | Running session without the line, stopped session; screenshot |

## Found and fixed during QA

- A start or restart rebuilt the contact's record without its last-selected time, so every
  session restored at launch lost it. Fixed in T-1605 with a test.

## Review

- Cross-model review with `github-copilot/gemini-4-neon`, in two areas (main process and
  shared; renderer and shared), against `cec439c`: main clean in round 2, renderer clean in
  round 3 (its first try timed out and was run again). About $1.89 in all.
- `/code-review` (medium) over the same range: one important finding, five nits.
- Fixed: a slash command's prompt lost when its row ended a read chunk or the file (found by
  both); a turn-end jump scrolling away from a search landing; the highlight stuck at -1
  after ↓ with no rows; the box's keys lost when its input lost the focus, and Esc reaching
  the diff window behind; a landing of an overtaken pick; a long message cut mid-line, so
  its line couldn't be found; a long paste dropping "Said in a session"; an OpenCode
  terminal on its home screen still searched; the read contract's wording for OpenCode.
- Not fixed, measured instead: the transcript path looked up on each refresh (7 ms over 38
  sessions), OpenCode's one-query read (no stall over 10 ms), a contacts.json save per
  selection (a few KB, written atomically).

## For the builder (needs a real session or a person)

1. In the installed app, with your real sessions: press ⌘F, type a word you remember saying
   in a Claude Code session, press Enter. The terminal should scroll to that line and mark it.
2. The same with an OpenCode session: a quote bar above its terminal.
3. Type Chinese with your input method in the box: the list should only change once the
   characters are on screen.
4. Press ⌘F, then Enter at once: you should land on a session waiting for you, else the one
   you were on before.
