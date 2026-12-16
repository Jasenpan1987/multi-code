import type { PromptDetail } from "../remote/promptExtract";
import type { TranscriptEntry } from "../../shared/remote-protocol";
import type { AlertsDegradedReason, ContextUsage } from "../../shared/types";

export type { AlertsDegradedReason, BackendAvailability } from "../../shared/types";

export type BackendName = "claude" | "opencode";

export interface SpawnConfig {
  command: string;
  args: string[];
  env: Record<string, string>;
  // The session this spawn opens, when the backend knows it before the process
  // starts: the one it resumes, or one it named itself. Absent for Claude's
  // `--continue`.
  sessionId?: string;
  // Set when the backend won't start this CLI (OpenCode 1.x): one line for the
  // contact's page saying why and what to do. Nothing is spawned.
  refusal?: string;
}

/**
 * A dialog a backend answers through the CLI's own API rather than keystrokes
 * (OpenCode 2: docs/timeline/2026-10-20_opencode-v2-source-reading.md, "Answering
 * dialogs through the API"). `requestId` is the permission request's or the form's
 * id; `sessionId` the session that asked, a subagent's included.
 */
export interface DialogRef {
  kind: "permission" | "form";
  sessionId: string;
  requestId: string;
}

// What to answer a DialogRef with. A form's answer maps field keys (`q0`, …) to the
// picked option's label, a typed text, or a list for multi-select.
export type DialogAnswer =
  | { kind: "permission"; decision: "once" | "always" | "reject"; message?: string }
  | { kind: "form"; answer: Record<string, string | string[]> };

// `gone`: the dialog was already answered or no longer exists, so nothing was
// answered. `failed`: the CLI couldn't be reached or refused the answer.
export type AnswerResult = { ok: true } | { ok: false; reason: "gone" | "failed" };

/**
 * Which conversation a spawn opens.
 *
 *   - "own": the contact's own session, by id. Resumed while its transcript exists;
 *     once it is gone (or was never written, as when nobody typed in it) a fresh
 *     session starts instead, under that id where the backend allows it.
 *   - "fresh": a new, empty session.
 *   - "latest": the directory's most recent session (Claude's `--continue`;
 *     OpenCode's newest root session, named by id), for a contact with no session
 *     of its own on record, as every contact had before contacts.json kept one.
 *     `isClaimed` says whether another contact holds a session. A backend that
 *     picks the session itself (OpenCode, by id) asks it about the one it picks,
 *     when it picks it, and takes a fresh one when that is held: the newest may
 *     have changed since process-manager looked, or it looked in another database
 *     (OpenCode's paths come from the login shell, read by the spawn).
 *
 * Without "own", two contacts on one project both open the directory's most recent
 * session after every restart, and then share it.
 */
export type SessionStart =
  | { kind: "own"; sessionId: string }
  | { kind: "fresh" }
  | { kind: "latest"; isClaimed?: (sessionId: string) => boolean }
  // A new session that starts as a copy of `fromSessionId`'s conversation, for a CLI
  // that forks at launch (Claude Code). One that forks through an API (OpenCode)
  // gets the copy's id from forkSession and starts it as "own".
  | { kind: "fork"; fromSessionId: string };

/**
 * Extra spawn wiring: each backend's alert wiring, `settingsPath` for Claude and
 * `opencodePlugin` for OpenCode.
 */
export interface SpawnOptions {
  // Path to a JSON settings file in `--settings` form, carrying the attention-alert
  // hooks only. Additive to the user's own settings, and holds no permission rules;
  // see alert-server/config.ts.
  settingsPath?: string;
  // OpenCode's alert wiring: the directory of Multi-Code's TUI plugin, named in the
  // TUI's OPENCODE_CLI_CONFIG_CONTENT, and the 0600 file it reads `/alert`'s
  // endpoint and token from. Both in userData; see backends/opencodePlugin.ts.
  opencodePlugin?: { pluginPath: string; targetPath: string };
}

