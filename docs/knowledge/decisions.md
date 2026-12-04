# Decisions Log — Multi-Code

Append-only log of architectural and product decisions. Each entry: date, decision, rationale, source. Newest first.

---

## 2026-12-01 — New's Open folder becomes a folder browser; the sidebar groups sessions by project

**Decision:** In the New dialog, Open folder shows a folder browser: one current folder with its path above the list, typing filters that folder, → goes in and ← in an empty box goes up, and a click or Enter on a project (a git repo, or a folder with no folders in it) starts the session at once. It opens in the home folder before the first pick, then in the folder the last pick was in, kept across restarts. Browse… and typed paths stay. The sidebar groups sessions under their project folder, with folding; one-session projects stay one row, a project's stopped sessions fold into one line, and projects with nothing running go under "Stopped projects". Snooze is dropped. No folders from the CLIs' own history.

**Why:** Finding an existing project in the macOS picker takes the builder long and tires the eyes: most company repos share one long name prefix, and one folder holds 80 of them. The builder wants to type the part that differs, and to move through folders as in a file browser, so depth doesn't matter. The single list of 35 sessions from 23 folders reads as a mess; T3 Code's group-by-project sidebar showed the way.

**Changed while building (2026-12-02 to 2026-12-05, PRD v1.1):** the builder's fold wins over the session on screen, and every jump opens what folds its target away; "N stopped" is a button in the project header, and the rows are smaller, so the builder's 12 running sessions take 598 px against today's 684 px; the browser never reads inside folders macOS protects, hides `Library` at home, and dates a folder by its own time (the `.git/index` time ranked worse on the builder's real folders); held keys never reach a session after Go to it or a start.

**Source:** builder, 2026-11-28 to 2026-12-01, in session (`docs/timeline/2026-12-01_projects-ideation.md`; mocks in `.omt/probes/t3-ideas/`).
**Affects:** new epic `docs/specs/projects/`; `renderer/components/NewInstanceDialog.tsx`, `ContactList.tsx`, `contactOrder.ts`, `contactHotkeys.ts`, `main/ipc-handlers.ts`, `settings-store.ts`, `store.ts`.

---

## 2026-11-22 — View opens any text file, not only Markdown

**Decision:** The View section opens any text file. A `.md` or `.markdown` file is rendered as before; any other text (code, JSON, SQL, logs, a file with no extension) shows as it is, in a monospace block whose long lines scroll. A file with a NUL byte is taken for binary, as git does, and is refused with "Not a text file", as is a folder. The 2 MB cap stays. The Git section's `MD` tag and the clickable paths in the terminal are still for Markdown only. No syntax highlighting. Supersedes "Markdown View renders `.md`/`.markdown` only" (2026-07-09).

**Why:** The builder pasted a `.sql` path and got "Only .md files can be viewed". They expect to read any text file there, code included. The 2026-07-09 entry cut plain text because the trigger was always an agent's Markdown file; that is no longer the only use.

**Source:** builder, 2026-11-22, in session.
**Affects:** `read-file` IPC handler (`main/ipc-handlers.ts`), `renderer/components/MarkdownSection.tsx`, `markdownErrors.ts`, `GitSection.tsx`, `global.css`.

---

## 2026-11-22 — OpenCode repaints after its terminal got shorter

**Decision:** When an OpenCode terminal gets shorter, the main process waits until the size holds for 200 ms, then sets the PTY one row shorter and, 250 ms later, back. Only the PTY changes: xterm keeps its size, and a paired phone isn't told. Claude Code's terminals are left as they are.

**Why:** After a night's sleep, every long paste into one OpenCode session folded to `[Pasted ~N lines]` again, for the rest of the day; the same session had shown them in full the evening before. OpenCode 2.3.0 had not changed its input or its fold test. When xterm gets shorter it drops the rows below the cursor, and it adds blank rows when it grows back, so the input's bottom edge and the footer went blank. OpenCode repaints everything on a size it sees, but a shorter size and the old one back at once looked to it like no change, and it never drew those rows again. `promptBox.ts` needs that edge to find the input, so each long paste went through as a paste. Measured in a headless terminal: two resizes 5 ms apart are both seen; two at once are not. Reproduced in a dev build (two refits in one task), and fixed there: the edge comes back within seconds, and five pasted lines show in full.

