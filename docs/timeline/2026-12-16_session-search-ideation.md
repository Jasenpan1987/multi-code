# Session search: find a session fast — ideation

**Date:** 2026-12-10 to 2026-12-16
**Type:** ideation (after a competitor read-through and a clickable mock)
**Participants:** Jasen (builder), Claude
**Source:** (verbal, builder-described, in session); clickable mock
`.omt/probes/session-search/session-search.html` (not committed); public web pages of the
products named below, read 2026-12-11
**Outcome:** new epic `docs/specs/session-search/`

## How it started

The builder wanted a search feature but did not know what it should search. After the
competitor read-through they said they still did not know, and that what they want most is
one place that gets them to a given session fast. That is the goal of this epic.

## Why

- The sidebar holds 43 sessions in 25 projects (14 running), measured 2026-12-16. Cmd+1…9
  reaches the first nine rows only. The rest need scrolling and opening folds: a folded
  project, a project's "N stopped" line, or "Stopped projects".
- The builder often remembers what a session was about, not its name.

## What others do (public web, 2026-12-11)

- Every product looked at (Conductor, Orca, cmux, the Codex app, VS Code Copilot chat,
  T3 Code, Claude Code's `/resume`) starts with a filter over name, project and branch.
- In each, users then ask for search over the conversation's content. What they value most
  is landing on the match and going on from there.
- The closest proposal to Multi-Code's case is Warp issue #14731.
- Long-term history search across agents is a separate tool's job (the builder uses
  agentsview for it), not Multi-Code's.

## The mock

One box opened with ⌘F, or with a button above the list:

- With nothing typed, it lists sessions. The mock put the ones waiting for the builder first,
  then the most recently used.
- Typing matches a session's name, project, worktree, note and first message. A row says
  which field matched when it is not the name.
- A second section, "Said in a session", lists sessions where one of the builder's prompts or
  one of the agent's replies contains the words. Tool output is not searched. A session
  already listed in the first section is not listed again.
- Enter selects the session, and whatever folds it away opens. From "Said in a session", a
  Claude Code session opens at the line; an OpenCode session shows a bar quoting it.
- Left out on purpose: ⌘F inside a terminal, and "which agent hit this error or touched
  this file" (that needs tool output).

## The builder's answers (2026-12-16)

- **Search what was said too:** yes, for the sessions in the sidebar.
- **Build it as the mock shows it.** The agent asked about the empty box's order and moved
  the button next to "+ New". The builder found these questions unclear, and said the mock was
  right as it was. So the bar above the list stays (G-1408), and so does "Waiting for you",
  then "Recent" (G-1401).
- **⌘F, not ⌘K.** While M1 was being built, the builder asked for ⌘F as the shortcut, the
  most natural to them (G-1409).
- **Pinyin initials** (`ss` finds a name written in Chinese characters for "search"): not
  asked; the agent left them out. 10 of the 43 names contain Chinese characters, and typing
  the characters finds them (G-1405).

## Measured data size (2026-12-16, read-only)

- Claude Code: 25 of the 32 Claude sessions in the sidebar still have a transcript file,
  117 MB together, the largest 27 MB. Prompts and replies are about 1.1 million characters
  of that; the rest is tool calls and tool output. 7 have no file (Claude Code keeps about
  30 days of transcripts).
- OpenCode: the 9 OpenCode sessions with a session id hold 907 messages, 8.7 MB, in
  OpenCode's database.
- A plain scan of the Claude transcripts took about 40 s in a quick Python script. Reading
  them on every key press is too slow; the text has to be read once and kept.

## What already exists in the code

- Multi-Code already reads both CLIs' transcripts (prompts, replies, the first message) for
  the phone link and the context figure: `backends/claudeTranscript.ts`,
  `backends/opencodeDb.ts`.
- The terminal already scrolls to a line of a reply in Claude Code's classic renderer, for
  "come back to the conclusion" (`shared/replyStart.ts`, `TerminalView.tsx`). OpenCode and
  Claude's fullscreen renderer draw on the alternate screen and cannot be scrolled from
  outside.
- No shortcut uses ⌘F today. Cmd chords never reach a terminal.
- Nothing records when a session was last selected.