/**
 * One hook delivery from a Claude instance, as the `/alert` endpoint received it.
 * The named fields are the ones attention logic keys on, lifted from the CLI's hook
 * stdin (field names measured on CLI 2.1.291, see
 * docs/timeline/2026-10-06_attention-alerts-investigation.md, "Hook spike");
 * `payload` keeps the whole delivery for anything else, such as `Stop`'s
 * `background_tasks`.
 *
 * `instanceId` comes from the hook command's `X-Multicode-Instance` header, not from
 * the payload: the CLI knows nothing about Multi-Code's instances. A delivery for an
 * id no instance has is the receiver's to drop.
 */
export interface AlertDelivery {
  instanceId: string;
  // The `X-Multicode-Spawn` header: which spawn of the instance sent it.
  spawnId?: string;
  // `hook_event_name`: "Stop", "PermissionRequest", "UserPromptSubmit", …
  event: string;
  sessionId?: string;
  toolName?: string;
  toolInput?: unknown;
  // Present on PreToolUse/PostToolUse; PermissionRequest carries none.
  toolUseId?: string;
  // Set only on deliveries from inside a subagent.
  agentId?: string;
  payload: Record<string, unknown>;
}

/**
 * The tool call a dialog is asking about, exactly as the agent reported it: for a
 * Bash permission, `toolInput` holds the command itself. Kept apart from
 * PromptDetail on purpose: PromptDetail is what a paired phone is sent, and the
 * raw input (a whole script, a file's new contents) is for the secretary in main
 * only.
 */
export interface PromptToolCall {
  toolName: string;
  toolInput: unknown;
  // Present when the backend answers this dialog through its API; the answer paths
  // then use it instead of keystrokes.
  dialog?: DialogRef;
}

/**
 * One message of a session as the search box reads it (epic session-search,
 * `Backend.readMessagesFrom`): a prompt the builder typed, or a reply of the agent.
 */
export interface SessionMessage {
  who: "you" | "agent";
  text: string;
  // When it was written, ms since epoch, when the record says.
  at?: number;
  // Where it is in the session's record, in the backend's own unit (Claude: the byte
  // offset of its row; OpenCode: its row's `seq`), for reading on from there.
  pos: number;
}

/** A read of a session's messages from a point (`Backend.readMessagesFrom`). */
export interface MessagesRead {
  // Where this read started. Every message the caller holds at or after it is
  // replaced by `messages`: 0 when the record was rewritten and is read whole again,
  // or the start of a row that may have grown since (OpenCode's reply being written).
  from: number;
  messages: SessionMessage[];
  // Where the next read starts.
  next: number;
}

/**
 * What the builder last said in a session and what happened since: the voice
 * secretary's material for a brief (`Backend.readBuilderTurn`).
 */
export interface BuilderTurn {
  // Absent when the session has no message the builder typed.
  builderLatestMessage?: string;
  // Up to three typed before it, oldest first.
  builderEarlierMessages: string[];
  // Everything after the latest message, or the whole session when there is none.
  turn: TranscriptEntry[];
}

/**
 * The end of a session as the phone reads it, turn by turn (`Backend.readRecentTurns`):
 * the entries oldest first, and whether the session has more before them.
 */
export interface RecentTurns {
  entries: TranscriptEntry[];
  hasEarlier: boolean;
}

/**
 * Activity callback. `detail` is populated only for the "prompt" event, and
 * only when the blocking tool_use could be decoded into a question plus
 * options — it's what lets a paired phone render real buttons instead of a
 * raw terminal. Backends that can't decode their prompts omit it. `toolCall`
 * comes with a "prompt" from a backend that knows which tool call raised it.
 */
export type ActivityCallback = (
  type: string,
  detail?: PromptDetail,
  toolCall?: PromptToolCall,
  // `prompt` only: a dialog reported before is the one blocking the contact again,
  // after the one shown closed or a turn ended around it (OpenCode, whose contact can
  // have several open). Everything follows it as the live dialog; nothing chimes,
  // vibrates or counts it a second time.
  restated?: boolean,
  // `waiting` only: the session whose turn ended, from a backend whose terminal can be
  // showing another of the contact's sessions meanwhile (OpenCode's tabs).
  endedSession?: string
) => void;