**Source:** builder, 2026-11-22, in session (screenshot; OpenCode's own prompt history showed which pastes folded and when).
**Affects:** `main/process-manager.ts`.

---

## 2026-11-20 — Duplicate asks: fork, new, or new with the other tool; OpenCode forks through its API

**Decision:** Right-click → Duplicate… opens a dialog: "Fork this session" (a new contact whose session starts as a copy of this one's conversation), "New session" (Duplicate as before), "New session with OpenCode / Claude Code" (a fresh session on the same project in the other tool), and Cancel. Claude Code forks at launch with `--resume <id> --fork-session --session-id <new>`. OpenCode forks through its shared service's `POST /api/session/{id}/fork`, once per click, and the new terminal attaches to the copy with `opencode --session <copy>`. This is the second write Multi-Code makes into OpenCode's service, after answering dialogs. The session copied is the one the terminal shows, as the CLI's own fork would copy it: for Claude Code, read from the source process's own registry entry, never from the directory's fallback.

**Why:** The builder mostly wants to branch a session with its context, and still wants a clean session and the other tool now and then. OpenCode 2.3.0 has no fork on its command line (probed 2026-11-20). The builder approved the API call as a second exception, since it is what they would do by hand.

**Source:** builder, 2026-11-20, in session (AskUserQuestion; `docs/timeline/2026-11-20_duplicate-options-ideation.md`).
**Affects:** `backends/claude.ts`, `backends/opencode.ts`, `backends/opencodeService.ts`, `process-manager.ts`, `renderer/components/DuplicateDialog.tsx`, CLAUDE.md "Architecture".

---

## 2026-11-18 — Session notes: the builder's own note, cleared only by "Got it"

**Decision:** To know the next morning where each session stopped, the builder leaves a note on a session in Multi-Code's UI. The note stays until the builder clicks "Got it"; opening the session does not clear it. Each time Multi-Code starts, a bar lists the sessions with notes, once. No model writes or reads the notes, and nothing goes to the session.

**Why:** The builder runs several sessions on one project and, after a stop for the day, opens them one by one to find where each stopped. Status cards written by a fork of each session were offered first; the builder set cost aside and chose their own note. Clearing on open was offered and not chosen. The builder chose the startup bar knowing it does not show when Multi-Code stays open overnight. The status cards are parked, not rejected.

**Source:** builder, 2026-11-18, in session (`docs/timeline/2026-11-18_session-notes-ideation.md`).
**Affects:** new epic `docs/specs/session-notes/`.

---

## 2026-11-16 — Keep xterm's hidden textarea caret at its end for the IME

**Decision:** Each terminal puts the caret of xterm's hidden textarea back at the end of its text on every `selectionchange`, except between `compositionstart` and `compositionend`. Nothing in xterm is patched, and no key is cancelled or changed on its way to the CLI.

**Why:** The builder picked words in a pinyin IME and got other text, often the last characters of what they had typed before ("好的" again). xterm 5.5 takes a composed word to be what was added at the end of its textarea (`start = value.length`). Cmd+Left/Right/Up/Down are left to the browser and move that caret, and Cmd+A selects all of it, so the next word went in mid-text and xterm sent the textarea's tail, or nothing after Cmd+A. It stayed wrong until Enter or a loss of focus emptied the textarea, which is why only some messages showed it. Reproduced in a dev build over CDP (`Input.imeSetComposition`, then `Input.insertText`): "试测试" before, "看测试" after. The builder then tried a real IME in the dev build. The CLIs were not the cause: Claude Code 2.1.322 and 2.1.325 placed typed and arrowed text correctly in a headless terminal.

**Source:** builder, 2026-11-16, in session.
**Affects:** `renderer/components/TerminalView.tsx`.

---

## 2026-11-15 — Each CLI's own fold test, named sessions, and a typed compose box

**Decision:** A long text is typed instead of pasted by each CLI's own test: Claude Code folds more than three lines or 800 characters, OpenCode three lines or more than 150 characters of the trimmed text. A named Claude session's input is found by its top rule, which carries the name. The Cmd+L compose box types a message the CLI would fold, then Enter, whenever the CLI's input is on screen, and pastes it as before otherwise. The phone's answer box still pastes: the main process has no screen to check that the input, not a dialog, would get the keys.

**Why:** The builder dictated a 597-character, 12-line message with Typeless into a session named by `/rename` and saw `[Pasted text #2 +11 lines]` on 0.10.11. Typeless pastes with Cmd+V, so the paste reached Multi-Code's handler, but the named top rule (`────── name ─`, or ` cut-name… ─` with no rule before it) didn't read as a rule, so no input was found and the paste went through. OpenCode's numbers were read from its 2.2.2 binary; with Claude's, a spoken paragraph of 151 to 800 characters folded to `[Pasted ~1 lines]`. Tried in a dev build against Claude Code 2.1.325.

**Source:** builder, 2026-11-15, in session.
**Affects:** `renderer/components/promptBox.ts`, `typedPaste.ts`, `TerminalView.tsx`, `ComposeBox.tsx`, `composeSend.ts`.

---

## 2026-11-11 — Keep the CLIs' own input; Multi-Code types long pastes and turns a click into arrow keys

**Decision:** The builder types and dictates into Claude Code's and OpenCode's own input, as before. A paste either CLI would fold (more than three lines or 800 characters), aimed at its own input, is typed in instead: LF between lines, in writes of 150 characters 25 ms apart. A plain click on a character in Claude's input sends the Left or Right presses from the caret to it; OpenCode reads the mouse itself. An always-on input bar of Multi-Code's own was built and tried first; it is parked on branch `feat/input-bar`, not merged.

**Why:** The builder works by voice and fixes misheard words by clicking them. Measured on Claude Code 2.1.322 and OpenCode 2.2.2: both fold only what arrives as a paste (2,400 typed characters in 25 lines showed in full; 1,200 characters in one write were still taken for a paste), and Claude's terminal cursor follows its input caret, so arrow presses land where counted. Keeping the CLIs' input keeps their dialogs, menus, completion, history and inline `[Image #N]` screenshots without Multi-Code standing in for them. Claude also marks a folded paste as text from elsewhere, to be followed only where the typed message asks; typed text is the builder's own. The builder tried both and chose this one, liking it better.

**Source:** builder, 2026-11-11, in session.
**Affects:** `renderer/components/TerminalView.tsx`, `typedPaste.ts`, `promptClick.ts`, `promptBox.ts`.

---

## 2026-11-07 — The working agent writes its own brief, in a fork, and accuracy comes before speed

**Decision:** A Claude session's brief comes from a fork of that session (`claude -p --resume <id> --fork-session --no-session-persistence`), started the moment the turn ends, on the session's own model, effort and tools, with every tool call blocked by a hook. The agent sums up what it did since the builder's last message. The agent brief is in the first person and 30 to 45 seconds long, as today. Today's outsider writer stays as the fallback: a cold cache, OpenCode sessions, a fork that fails. Its effort is named in its flags and was set by an accuracy eval, not by speed: `low` for Finished briefs, `high` for Needs-you briefs.

**Why:** The builder found the briefs shallow and wants the working agent to report. The outsider sees only the last 60,000 characters; on the release session it left out one of two tasks, the fork named both. The fork leaves the session, its screen and its files untouched, which the other option (a spoken summary at the end of every reply) does not. On speed the builder said 28.7 s is completely unacceptable, and also that accuracy still comes first: slower is fine. The eval (64 briefs, judged blind) found no effort more accurate overall, only slower; on dialogs `high` and `xhigh` made no error and `low` once said a file edit "runs the tests". A wrong dialog brief can lead to a wrong approval.

**Consequences:** A warm fork costs $0.06 to $0.07 and takes 13 to 16 s (119k to 145k context); a cold one about $2 on 435k, so none runs cold. The fork must match the session's tools, model and effort, read from the session's record, or it loses the cache. Brief text in the agent's own voice. Needs-you by fork and OpenCode forks are not measured yet.

**Source:** builder, 2026-11-07, in session; `docs/timeline/2026-11-07_agent-brief-spike.md`
**Affects:** `docs/specs/agent-brief/prd.md`; `main/secretary/briefWriter.ts`, `main/secretary/cli.ts`, `main/secretary/index.ts`, `main/backends/claude.ts`

---

## 2026-11-06 — One secretary for the whole app, in a bar at the top

**Decision:** The secretary moves out of the sessions into one bar across the top of the app, on the desktop and the phone, shown while Secretary Mode is on. It shows one brief at a time, named by its session, with its state, its text and Play. Waiting briefs form a queue, Needs you first and oldest first, moved through with ‹ ›. Nothing plays without a tap, on either side. The desktop's card over the terminal and the session header's Secretary button go. The phone gets no secretary of its own: it shows and plays the briefs the Mac already wrote, under the same Secretary Mode, which it can turn on and off. With the secretary on, a push waits for its brief's text (up to 30 s, assumed) and carries the brief's first sentence. Replies in words work from the bar on both sides, and the phone's dialog buttons stay.

**Why:** The builder doesn't want to switch between projects to hear them: one secretary for the whole UI, so they never have to switch from project to project. One brief per event keeps the cost where it is and keeps desk and phone saying the same thing. iOS plays the system sound only for a push and needs a tap before a page plays audio; the builder chose tap to listen.

**Consequences:** Replaces "The shown session's secretary speaks on its own" (2026-10-09) and the red-dot click that played a brief (2026-10-07). A Finished brief played to the end, or dismissed with "Got it", marks its session read (assumed, G-806). Pushes arrive up to 30 s later while the secretary is on. The phone link protocol grows the briefs, their audio, the switch and replies.

**Source:** builder, 2026-11-06, `docs/timeline/2026-11-06_secretary-bar-ideation.md`
**Affects:** `docs/specs/secretary-bar/prd.md`; `renderer/App.tsx`, `renderer/components/SecretaryCard.tsx`, `secretaryBrief.ts`; the phone link (`shared/remote-protocol.ts`, `main/remote/`), the push (`remote-host.ts`, `pushEvent`), `renderer-mobile/`, `main/secretary/index.ts`

---

## 2026-11-04 — The secretary needs Claude Code, with no OpenCode fallback

**Decision:** The secretary always runs the `claude` CLI, for OpenCode sessions too. When Multi-Code can't find it, the secretary is off: no brief is written and no reply is read, the Secretary Mode switch shows OFF and can't be pressed, and the Secretary section says the Claude Code CLI is needed, even for OpenCode sessions. Found means what spawning `claude` would find (`backends/claude.ts`, `findClaudeCli`): the install location picked at launch, else `claude` on the spawn's PATH. It is looked for when the section reads its settings, when the window comes back to the front while it is missing, and before each brief and each reading of a reply. The saved Secretary Mode is never changed for it, so installing Claude Code brings the secretary back without a restart.

**Why:** The fallback was measured (docs/timeline/2026-11-04_secretary-opencode-run-spike.md). `opencode run --standalone` leaves the shared service alone, but every call writes a session into the builder's OpenCode database, and deleting it still leaves the transcript in free pages, a permanent `project` row per cwd and log lines. An unusable default model also falls back to a free model without saying so. `claude -p --no-session-persistence` writes nothing, which is what the PRD's Privacy and Zero-residue promises need.

**Consequences:** A builder with OpenCode only has no secretary. The READMEs say Claude Code is needed for it. The phone is unaffected: it shows no briefs and answers dialogs without the CLI. Revisit if OpenCode adds a run that doesn't persist.

**Source:** builder, 2026-11-04, after the `opencode run` spike
**Affects:** `main/backends/claude.ts` (`findClaudeCli`), `main/backends/index.ts` (`backendAvailability("claude")`), `main/secretary/index.ts`, `main/ipc-handlers.ts` (`secretary:*`), `renderer/components/SecretarySection.tsx`, `renderer/App.tsx`, PRD v2.1

---

## 2026-11-04 — The secretary runs on the builder's default model

**Decision:** The secretary's `claude -p` names no model. It runs on whatever model and login the builder's own `claude` defaults to. No setting, alias or provider check. Every other flag stays.

**Why:** The pinned `global.anthropic.claude-sonnet-5-5` exists only on Bedrock, so anyone logged in to Claude Code another way got a failing secretary, and the app is about to be released publicly. The builder's words: don't pass the model, whatever it is, it is.

**Consequences:** On the builder's Mac the secretary now runs on Opus 5.5 (their default, `"model": "opus"`), which they accepted. Measured once: 10.4 s of API time on a small input, against 3.6 to 8.9 s for Sonnet in the T-501 spike, so the PRD's "text ready within 10 s" may be missed on Opus. Replaces the voice-secretary PRD's G-002 choice.

**Source:** builder, 2026-11-04, in session
**Affects:** `main/secretary/cli.ts` (`secretaryCliArgs`), README.md, README.zh-CN.md, PRD v2.0, gaps.md G-002

---

## 2026-11-04 — New makes an empty folder or clones a repo, and nothing more

**Decision:** The New Instance dialog has two modes, Open folder and Clone from Git. A new project is an empty folder made with the "New Folder" button of the macOS folder picker (`createDirectory`); a typed path that doesn't exist is refused, not made. Clone from Git runs `git clone <url> [<folder name>]` into a parent folder the builder picks, with the folder name optional (empty means the repo's name), waits in the dialog with git's progress and a Cancel button, and starts the session in the clone. A target that already exists is never written to; the dialog offers "Open it". Cancel stops git and removes the folder only if this clone made it. git runs with the builder's login-shell environment and never prompts: a missing login fails with git's own words.

**Why:** The builder can only open existing folders today, and makes new projects and clones in a terminal first. Everything after the folder exists (`git init`, files, installs) is the session's job, as it is for a dropped file. Waiting in the dialog keeps the clone simple: one place to see progress, errors and Cancel.

**Consequences:** No `git init`, no templates, no branch choice, no `owner/repo` short form, nothing on the phone. Folder name is a different thing from Alias (the session's name in the sidebar), and the dialog says so.

**Source:** 2026-11-04 new-project ideation, mock v2 approved by the builder
**Affects:** `renderer/components/NewInstanceDialog.tsx`, `main/ipc-handlers.ts` (`select-directory`, a clone handler), `main/preload.ts`, `shared/types.ts`

---

## 2026-11-01 — The manager agent is retired

**Decision:** The manager agent is removed: its MCP tools, the `/hook` activity feed, the toolbox's Manager section, "+ Manager", the seeded workspace, and the write-safety gate that only its automated writes went through. What every session needs stays: the local `/alert` endpoint and its spawn files, now in `main/alert-server/`. A saved contact marked `isManager` is dropped on load; its folder under userData is left as it is, since the builder kept their own files there.

**Why:** The builder had not used it since 2026-09-29, and its last session asked only general questions. Research into how others build one (`.omt/probes/manager-research/comparison.md`) found that what users want most is plain software Multi-Code already ships (one view of every session, the phone, push) or behaviour inside the working session (`/goal`, subagents, rules files). The one job only an LLM manager does, deciding for the builder, is the one users push back on hardest (anthropics/claude-code#73125). At the desk the manager was an extra hop.

**Consequences:** Nothing drives one session from another any more. If a manager comes back, the research names the only shape that fits: woken by events, answering only sessions that wait, under a written policy, one fresh `claude -p` per decision.

**Source:** builder's decision, 2026-11-01, after the research of 2026-10-31 and 2026-11-01
**Affects:** `main/alert-server/` (was `main/manager-mcp/`), `main/process-manager.ts`, `main/run-state.ts`, `main/store.ts`, `main/ipc-handlers.ts`, `main/preload.ts`, `main/backends/` (`SpawnOptions`, `readTranscript` removed), `main/remote/remote-host.ts`, `shared/types.ts`, `renderer/App.tsx`, `renderer/components/ContactList.tsx`, `renderer/components/Toolbox.tsx`

---

## 2026-10-30 — A session read on one side is read on the other

**Decision:** Reading is shared between the desk and the phone. Opening a session on the phone, a Finished or Needs-you reported while a phone that is looking (an authenticated socket heard from in the last 20 s) has that session open, and a quiet phone resuming with it open, all clear the desk's unread for it: main sends `instance-read-on-phone(id)` and the renderer drops the count and any pending increment, without acknowledging back. Reading it at the desk (the renderer's `markRead`) makes it Idle on the phone (`instance-acknowledged(id)`, G-304). The desk chime is unchanged.

**Why:** The builder found on the iPhone that a session read there stayed unread on the desk (G-321). Only the other direction had been built.

**Consequences:** With Secretary Mode on, a session read on the phone has no red dot, so a click at the desk no longer opens its brief by itself; the header's Secretary button still does. An OpenCode finish in a background session isn't cleared by a phone watching the contact's own session.

**Source:** builder's iPhone test, 2026-10-30 (G-321); fix 56616a3
**Affects:** `main/remote/ws-server.ts` (`isReading`, the subscribe and resume paths), `main/process-manager.ts` (`reportActivity`, `readOnPhone`), `main/remote/index.ts`, `renderer/hooks/useNotifications.ts`, `renderer/App.tsx`

---

## 2026-10-30 — The phone follows the CLI's session, and sees the CLI's own lines

**Decision:** Every transcript sent to the phone names the CLI session it comes from (`TranscriptFrame.session`). A Claude SessionStart hook (as after `/new` or `/clear`) moves the contact to its new session at once, without waiting for the 4 s registry poll, and the phone gets the new session's transcript right away, empty until it has entries; the phone then drops the old chat, shows "New session" and settles bubbles sent before the change. A slash command the builder runs and the CLI's own reply to it (`<local-command-stdout>`, "Unknown command: /token") reach the phone as `local` entries, shown as grey lines; they start no turn, stay out of fold counts and are never a turn's conclusion. `readTranscript` and `readBuilderTurn` (manager, secretary) are unchanged.

**Why:** On the iPhone, `/new` sent from the phone left the old chat on screen though the desk had cleared, and `/token` showed nothing on the phone while the desk said the command was unknown (G-322, G-323). The turn reader had left all local rows out on purpose.

**Consequences:** OpenCode records no comparable rows, and its `/new` makes no session until the next prompt, so there the old chat stays until then. Bash mode (`!cmd`) and other CLI notices still don't reach the phone (G-325).

**Source:** builder's iPhone test, 2026-10-30 (G-322, G-323); fixes 0085331, 4ca5ce7
**Affects:** `shared/remote-protocol.ts` (`TranscriptEntry.local`, `TranscriptFrame.session`), `main/backends/claudeTranscript.ts`, `main/backends/recentTurns.ts`, `main/process-manager.ts` (`handleAlertDelivery`, `readRecentTurns`), `main/remote/remote-host.ts`, `renderer-mobile/state.ts`, `renderer-mobile/turns.ts`, `renderer-mobile/screens/SessionScreen.tsx`

---

## 2026-10-30 — The phone's chat follows the keyboard

**Decision:** While the compose box (or a dialog's text field) has focus, the session screen is sized and placed to `visualViewport`, so iOS has nothing to pan out of view; a chat shorter than the screen sits right above the compose box, as in a messaging app. The same hook (`renderer-mobile/keyboard.ts`) serves the terminal's key row. Sizing applies only while a field has focus, because in a standalone app `visualViewport.height` can stay about 68 pt short after the first keyboard (WebKit 322900).

**Why:** On the iPhone, opening the keyboard in a short chat pushed every message out of view; the builder thought the chat was empty (G-324).

**Source:** builder's iPhone test, 2026-10-30 (G-324); fix 4ca5ce7
**Affects:** `renderer-mobile/keyboard.ts`, `renderer-mobile/screens/SessionScreen.tsx`, `session.css`, `components/DialogSlot.tsx`, `screens/TerminalScreen.tsx`

---

## 2026-10-29 — A Claude plan dialog gets 500 ms before the first key

**Decision:** `answerDialog` writes no key until the dialog it answers is 500 ms old (`AnswerTiming.dialogSettleMs`), then checks that the instance, its terminal and the same needs-you event are still there. This holds for the phone and the secretary.

**Why:** At QA, Claude Code 2.1.312 dropped an ExitPlanMode answer written 40 or 100 ms after the dialog's PermissionRequest hook (5 of 5); one at 250 ms was taken. The first key clears the needs-you event, so a dropped key left phone and desk showing Idle over a dialog still waiting (G-320).

**Consequences:** A tap on a plan right after it opens takes up to half a second to land. This is the knob if it ever feels slow.

**Source:** mobile-v2 T-813 QA (`docs/specs/mobile-v2/qa-report-m1.md`, Bug 1)
**Affects:** `main/process-manager.ts` (`answerDialog`, `ANSWER_TIMING`)

---

## 2026-10-29 — A pairing code is one phone's secret, and the Home Screen app is paired by paste

**Decision:** Each "Pair a phone" or "New code" mints a device row with its own token at once, valid until the builder revokes it, so a code can be used later. "New code" revokes the code it replaces when no phone ever connected with it; "Done" keeps the shown code. After pairing in Safari, the phone's setup screen offers "Copy pairing link" (rebuilt from the stored pairing); the Home Screen app, when unpaired, offers "Paste pairing link" (one tap, iOS's Paste bubble) and empties the clipboard after. The desktop's Phone panel has its own "Copy pairing link", which Universal Clipboard carries to the iPhone.

**Why:** A scanned QR always opens Safari, and an iOS Home Screen app may keep its own storage apart from Safari's, so a pairing made in Safari may never reach it (G-306). Pasting works either way. A code shown and then replaced before any phone used it is a secret nobody needs; one already used is a phone.

**Consequences:** The pairing link holds the device token, so it sits on the clipboard until the paste empties it. Rows for codes never used ("New device · never connected") stay until revoked, unless "New code" replaced them.

**Source:** supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md`, T-806 "Worth your review", #65, #100); T-811, T-812, T-813
**Affects:** `main/remote/ws-server.ts` (`createPairingOffer`, `revokeUnusedDevice`), `main/ipc-handlers.ts` (`remote-create-pairing`), `renderer/components/PhoneSection.tsx`, `renderer-mobile/screens/SetupScreen.tsx`, `renderer-mobile/pairing.ts`

---

## 2026-10-29 — Only typed messages wait for the connection; answers and Stop are sent once or not at all

**Decision:** A message typed on the phone gets a `clientMsgId`, waits in an outbox kept in `localStorage` while there is no connection ("Waiting to send", cancellable until it goes out), and is resent on every connect until the Mac acks it. The Mac keeps the last 200 `clientMsgId`s per device, with their acks, in memory: a resend gets the same ack and isn't acted on again. Answers and Stop are never queued offline (the phone disables them) and never resent: one whose socket dropped before its ack says "may not have arrived" and asks the builder to check the session.

**Why:** A message is the same message an hour later; the CLI queues it behind a running turn. An answer or a Stop is about the screen at that moment: resent after a reconnect it could land on a newer dialog or stop a newer turn.

**Consequences:** A Multi-Code restart between a send and its ack could deliver a message twice (the dedupe is in memory); rare, and visible in the transcript.

**Source:** builder, 2026-10-29 ideation (mockups: messages queue offline, dialogs can't be answered offline); supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #6, #54); `shared/remote-protocol.ts` (`AnswerFrame`)
**Affects:** `renderer-mobile/outbox.ts`, `renderer-mobile/store.ts`, `main/remote/ws-server.ts` (acks, `ACKS_KEPT`)

---

## 2026-10-29 — Phone answers go the secretary's way, named by a seq that never repeats

**Decision:** A dialog answered from the phone goes through the same path as the secretary's: `checkChoice` on the dialog the Mac has, then `answerDialog`, which presses Claude Code's measured key flows only while that same dialog is still open, and answers OpenCode through its API by request id. The phone never knows a key binding. Each dialog is named by the secretary event's `seq`, which is `max(previous + 1, Date.now())`, so it never repeats across launches without being persisted. An answer whose `seq` isn't the live dialog's is refused (`gone`) and presses nothing. "Always allow", "don't ask again" and auto-accept edits need the phone's own "Are you sure?" (`confirmed`), else `needs-confirm`.

**Why:** The key flows are already measured against the real CLIs and guard against the dialog changing under the keys. A seq that restarted at 0 on each launch would let a card shown before a restart answer a different dialog after it.

**Alternatives considered:** the v1 path (`choose`, one digit per question), deleted with its helpers.

**Consequences:** A backward clock step across a relaunch could in theory repeat a seq (accepted: it also needs a dialog in the same millisecond and an answer to a pre-restart card). Phone answers don't wait for a PostToolUse record (`answerDialog` without `expect`), which sessions' alert hooks never send. The first key waits until the dialog is 500 ms old (`dialogSettleMs`): Claude Code 2.1.312's plan box dropped an approve written 40 or 100 ms after its PermissionRequest hook, while that key had already cleared the needs-you event, so phone and desk showed Idle over a waiting dialog; 250 ms was taken (T-813 QA, Bug 1).

**Source:** PRD `docs/specs/mobile-v2/prd.md` Technical Constraints; supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #33, #34, #35, #39, #95), T-803; `docs/specs/mobile-v2/qa-report-m1.md` Bug 1
**Affects:** `main/remote/remote-host.ts`, `main/process-manager.ts` (`secretarySeq`, `answerDialog`), `main/secretary/dialog.ts`

---

## 2026-10-29 — The phone replies, answers and stops; everything else stays on the desk

**Decision:** From the phone the builder can send a message to a session, answer its dialog, and stop its running turn, plus the terminal fallback's keys and typed text. Starting, stopping, creating and renaming sessions stay on the desktop, and the Manager and the secretary are not on the phone (phase 2). The Mac refuses a message while a dialog is open (`dialog-open`), so text never lands in a dialog, and refuses Stop while a dialog is open (Esc would answer it) or with no turn running (`not-working`). A second Stop for the same turn within 3 s is refused.

**Why:** Phase 1 solves opening, typing, answering and being told. Esc on a Claude dialog denies it, and a double Esc on an idle Claude opens its rewind menu.

**Consequences:** OpenCode's Stop is two Escs 250 ms apart, sent only while its terminal shows the running session (G-303). The terminal's keys go in as typed, as the builder's own typing at the desk does.

**Source:** builder, 2026-10-29 ideation (G-315, G-316); supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #11, #36, #37), T-803
**Affects:** `main/remote/remote-host.ts` (`prompt`, `interrupt`), `main/backends/types.ts` (`interrupt`), `renderer-mobile/screens/SessionScreen.tsx`

---

## 2026-10-29 — A push for every Finished and Needs you, except to a phone that is looking

**Decision:** Every Finished and every Needs you of every session but the Manager sends a push to each phone that turned notifications on, whether or not the builder is at the desk, except to a phone that has the app open and connected at that moment (an authenticated socket heard from in the last 20 s). Title `<name> · Finished` or `<name> · Needs you`, body the session's one line (at most 180 characters). One tag and Topic per session, so a newer push replaces the older one; the Home Screen badge is the number of Needs-you sessions. A restated dialog sends nothing. Urgency high, TTL 1 hour.

**Why:** The builder chose "every time". A phone with the app open shows the change itself. 20 s and not the 45 s heartbeat, because a locked phone's half-open socket would otherwise hold its pushes back.

**Alternatives considered:** a push only when the desktop is idle or locked (not chosen).

**Consequences:** Nothing is pushed when a Needs you clears; the badge is corrected by the next push or when the app opens. A subscription the push service says is gone (404/410) is deleted; any other failure is the phone's `lastPushError` until a push works.

**Source:** builder, 2026-10-29 ideation (G-313); supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #8, #9, #42, #44, #45, #48), T-810
**Affects:** `main/remote/ws-server.ts` (`LOOKING_MS`, the push trigger), `main/remote/push.ts`, `renderer-mobile/sw.ts`, `renderer-mobile/push.ts`

---

## 2026-10-29 — Multi-Code runs `tailscale serve` only on the builder's button, and never removes it

**Decision:** The only thing in Multi-Code that changes Tailscale is the Phone panel's "Set up HTTPS". It shows `tailscale serve --bg --https=443 http://127.0.0.1:6768` first, and on a second press checks again that nothing serves port 443 and runs it. If 443 already serves anything else (another port or host, Funnel, an extra mount), the panel says so and changes nothing. Multi-Code never removes the serve, even with the phone link off; the panel shows how (`tailscale serve --https=443 off`). Everything else only reads: `tailscale status --json`, `tailscale serve status --json`.

**Why:** The serve config is the builder's Tailscale configuration, and the serve command replaces whatever is mounted at `/` without asking. Funnel would make Multi-Code public.

**Consequences:** A writer racing the button in the same milliseconds isn't guarded (the CLI has no conditional write). With the phone link off the serve answers 502. Tests and the harness inject a checker and never run the CLI; a dev build reads its checks from `MULTICODE_DEV_REMOTE_CHECKS`. A serve set up for a dev build's port shows as a conflict to the release on 6768 until the builder removes it.

**Source:** supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #3, #16, #17, #19), T-805, T-812
**Affects:** `main/remote/tailscale.ts`, `main/remote/dev-overrides.ts`, `main/ipc-handlers.ts` (`remote-setup-https`), `renderer/components/PhoneSection.tsx`

---

## 2026-10-29 — The phone server listens on 127.0.0.1

**Decision:** The phone link's server (port 6768) binds to 127.0.0.1. The tailnet reaches it only through `tailscale serve`, which proxies `https://<machine>.<tailnet>.ts.net` to it. The pairing offer carries that HTTPS origin and nothing else, and no offer is made unless the HTTPS check is ready.

**Why:** Only `tailscale serve` should reach it. Listening on every interface put the phone's socket on the home LAN and on any network the Mac joins, and an `https://` page can't open a `ws://` LAN socket anyway.

**Consequences:** The phone no longer works on the home WiFi without Tailscale. The NaCl seal and per-phone tokens stay inside TLS.

**Source:** supervisor calls, mobile-v2 (`.omt/mobile-v2-decisions.md` #1, #2), T-805
**Affects:** `main/remote/ws-server.ts` (`start`, `createPairingOffer`)

---

## 2026-10-29 — The phone app is a PWA served by `tailscale serve`, with Web Push from the Mac

**Decision:** The phone client is a web app on the iPhone's Home Screen, served by Multi-Code at `https://<machine>.<tailnet>.ts.net` through `tailscale serve`, which supplies the certificate. Notifications are Web Push messages the Mac sends itself (VAPID keys in `userData/remote-push.json`, encrypted to each phone) straight to Apple's push service. No native app, no relay or cloud service of ours, no path to the Mac without Tailscale. The tailnet's HTTPS Certificates are enabled for it. Protocol v3; phones paired with v1 are not migrated and pair again once.

**Why:** v1 stopped being used: its saved `http://<ip>:6768` address couldn't load while Tailscale was stopped, and an iPhone web app on plain `http://` can never receive a push. HTTPS gives the app a stable origin, a service worker that opens it offline, and Web Push, with no Apple developer account. The builder accepted that the machine name goes into the public Certificate Transparency logs, for good; only tailnet devices can reach it.

**Alternatives considered:** a native iOS app (answers from the lock screen, Live Activities): not chosen, both are given up.

**Consequences:** The iOS-only parts (Home Screen, keyboard, push) are checked on the builder's iPhone, since there is no simulator here (G-319). A Home Screen app may not share Safari's storage (G-306), hence the paste hand-off above.

**Source:** builder, 2026-10-29 ideation (`docs/timeline/2026-10-29_mobile-v2-ideation.md`, G-311, G-312); research `docs/timeline/2026-10-13_mobile-v2-research.md`
**Affects:** `main/remote/ws-server.ts`, `main/remote/tailscale.ts`, `main/remote/push.ts`, `renderer-mobile/`, `shared/remote-protocol.ts`

---

## 2026-10-28 — A drop takes at most 10 files and 1 GB, and no folders

**Decision:** One drop copies at most 10 files and at most 1 GB (1,000,000,000 bytes, as Finder counts) in total. Folders are not accepted. Past either limit, or with a folder in it, the whole drop is refused: nothing is copied, and the message says to place the files in Finder, naming the default folder when there is one. The main process enforces the same limits on its own.

**Why:** Asked by the builder after the first real Finder test. A big or unusual drop is better done in Finder, where progress and conflicts are visible; the builder never drops folders. Refusing the whole drop avoids a half-placed batch the builder would have to sort out.

**Source:** 2026-10-28, builder's Finder test of the file-drop epic (PRD v1.2, Story 6).
**Affects:** the drop flow and its message; the copy IPC; folder copying is removed from the copy engine.

---

## 2026-10-28 — A file dropped on Multi-Code is copied into the project, and nothing more

**Decision:** A file (or folder) dragged from Finder onto any part of the window is copied into the selected session's project, to that project's default folder or to a folder picked for this drop only. Multi-Code never types into the session afterwards; the builder tells the session, as today. v1 takes Finder drags only, and every file type.

**Why:** The builder's current way is "Go to Code Base", then a drag inside VS Code. Placing the file is the whole job. Writing into the session would tie the feature to the session's state, and a write into a session waiting on a dialog can answer it. Copying does not look at the file type, so a type list would only be extra work.

**Source:** 2026-10-28 file-drop ideation.
**Affects:** a drop handler in the renderer; a copy IPC in main; the preload (`webUtils.getPathForFile`).

---

## 2026-10-28 — Each project has its own default drop folder, which the builder picks

**Decision:** The default drop folder is per project, keyed by the project directory (cwd), so two contacts on one project share it. The first drop in a project says there is no default folder yet and opens a folder picker; the folder picked becomes the default, and the files go there. Every later drop confirms the folder. "Choose another folder" applies to that drop only; "Change default path" changes the project's default. Multi-Code finds no folder by itself, and nothing depends on OMT.

**Why:** Project layouts differ, so one global path would put files in the wrong place. The builder knows where a project's files belong; the OMT input folder is only one example of a folder they pick. (A look-up order from OMT folders was recorded first and corrected by the builder in the same session.)

**Source:** 2026-10-28 file-drop ideation.
**Affects:** a per-project folder map in the persisted settings; the drop confirmation.

---

## 2026-10-27 — Multi-Code moves an OpenCode terminal's view with keys it binds there

**Decision:** To show a finished turn's conclusion from its first line in OpenCode, Multi-Code binds one more key each to OpenCode's own `session.last` and `session.message.previous`, only in the terminals it starts (`OPENCODE_CLI_CONFIG_CONTENT`, after the builder's own keys for those commands), and sends those keys itself. The keys are Cmd+Ctrl+Option+Shift+F11/F12, which no keyboard can send into Multi-Code's terminal. They go through their own IPC, not as input: the run state, the secretary's event and the phone's badge stay as they are. The TUI plugin stays report-only.

**Why:** OpenCode draws on the alternate screen and scrolls itself, so the terminal can't be scrolled the way Claude's classic renderer is. Its "previous message" command, pressed at the bottom, puts the last message with text (the conclusion) at the top. Multi-Code already passes a per-process key setting there (Ctrl+Z off).

**Alternatives considered:** the TUI plugin runs the commands itself (`ctx.keymap.dispatch`): no writes to the terminal, but the plugin would navigate, against its report-only rule.

**Consequences:** before pressing anything Multi-Code reads OpenCode's screen: a conclusion already on screen, or "Jump to latest ↓" (the builder scrolled up during the turn) on a terminal shown as the turn ended, means no keys. A look that finds no conclusion afterwards goes back to the bottom. A turn ending moves nothing unless it is the contact's own session and that session is on screen: OpenCode's finish names its session, so a background tab finishing, or the terminal on a subagent's session, one another contact holds, or home, gets no keys. A jump still waiting for the screen stops when the builder presses a key, clicks or scrolls in the terminal, or the next turn starts; mouse motion, focus reports and xterm's replies to OpenCode's queries don't stop it. Measured on 2.0.32 with an isolated service: shown, out of sight, the turn after a jump, a short answer and a mid-turn PageUp all behaved as above.

**Source:** builder, 2026-10-27, in session (option A over B)
**Affects:** `shared/replyStart.ts`, `backends/opencodePlugin.ts` (TUI settings), `process-manager.ts` (`sendViewKey`), `renderer/components/TerminalView.tsx`

---

## 2026-10-23 — A finished turn lands on its conclusion; Claude needs its classic renderer

**Decision:** When a turn finishes, its terminal shows the conclusion (the first thing the agent said after its last tool call) from its first line, and the steps stay above it for the builder to scroll to. Shown and at the bottom: at once. Out of sight: once it shows. Scrolled up by the builder: not at all. For Claude Code this works only with its classic renderer (`"tui": "default"`), which the builder sets in their own settings; Multi-Code doesn't set it.

**Why:** Coming back at the chime, the builder scrolled up by hand through hundreds of tool calls to find where the reply began. Claude's fullscreen renderer is the alternate screen and has no command to show a message; its `/focus` hides the steps, which the builder doesn't want.

**Alternatives considered:** a reader overlay built from the transcript (the steps folded away); keeping fullscreen and driving Claude's scroll with wheel input read back from the screen (writes into the session, and a miss when Markdown is drawn differently).

**Consequences:** classic mode flickers. Terminals keep 5,000 lines of scrollback. A jump parks the screen; a message sent from the compose box, the phone or the manager doesn't move it, so a turn ending with the screen still parked jumps again, and the compose box goes to the bottom on send as typing does.

**Source:** builder, 2026-10-23, in session
**Affects:** `shared/replyStart.ts`, `renderer/components/TerminalView.tsx`, `renderer/components/ComposeBox.tsx`, `main/ipc-handlers.ts` (`read-reply-conclusion`)

---

## 2026-10-20 — OpenCode's tabs stay on inside Multi-Code

**Decision:** Multi-Code no longer passes `tabs.mode: "off"` to the OpenCode terminals it starts. Tabs follow the builder's own `cli.json`, or OpenCode's default (`auto`, which is on outside Herdr), as in any terminal. The rest of the 2026-10-16 decision stands; Ctrl+Z stays off.

**Why:** Trying the merged build, the builder missed OpenCode 2's tabs. Multi-Code is an enhanced terminal for the CLIs, so OpenCode should look in it as it does in a terminal. Following the shown session already works with tabs: a tab switch is a route change the TUI plugin reports, and a root nobody holds becomes the contact's.

**Alternatives considered:** keep tabs off (the 2026-10-16 reasons: the sidebar lists sessions, OpenCode's own Herdr precedent). `tabs.scope` has only `cwd` and `global`, so no setting keeps one terminal's tabs to itself.

**Consequences:** measured live on the isolated setup, 2026-10-20. Tabs are shared per directory and live (`tui/tabs.json`): two OpenCode contacts on one project see each other's sessions as tabs, and opening the other's tab shows that session in both terminals. Multi-Code then keeps each contact's own session, but both contacts alert for the shared one. The builder's contacts have no two OpenCode contacts in one directory. Switching tabs works with the mouse; `ctrl+tab` / `ctrl+shift+tab` do nothing in Multi-Code's terminal, which can't send them (xterm.js 5.5, no kitty keyboard protocol).

**Source:** builder, 2026-10-20, in session; docs/specs/opencode-v2/test-plan.md row 1.8
**Affects:** `backends/opencodePlugin.ts` (TUI settings), docs/specs/opencode-v2/prd.md Story 1, CLAUDE.md

---

## 2026-10-20 — OpenCode gets the builder's login-shell environment

**Decision:** Multi-Code reads the builder's login-shell environment once per run (`$SHELL -l -i`, about 1.4 s, cached) and gives it to every OpenCode terminal it starts. When no shared OpenCode service is running, Multi-Code starts it first (`opencode service start`) with that environment minus Multi-Code's own variables (`MULTICODE_*`, `OPENCODE_CLI_CONFIG_CONTENT`), then starts the terminal. Claude's spawns are unchanged.

**Why:** OpenCode 2's shared service keeps the environment of whoever starts it, for every client. Multi-Code opened from the Dock has a bare PATH without nvm, so a service it started couldn't run the builder's `npx`-launched MCP server (`documonster`) in any OpenCode window, VS Code and terminals included, until the service restarted. A service started this way matches one started from a terminal; VS Code resolves the shell environment the same way. The spike also showed that a service started by a Multi-Code terminal carries `MULTICODE_*` into the shells of every client's subagents.

**Alternatives considered:** keep Multi-Code's own environment (no shell rc run, but the MCP failure above).

**Consequences:** if the service dies while a Multi-Code terminal is attached, that terminal restarts it within about 5.5 s with its own environment (OpenCode's behaviour), which is the login-shell one plus Multi-Code's variables. Those are inert outside Multi-Code. The agent's shell in a Multi-Code contact's root session sees `MULTICODE_*`, as a Claude contact's Bash does.

**Source:** builder, 2026-10-20, in session; docs/timeline/2026-10-20_opencode-v2-spike.md, G-604/G-605
**Affects:** `backends/opencode.ts` spawn, docs/specs/opencode-v2/prd.md Stories 1 and 10

---

## 2026-10-20 — A stopped OpenCode contact stays silent

**Decision:** When an OpenCode contact is stopped while its turn still runs in the shared service, Multi-Code raises nothing for that session: no Finished, no Needs-you, no red badge, nothing on the phone or to the secretary. The next start reopens the session, with the result in it.

**Why:** Simplest of the two; alert tracking stays tied to the contact's terminal, as it is for Claude.

**Alternatives considered:** keep alerting for a stopped contact's session (about half a day more: alert state would have to outlive the terminal process).

**Source:** builder, 2026-10-20, in session
**Affects:** docs/specs/opencode-v2/prd.md Story 11; the OpenCode attention logic

---

## 2026-10-16 — OpenCode 2 runs the way its VS Code extension runs it

**Decision:** Multi-Code starts OpenCode 2 as OpenCode's own VS Code extension does: plain `opencode` in a terminal, attached to the user's shared background service. It adds only `--session ses_<id>` (an id Multi-Code picks) and per-process TUI settings through `OPENCODE_CLI_CONFIG_CONTENT`: tabs off, and a report-only TUI plugin that reports which session the TUI is showing. Multi-Code puts nothing into the server: no server plugin, no `OPENCODE_CONFIG_CONTENT`. It reads state from the service's event stream (`GET /api/event`, found through `~/.local/state/opencode/service.json`) and answers permission and question dialogs from the phone and the secretary through the service's API, not keystrokes. Stopping a contact closes its TUI only; a running turn finishes in the service, as it does when a VS Code terminal closes.

**Why:** The builder sees Multi-Code as an enhanced terminal for the CLIs, so OpenCode should behave in it as in any terminal. A plugin in a TUI's env would leak into the shared service whenever that TUI is the one to start it, because the service inherits its starter's whole environment. Tabs are off following OpenCode's own precedent for hosts that manage several terminals (`tabs.mode: auto` turns them off inside Herdr), and because Multi-Code's sidebar already lists the sessions. An API answer names its request by id, so it cannot land in the wrong dialog, which a keystroke can.

**Alternatives considered:** a private `--standalone` server per contact with the ported plugin (closest to V1, but N servers on one database, keystroke answers and no API); one Multi-Code-owned `opencode serve` with every TUI on `--server` (an extra process whose lifetime and environment Multi-Code must manage).

**Consequences:** sessions from VS Code and from Multi-Code share one pool, and `/open` shows each other's. An OpenCode upgrade replaces the service, interrupting running turns, which the new service resumes. A permission left unanswered for 60 minutes gets its turn interrupted (`inactivity`). CLAUDE.md's report-only rule gains one exception when this is built: answering a dialog through the CLI's own API, as the builder would by keypress.

**Source:** builder, 2026-10-16; docs/timeline/2026-10-16_backend-expansion-research.md ("process, session and tab model"); `sdks/vscode/src/extension.ts` in anomalyco/opencode v2.0.29
**Affects:** `backends/opencode*.ts` (spawn, state, transcript), `secretary/dialog.ts`, the phone answer path, CLAUDE.md "Architecture" and "Session monitoring".

---

## 2026-10-16 — OpenCode support moves to 2.x only

**Decision:** Multi-Code supports OpenCode 2.x and drops 1.x. No dual-version support.

**Why:** OpenCode 2 changes every surface Multi-Code uses: the plugin API, event payloads, the database tables, and the TUI's dialogs. Supporting both was feasible for about two more days of work, but every later OpenCode TUI change would then need measuring twice. OpenCode 1.x is at its end: 1.19.0 (2026-10-11) mainly adds the upgrade path to 2, and the two versions cannot be installed side by side. The builder chose one version over a transition window.

**Source:** builder, 2026-10-16; comparison of OpenCode v1.19.0 and v2.0.29 in docs/timeline/2026-10-16_backend-expansion-research.md
**Affects:** `workspace/app/src/main/backends/opencode*.ts`, `secretary/dialog.ts`, the OpenCode quick actions; every OpenCode user of Multi-Code must upgrade to 2.x.

---

## 2026-10-10 — A wider choice is confirmed with a bare yes before the secretary presses it

**Decision:** When the reply interpreter decides the builder wants "don't ask again" on a permission, or "accept edits without asking" on a plan, the secretary presses nothing. It asks a fixed question naming that exact choice, and presses only if the very next reply is a bare yes ("是", "对", "yes", punctuation aside). Any other reply is read afresh. The model never picks keys: it names an effect or option numbers, and `secretary/dialog.ts` turns them into the key sequences measured on the CLI.

**Why:** Four rounds of cross-model review on 2026-10-10 found a way past each version of a check on the builder's own words: keywords ("automation" matched "auto"), then negation lists ("do not use auto mode", curly apostrophes), then a yes followed by a correction ("Yes, only this once"). Widening a permission is the one mistake that outlives the dialog, so it costs one extra "是".

**Source:** docs/timeline/2026-10-10_reply-key-flows-spike.md; review notes in the T-509 entry of docs/specs/voice-secretary/kanban.md
**Affects:** PRD Story 6 (v1.8); `secretary/dialog.ts` (`checkChoice`, `isPlainYes`), `secretary/index.ts` (`reply`).

---

## 2026-10-09 — The shown session's secretary speaks on its own, and briefs are kept

**Decision:** With Secretary Mode on, a new event on the session on screen opens its card and plays the brief without a click. Every other session still waits for its red-dot click. A brief is no longer dropped when its event clears (the builder typed or answered); it stays, marked handled, and the session header's Secretary button brings it back for reading and replay. Briefs are written to ASD-STE100 Simplified Technical English's rules at about 80% strictness.

**Why:** After a day of use, the builder found the session they were watching never briefed them (any key press cleared its red dot, and only a red-dot click opened a card), and a brief they had heard was gone the moment they typed. Limiting unasked speech to the shown session keeps the original point of the pull model: two secretaries never talk at once.

**Supersedes:** part of 2026-10-07, "speaks only when clicked": that still holds for every session except the one on screen.
**Source:** docs/timeline/2026-10-09_secretary-first-day.md
**Affects:** PRD Stories 2, 3 and 4 (v1.7); `secretary/index.ts` (keeps briefs), `App.tsx` and `secretaryBrief.ts` (when a card opens), the brief prompt (v9).

---

## 2026-10-08 — The speech server detects the brief's language itself

**Decision:** The secretary's speech request no longer sends `language`; Qwen3-TTS uses its default, `Auto`, and detects the language from the text. The brief writer still chooses the brief's language (it follows the builder's latest message), and that choice still picks the tone instruction sent with the text.

**Why:** Chinese briefs keep English technical terms ("eat-what 那边……", PR, NPM), and the builder prefers the engine to judge mixed text itself rather than be forced into one language. Kept after the builder listened to 11 real briefs spoken both ways; revisit if a brief is misread.

**Source:** builder, 2026-10-08, in session.
**Affects:** `workspace/app/src/main/secretary/speech.ts`; `docs/specs/voice-secretary/prd.md` Story 4 (v1.4).

---

## 2026-10-07 — Attachments only when the brief can't carry it

**Decision:** Refines "The secretary's card shows originals" below. The secretary attaches original material only when words can't make it clear, or when the builder needs the exact detail to decide. When the brief alone gets it across, the card has the brief and nothing else. Whatever is attached is still an original, never rewritten.

**Why:** The builder doesn't want detail they don't need: if the spoken brief already gets the point across, leave the rest out.

**Source:** builder, 2026-10-07, reviewing `docs/specs/voice-secretary/prd.md` (Story 5).
**Affects:** Secretary card content.

---

## 2026-10-07 — The secretary's voice runs on a GPU server, deployed only from official components

**Decision:** Qwen3-TTS-12Hz-1.7B-CustomVoice (voice Serena) runs on an EC2 GPU instance, served by vLLM-Omni's published image with its Qwen3-TTS launch command, behind Caddy at `https://tts.example.com`. It does not run on the user's Mac. The POC lives in the builder's personal AWS account; moving to the company account swaps Caddy for ALB plus ACM and leaves the model server unchanged.

**Why:** Generating locally peaks at 6–7 GB of memory, which no user can be asked to spare. Alibaba Cloud's hosted Qwen API and fal.ai were rejected: the builder doesn't want Alibaba Cloud, and fal.ai would be a different setup from the eventual company deployment. A hand-written Python wrapper was replaced by vLLM-Omni because the builder requires the vendor-recommended deployment, not a shortcut.

**Source:** docs/timeline/2026-10-07_voice-engine-hosting.md
**Affects:** How Multi-Code produces audio for a brief (an HTTPS call with a bearer key); `docs/specs/voice-secretary/gaps.md` G-003 (company code in a personal account).

---

## 2026-10-07 — The voice secretary is per-session and speaks only when clicked

**Decision:** Every session has its own secretary; there is no single secretary watching all sessions. A secretary speaks only when the builder clicks its red-dot contact with Secretary Mode on, never on its own. It briefs at the moments the CLI answers the builder (turn finished, needs-you), never mid-turn.

**Why:** The builder hears the chime, walks over, and chooses which session to hear, the same way they would tap a message notification on a phone. That makes queueing several talking secretaries unnecessary, and keeps the planned phone flow identical. A per-session secretary follows one session end to end, so it can say what was already tried. Auto-speaking and a single all-sessions secretary were both proposed by the interviewer and replaced by the builder.

**Source:** docs/timeline/2026-10-07_voice-secretary-ideation.md
**Affects:** Contact click behaviour while Secretary Mode is on; when briefs are prepared (at the event, so a click plays at once).

---

## 2026-10-07 — The secretary's card shows originals, and answers go through the secretary

**Decision:** Attachments on the secretary's card are chosen by the secretary but are always originals: the exact command, the question and its options, real code with flagged lines highlighted, reviewer comments verbatim. The builder answers in words in the card's own input box, and the secretary turns the answer into the dialog keystroke. The answer never goes into the terminal as text.

**Why:** The spoken brief simplifies, so the card is what the builder checks it against; if the secretary misreads a command, the original on the card shows it. A CLI dialog takes keystrokes, not words, and text written into a session sitting on a dialog has been observed to select the wrong option.

**Source:** docs/timeline/2026-10-07_voice-secretary-ideation.md
**Affects:** Secretary card UI; how a needs-you answer reaches the session (not through the compose box).

---

## 2026-07-09 — Markdown View is a single-file reader, not a document manager

**Decision:** The "View" toolbox section shows one Markdown file at a time. Opening a new path replaces the current one — no tabs, no open-file list. Open-path state is per-instance and follows the selected instance.

**Why:** The core use is glancing at an `.md` an agent just generated, not curating a multi-doc workspace. The right column is narrow; tabs would crowd it against the compact layout. Per-instance state is mandatory because relative paths must resolve against each instance's own cwd — a global "current file" would resolve the wrong directory.

**Source:** 2026-07-09 markdown-view ideation.
**Affects:** View section UI; Toolbox state (a per-instance open-path map alongside `expandedByInstance`).

---

## 2026-07-09 — Markdown View renders `.md`/`.markdown` only

**Decision:** View renders only files with a `.md` or `.markdown` extension. Any other extension (`.txt`, `.json`, no extension, a directory) is refused with a plain inline error, not displayed. Files over ~2MB are also refused.

**Why:** The real trigger is always "an agent produced a Markdown file and returned its path". A plain-text branch (rendering `.txt` as text) was considered and cut — it's effort spent on a case that doesn't occur. The size cap prevents a large log accidentally opened as markdown from freezing the UI. Extension and size are checked in the main process (in the `read-file` handler) so illegal cases never reach the renderer.

**Source:** 2026-07-09 markdown-view ideation.
**Affects:** `read-file` IPC handler validation; View error states.

---

## 2026-07-09 — Markdown View includes math and Mermaid in MVP

**Decision:** MVP rendering is react-markdown + remark-gfm + remark-math + rehype-katex (math) + Mermaid (diagrams). A Mermaid block that fails to render degrades to a plain code block showing its raw definition, and must never crash the document. Raw HTML embedded in markdown is not executed (react-markdown stays on its safe default, no `rehype-raw`).

**Why:** Agent output frequently contains LaTeX math and Mermaid diagrams; rendering plain markdown without them would miss the builder's actual content. KaTeX is a cheap synchronous plugin pair; Mermaid is a heavier async runtime, hence the explicit failure-degradation rule. Disabling raw HTML keeps a markdown file from injecting scripts into the renderer.

**Source:** 2026-07-09 markdown-view ideation.
**Affects:** renderer dependencies (adds react-markdown, remark-gfm, remark-math, rehype-katex, katex, mermaid); View rendering component.
