# 2026-12-05: Rough edges before 0.12.0

Source: the builder, in conversation, after looking at the projects epic in a demo dev build.

## What the builder raised

- The sidebar avatars are now too small; the earlier full size was right. (The builder had
  asked that afternoon for one size and picked the small one; seeing it, they want the full
  size for every row.)
- The note pencil points the wrong way: its tip should point left. A pencil belongs only on
  something that edits, at the end of its text; titles and marks don't need one. A row's
  has-a-note mark should read like a footnote mark.
- Copying from a terminal: a line the screen only wrapped because it is too narrow pastes
  with a line break in it. Paths come out broken. It must paste as one line, as if the
  screen were wide enough.
- Quitting: the dialog about open sessions shows on another screen or window than the one in
  use, and can't be found; the window's red close button does nothing while it is up and
  everything is stuck; quitting takes two quits.
- Reopening Multi-Code should bring back the sessions that were still open.

## Decisions (the builder's answers)

- Pencil: only on the Note / Edit note button, at the end of the text, tip left; titles and
  the "N notes" jump lose it; the row's mark becomes a footnote-style mark.
- Copy: rows the CLI broke only because of the width paste as one line, words cut in the
  middle joined directly, words wrapped at a space joined with a space; real line breaks kept.
- The red close button keeps closing the window only (macOS convention).
- Restore: every session still open when Multi-Code stopped starts again by itself at the
  next launch, Claude Code and OpenCode alike.
- Release as 0.12.0 (minor), together with the projects epic.
- Process: OMT (PRD, kanban, work in two parallel lanes, a GPT review per task), then QA,
  then three rounds of review-loop with gpt-6.2-sol, fixing after each.

## Diagnosis (two read-only investigations, 2026-12-05)

- Copy: the builder runs Claude Code's classic renderer (`tui: default`). It writes every
  screen row as its own line, so xterm.js sees real line breaks and its selection copies
  them. Claude's fullscreen mode and OpenCode select and copy by themselves and already
  join wrapped rows.
- Quit: the confirm dialog is a parentless message box. macOS runs it app-modal and centred
  on a screen of its choosing, not over the window, and while it is up the app takes no
  clicks and answers no IPC. It shows on most quits because every write to a session marks
  it busy, focus and mouse reports from xterm included, so "Quit Anyway" is the second quit.
  A second Cmd+Q while it is up does nothing.
- Restore: contacts always load stopped; nothing records which were open. Starting one
  already resumes its own session.