export interface HookAttention {
  handle(delivery: AlertDelivery): void;
  stop(): void;
  // Answer a dialog through the CLI's own API. Absent for a backend whose dialogs
  // are answered by keystrokes (Claude).
  answer?(ref: DialogRef, answer: DialogAnswer): Promise<AnswerResult>;
  // The session the terminal shows now, a subagent's included; undefined on a home
  // screen. Absent for a backend whose terminal shows only the contact's session
  // (Claude).
  shownSession?(): string | undefined;
  // The session the backend's interrupt keys (Backend.interrupt) would stop now, or
  // undefined when they would stop nothing: OpenCode's TUI interrupts only the
  // session it shows, and only while that one runs. Absent for a backend whose
  // terminal shows only the contact's session (Claude): its keys stop whatever runs.
  interruptTarget?(): string | undefined;
  // Whether the terminal shows a dialog now, by the agent's own record of it (Claude's
  // registry reads `waiting`, OpenCode holds an open request). Typing into a dialog
  // drops the secretary's needs-you event while the dialog stays open (an arrow key,
  // a half-typed answer), so that event alone can't say text would land in one.
  dialogOnScreen?(): boolean;
}

// What createHookAttention is told about the process it watches.
export interface AttentionContext {
  // The contact; its alert deliveries carry it as a header.
  instanceId: string;
  // The session the spawn opened, when the backend knew it up front.
  sessionId?: string;
  // The terminal now shows this session (OpenCode's TUI plugin reports it). The
  // caller claim-checks it and makes it the contact's own.
  onSessionShown(sessionId: string): void;
  // The terminal shows no session (true): OpenCode's home screen, after `/new` or
  // before a minted id's first prompt. The contact's session stays as it was (its
  // next start reopens it), but nothing on screen is that session's. False once it
  // shows a session again, any session, a subagent's included, and only after
  // onSessionShown for it when the contact takes it as its own.
  onHomeShown(home: boolean): void;
  // A turn is running with nothing waiting on the builder (true), or not (false).
  // Said on each change, for the contact list's avatar. Display only: the write
  // gate keeps its own state (run-state.ts).
  onWorking(working: boolean): void;
}

export interface SessionDiscovery {
  cancel(): void;
}

export interface Backend {
  readonly name: BackendName;

  /**
   * Whether this backend's instances keep a secretary event (their latest
   * Finished or Needs-you, see ProcessManager.onSecretaryEvent), which the voice
   * secretary briefs from `readBuilderTurn`. True for both today; OpenCode joined
   * in voice-secretary PRD v1.6.
   */
  readonly keepsSecretaryEvents: boolean;

  /**
   * Whether the backend picks the directory's newest session itself when it spawns
   * a "latest" start, checking its pick with the start's `isClaimed` (OpenCode: the
   * database it reads is named by the login-shell env the spawn resolves). Then
   * process-manager doesn't look first, and doesn't turn a held newest into
   * "fresh": its look could be in another database.
   */
  readonly picksLatestSession?: boolean;

  /**
   * Why a start in `cwd` can't launch anything, checked before `spawn`: its folder is
   * gone, or the CLI isn't installed. One line for the contact's page, like a
   * refusal; null when it can start. Spawned anyway, the CLI would only exit at once,
   * and the contact would show running for an instant and then no reason (rough-edges
   * QA, Bug 2). Optional.
   */
  startProblem?(cwd: string): string | null;

  /**
   * Build the command line for a new instance. `opts` carries the alert wiring; a
   * backend ignores the fields that aren't its own. `session` picks the conversation; "latest" when absent.
   */
  spawn(cwd: string, opts?: SpawnOptions, session?: SessionStart): SpawnConfig;

  /**
   * How to start a fork of `sessionId` (epic duplicate-options): what to pass to
   * `spawn` for a new session that begins with that session's conversation. The
   * original is left as it is. Rejects with a message for the builder when it
   * can't. Only run when the builder picks Fork.
   */
  forkSession(cwd: string, sessionId: string): Promise<SessionStart>;

  /**
   * Start preparing, in the background, what this backend's first spawn will need,
   * so `spawn` (which is synchronous) doesn't wait for it. Called when contacts of
   * this backend are loaded. Optional: OpenCode reads the builder's login-shell
   * environment here (backends/opencodeShellEnv.ts). Resolves once it is ready, for
   * the restore at launch, which starts sessions without the builder waiting on it;
   * never rejects. Each call shares the one preparation.
   */
  warm?(): Promise<void> | void;

  /**
   * Begin trying to discover the sessionId for an instance running in `cwd`.
   * Calls `onFound` once when the sessionId is determined; never calls it
   * if the agent never registers a session within a reasonable window.
   * The returned handle can be used to cancel discovery early.
   *
   * `isClaimed` lets the caller veto a candidate sessionId that another
   * instance has already latched onto — important when two instances run
   * in the same cwd, because the most-recent jsonl would otherwise be
   * picked by both.
   */
  discoverSessionId(
    cwd: string,
    onFound: (sessionId: string) => void,
    isClaimed?: (sessionId: string) => boolean
  ): SessionDiscovery;

  /**
   * The activity events:
   *   - "waiting": the agent finished and is waiting for a new message.
   *   - "prompt": the agent is blocked on a human decision (permission box,
   *     AskUserQuestion, plan approval, an MCP input request). Carries a
   *     PromptDetail second argument when the question and its options could be
   *     decoded.
   *   - "prompt-cleared": a previously reported prompt was answered (on either
   *     the desktop or a paired phone).
   *
   * The agent reports its own state: Claude through the hooks Multi-Code passes at
   * spawn, delivered to the `/alert` endpoint and routed here by instance; OpenCode
   * through its shared service's event stream, with Multi-Code's TUI plugin naming
   * the session the terminal shows (also through `/alert`). Per process, not per
   * session, so it survives `/clear` and `/new`. `pid` is the pty child's, which
   * Claude keys its own registry on.
   * `onHooksHealth(false, reason)` says alerts can't work for this process (the
   * hooks or plugin don't seem to run, or OpenCode's service can't be reached),
   * `true` that they work again (PRD Story 6).
   */
  createHookAttention(
    pid: number,
    onActivity: ActivityCallback,
    onHooksHealth: (ok: boolean, reason?: AlertsDegradedReason) => void,
    context: AttentionContext
  ): HookAttention;

  /**
   * The keys that stop a running turn the way the builder does at the desk, written
   * one at a time, `gapMs` apart (a paired phone's Stop, mobile-v2 Story 6). Only
   * while a turn runs and no dialog is open: on a dialog the same Esc answers it.
   * Per backend because the CLIs differ: Claude stops on one Esc, OpenCode 2 on a
   * second Esc within 5 s of the first.
   */
  readonly interrupt: { keys: readonly string[]; gapMs: number };

  /**
   * The session's last `turns` turns (at least one) for the phone's chat view, and
   * whether earlier ones exist. A turn starts at each message the builder typed, and
   * those are the only "user" entries here besides `local` ones: a command the CLI ran
   * itself (`/model`, an unknown `/token`), which starts no turn, with its output as a
   * `local` "assistant" entry. Rows the CLI adds to the conversation (reminders,
   * notifications) are left out. A backend that records no local commands
   * (OpenCode) has no `local` entries. Entries carry `id` and `at` from the record;
   * tool entries their `outcome`, and edits and writes the lines they added and
   * removed, wherever the CLI recorded them. At most RECENT_TURNS_ENTRY_CAP entries
   * (recentTurns.ts), the oldest turns dropped first.
   *
   * Called about once a second for every session a phone has open, so a read stops
   * as soon as it has the turns it needs. `{ entries: [], hasEarlier: false }` when the
   * session can't be read.
   */
  readRecentTurns(sessionId: string, turns: number): RecentTurns;

  /**
   * What the builder last typed in this session, up to three messages before it,
   * and everything since, for the voice secretary's brief. Only what the builder
   * typed counts as theirs, never text the CLI added to the conversation itself.
   * Null when the session can't be read.
   */
  readBuilderTurn(sessionId: string): Promise<BuilderTurn | null>;

  /**
   * The first message to the agent in this session, trimmed, for the sidebar row of a
   * contact still named after its folder (epic projects, Story B2). Only what the
   * builder typed counts, or (Claude) a command of theirs that prompted the agent;
   * never a command the CLI ran itself or text it added to the conversation.
   *
   * "" when the session has none yet (no prompt, or no record of the session at all);
   * null when it can't be read. Reads only as far as that message, never a whole
   * transcript.
   */
  readFirstMessage(sessionId: string): string | null;

  /**
   * The builder's prompts and the agent's replies in this session, from `from` (0:
   * the start) on, oldest first, for the search box (epic session-search). Only what
   * the builder typed and the agent's prose: never tool calls or their output, the
   * agent's thinking, the CLI's own commands and rows, or a subagent's conversation.
   * A read that starts again at 0 says so in `from`.
   *
   * `{ from, messages: [], next: from }` when nothing is new, also when the session
   * has no record yet; null when the record can't be read. Reads only what is new
   * since `from`. A first read of a long session must not hold the main process up
   * for long: Claude's yields between 1 MB chunks; OpenCode's is one query, since its
   * prompts and replies are small next to its tool output, which stays in SQLite
   * (2026-12-17, the builder's 38 sessions: no stall over 10 ms either way).
   */
  readMessagesFrom(sessionId: string, from: number): Promise<MessagesRead | null>;

  /**
   * How full this session's context window is, from the newest assistant turn.
   *
   * Returns null when the session has no assistant turn yet, or can't be read.
   * That is deliberately distinct from zero: a fresh session and an unreadable
   * one both have unknown usage, and showing "0" for either would read as "plenty
   * of room left" when we simply don't know.
   *
   * Both CLIs record per-turn usage and lifetime totals, and only the former
   * answers this question — the totals reach millions of tokens against a
   * 200k–1M window. Claude keeps it in the session JSONL's assistant records
   * (`message.usage`), OpenCode 2 in its `session_message` assistant rows
   * (`tokens`).
   *
   * `"compacted"` when the window was rebuilt from a summary after the newest turn
   * that reported, and the CLI recorded no figure for the new window: what was
   * shown before is stale, and nothing replaces it until the next turn. Unlike
   * null, the caller drops the figure it had.
   */
  readContextUsage(sessionId: string): ContextUsage | "compacted" | null;

  /**
   * The most recent session this CLI has recorded for `cwd`, from what is on
   * disk. Null when the directory has no history, or the store can't be read.
   *
   * Distinct from `discoverSessionId`, which finds the session of a *live*
   * process and is the only thing allowed to decide what an instance owns. This
   * one answers a different question — "what did this directory last work on" —
   * and is for read paths only: a stopped instance has no sessionId at all after
   * an app restart when contacts.json has no session for it.
   *
   * **Callers must not write the result into an instance's `sessionId`.**
   * `spawnProcess` treats an instance holding a session id as that session's
   * owner, so a stopped contact pre-filled from disk would veto discovery for a
   * *running* instance in the same directory — a shape this user already has, with
   * two contacts on the same repo.
   */
  findLatestSessionId(cwd: string): string | null;

  /**
   * The session a *running* process is working in right now, or null when it
   * can't be established.
   *
   * Distinct from `discoverSessionId`, which answers once at spawn and stops. A
   * session id is not stable for the life of a process: `/new` and `/clear` start
   * a fresh transcript under a new id, leaving the old file on disk and never
   * writing to it again (measured 2026-09-17). Everything that reads a session
   * goes through this id — context usage, `readTranscript`, and the completion
   * detector behind notifications and the write-safety gate — so an instance
   * holding a stale one goes quiet in three ways at once, and the visible symptom
   * is only that its context percentage stops moving.
   *
   * `pid` is the pty child's pid, which is what the CLI keys its own registry on.
   * `startedAt` is when the process started, for a backend with no registry to
   * tell a session it made from an older one in the same directory.
   * Return null rather than guessing: a wrong id here points every read at
   * another session's transcript.
   */
  findLiveSessionId(cwd: string, pid: number, startedAt: number): string | null;

  /**
   * The session this one process has on screen, by the process's own record only,
   * with no guess from the directory; null when that record can't be read. For
   * Duplicate → Fork, which copies what the terminal shows, as the CLI's own fork
   * would. Absent where the contact's session already follows the screen (OpenCode,
   * through its TUI plugin).
   */
  shownSessionId?(cwd: string, pid: number): string | null;

  buildResumeCommand(sessionId: string): string;
}
