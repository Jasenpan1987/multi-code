import type { RemoteStatus } from "./remote-protocol";
import type { OpencodeViewCommand } from "./replyStart";
import type { FoldState } from "./projectGroups";

export type BackendName = "claude" | "opencode";

export type ThemeName = "light" | "dark" | "sepia";

export interface AppSettings {
  theme: ThemeName;
  remoteEnabled: boolean;
  secretaryMode: boolean;
  speechServerUrl: string;
  // Project directory → its default drop folder. The drop flow reads one through
  // getDropFolder, which also says whether it still exists.
  dropFolders: Record<string, string>;
  // Where the New dialog's browser starts, as saved; read it through browseStart.
  lastPickedParent: string | null;
  // The sidebar's width in pixels, between SIDEBAR_MIN_WIDTH and SIDEBAR_MAX_WIDTH
  // (shared/sidebarWidth.ts); the default when never dragged.
  sidebarWidth: number;
}

// ---------------------------------------------------------------------------
// Secretary (epic voice-secretary)
// ---------------------------------------------------------------------------

// The language a brief is written and spoken in, named as the speech server
// takes it.
export type BriefLanguage = "Chinese" | "English";

// What the renderer learns about the secretary's settings. The speech key never
// leaves main: only whether one is saved.
export interface SecretarySettings {
  // As saved. The secretary is on only when `claudeFound` is true as well.
  secretaryMode: boolean;
  // Base address of the speech server; "" means none, and briefs are text only.
  speechServerUrl: string;
  hasSpeechKey: boolean;
  // Whether main found the `claude` CLI when it answered. Every brief runs it,
  // OpenCode sessions' too, so without it the secretary is off.
  claudeFound: boolean;
}

// What saving the server settings does to the saved key. "unchanged" is what an
// untouched key field sends, so leaving the field empty can never wipe the key;
// a "set" with a blank key counts as unchanged too.
export type SpeechKeyChange =
  | { kind: "unchanged" }
  | { kind: "set"; key: string }
  | { kind: "clear" };

// The Test button's one line: the step that failed and why ("address" covers no
// server set and an unusable address), or the round trip time.
export type SpeechTestResult =
  | { ok: true; ms: number }
  | { ok: false; step: "address" | "health" | "speech"; reason: string };

// One instance's latest brief, as main pushes it on `secretary-brief` (and returns
// from getSecretaryBriefs). Exists only while Secretary Mode is on. It goes away
// (null) when a newer event replaces it, the mode goes off or the instance is
// removed, not when its event clears: then it stays, `handled`, so the builder can
// still read and replay it.
//
// `seq` is the event's: ask for the audio with it, and treat a state with a new
// `seq` as a different brief. The text is there from "ready" on, while the audio
// may still be coming: "pending" until the speech server answers, then "ready"
// (fetch it with getSecretaryAudio) or "unavailable" with the reason (no server
// set, or it failed). The wav itself never rides this update.
//
// `handled`: the event has cleared (the builder typed in the session or answered
// the dialog, or the session exited). Work in flight still finishes.
//
// `replyable`: a Needs-you whose dialog the secretary can answer in words (T-509);
// the card offers its reply box until the brief is handled. `exchanges`: what the
// builder said on the card and what the secretary did, oldest first.
//
// `at`: when the event happened (ms), which orders the secretary bar's queue
// (shared/secretaryQueue.ts). `seen`: a Finished brief whose session was read since,
// at the desk, on a phone, or from the bar (epic secretary-bar, Story 4); it no
// longer waits for the builder. Never set on a Needs you: reading a session doesn't
// answer its dialog.
export type SecretaryBriefState = (
  | { seq: number; kind: SecretaryEventKind; status: "preparing" }
  | {
      seq: number;
      kind: SecretaryEventKind;
      status: "ready";
      text: string;
      language: BriefLanguage;
      audio: "pending" | "ready" | "unavailable";
      voiceReason?: string;
    }
  | { seq: number; kind: SecretaryEventKind; status: "failed"; reason: string }
) & {
  at: number;
  handled?: true;
  seen?: true;
  replyable?: true;
  exchanges?: SecretaryExchange[];
};

// One reply on a Needs-you card. `response` and `outcome` are absent while the
// secretary works on it. pressed: it answered the dialog; asked: it asked back;
// answered: it answered the builder's question; refused: it pressed nothing, and
// says why; failed: the reply couldn't be read.
export interface SecretaryExchange {
  reply: string;
  response?: string;
  outcome?: "pressed" | "asked" | "answered" | "refused" | "failed";
  // Main's reason when the reply couldn't be read, shown on hover like a brief's.
  detail?: string;
}

export type SecretaryEventKind = "finished" | "needs-you";

// Result of minting a pairing offer: the QR image the user scans, and the URL it
// encodes (`<origin>/#pair=<offer>`), shown instead when the image couldn't be made.
// `deviceId` is the paired-phones row the code made ("New device" until a phone uses it).
export interface RemotePairing {
  deviceId: string;
  webUrl: string;
  qrDataUrl: string | null;
}

// What the Phone section's "Set up HTTPS" did: the status after it, and why the serve
// command didn't run or didn't work, when it didn't.
export interface RemoteHttpsSetup {
  status: RemoteStatus;
  error?: string;
}

// What the Phone section's "Send test" did: the push went to the phone's push service,
// or why it didn't. The phone's `pushEnabled` and `lastPushError` follow in the next
// "remote-status" push, as for any push.
export type RemoteTestPush = { ok: true } | { ok: false; error: string };

// How full a session's context window is, read from the newest assistant turn in
// its transcript.
//
// `inputTokens` is the input side only — prompt plus cache reads and writes —
// because that is what occupies the window. Output tokens are excluded so the
// figure means the same thing on both backends. Note this is per-turn, not
// cumulative: both CLIs also record lifetime totals, and those run to millions
// against a 200k–1M window, so they say nothing about fullness.
export interface ContextUsage {
  inputTokens: number;
  // When that turn happened (ms since epoch), so the UI can tell a live figure
  // from one left over by a session that stopped days ago.
  updatedAt: number;
  // Model that produced the turn. The transcript never records the window size,
  // so a caller wanting a percentage has to map from this. Absent when the
  // transcript didn't name one, in which case there is no percentage to show.
  model?: string;
  // Total window this model has, in tokens, when the backend could establish it
  // from the user's own configuration.
  //
  // **Absent means "we don't know", and a caller must then show no percentage
  // rather than assume a default.** Neither CLI records the window size in its
  // transcript, so this is resolved from config that can be missing or stale —
  // and 45% shown for a session actually at 226% is worse than no percentage.
  contextWindow?: number;
}

// A note the builder left on a contact for themselves (epic session-notes): what
// to do next there. Only the builder writes and clears it. It never goes to the
// agent, the project or the phone.
export interface SessionNote {
  text: string;
  // When it was last saved.
  writtenAt: number;
}

// The longest note main keeps, in UTF-16 code units (what a textarea's maxLength
// counts).
export const NOTE_MAX_LENGTH = 2000;

export interface Instance {
  id: string;
  cwd: string;
  // The repository's main folder when `cwd` is a linked git worktree: the project
  // the sidebar groups it under (epic projects, PRD v1.3). Derived by main, never saved.
  projectCwd?: string;
  alias?: string;
  status: "running" | "stopped";
  startedAt: number;
  name: string;
  sessionId?: string;
  backend: BackendName;
  // Absent until the session has an assistant turn, or when its transcript
  // can't be read. The main process caches this: reading it touches a
  // multi-megabyte transcript, and listInstances() is called on every phone
  // broadcast.
  contextUsage?: ContextUsage;
  // Last time this instance reported activity — a turn ending, or blocking on a
  // prompt. Not every PTY repaint. Absent until the first one.
  lastActivityAt?: number;
  // Finer-grained than `status`, and only present while running: whether it is idle,
  // working, blocked on a decision, or still starting up.
  runState?: "starting" | "idle" | "busy" | "blocked";
  // A turn is running and nothing waits on the builder, from the agent's own
  // reports. Only while running; drives the avatar's animation. Not `runState`'s
  // `busy`, which any keystroke sets.
  working?: boolean;
  // Its hooks aren't reaching Multi-Code, so it raises no alerts. Shown as a bar on
  // its page. Only set while running.
  alertsDegraded?: boolean;
  // Why, when `alertsDegraded`: Claude's hooks, OpenCode's TUI plugin, or OpenCode's
  // background service.
  alertsDegradedReason?: AlertsDegradedReason;
  // Why the last start launched nothing (OpenCode 1.x), as one line for its page.
  // Cleared by the next start that runs.
  startError?: string;
  // The builder's note on this contact, until they click Got it.
  note?: SessionNote;
  // The first message the builder typed in its current session, one line, for a
  // sidebar row still named after its folder (epic projects). Absent when there is
  // none yet or it can't be read; never sent to the phone.
  firstMessage?: string;
  // When the builder last selected it (epoch ms), kept across restarts; absent
  // until the first time. Orders the search box's Recent list (epic session-search).
  lastSelectedAt?: number;
}

/** The newest message of one session every typed word is in (epic session-search). */
export interface SaidHit {
  instanceId: string;
  // "you": the builder's prompt; "agent": the agent's reply.
  who: "you" | "agent";
  // The message, cut around the match when it is long.
  text: string;
  at?: number;
  // How many other messages of the session match too.
  more: number;
}

/** What "Said in a session" gets from main (`searchSaid`). */
export interface SaidAnswer {
  hits: SaidHit[];
  // Each session's first prompt, by contact, once its record has been read.
  firstMessages: Record<string, string>;
  // Sessions whose record hasn't been read yet.
  reading: number;
}

export type AlertsDegradedReason = "hooks" | "plugin" | "service";

// Whether a backend's CLI can be started, and if not, why: not on PATH, or a
// version Multi-Code doesn't support (`version` as the CLI printed it).
export type BackendAvailability =
  | { ok: true }
  | { ok: false; reason: "missing" }
  | { ok: false; reason: "outdated"; version: string };

// The one command that upgrades an OpenCode 1.x install to 2.x (it replaces
// `~/.opencode/bin/opencode`). Named by the New Instance dialog and by a refused start.
export const OPENCODE_UPGRADE_COMMAND = "curl -fsSL https://opencode.ai/v2/install | bash";

export interface GitFileEntry {
  path: string;
  code: string;
  // Set only for a rename: where the file came from.
  oldPath?: string;
}

export type GitStatus =
  | { available: false }
  | {
      available: true;
      branch: string;
      untracked: number;
      unstaged: number;
      staged: number;
      ahead: number;
      behind: number;
      newFiles: GitFileEntry[];
      modifiedFiles: GitFileEntry[];
      stagedFiles: GitFileEntry[];
    };

// Diff view. Which comparison a Git-section row is asking about: a Modified row
// means working tree vs index, Staged means index vs HEAD, New has nothing to
// compare against and shows the whole file as added.
export type DiffSide = "unstaged" | "staged" | "untracked";

// `replace` is a deletion paired with the addition that took its place, so a
// changed line occupies one visual row with old text left and new text right.
// Unpaired lines stay `add` / `del`.
export type DiffLineKind = "context" | "add" | "del" | "replace";

export interface DiffRow {
  kind: DiffLineKind;
  // Line number in the old version; null for a pure addition.
  oldLine: number | null;
  // Line number in the new version; null for a pure deletion. This is the side
  // an @path:start-end reference is built from.
  newLine: number | null;
  oldText: string | null;
  newText: string | null;
}

export type FileDiffFailReason =
  | "binary"
  | "too-large"
  | "no-changes"
  | "not-found"
  | "failed";

export type FileDiff =
  | {
      ok: true;
      rows: DiffRow[];
      oldPath: string;
      newPath: string;
      // Human wording for the overlay header, e.g. "working tree vs index".
      comparison: string;
      // True when the row list was cut short at the display limit.
      truncated: boolean;
    }
  | { ok: false; reason: FileDiffFailReason; detail?: string };

// Compose box: a pasted clipboard image saved to a temp file. `path` is the
// temp file (referenced as `@<path>` on send + cleaned up on cancel); `dataUrl`
// is the same bytes as a data: URL for the chip thumbnail.
export interface SavedClipboardImage {
  path: string;
  dataUrl: string;
}

export type ReadFileError = "not-found" | "unsupported" | "too-large";

export type ReadFileResult =
  | { ok: true; path: string; content: string }
  | { ok: false; path: string; error: ReadFileError };

// ---------------------------------------------------------------------------
// New project (epic new-project)
// ---------------------------------------------------------------------------

// A path typed in the New Instance dialog, as main resolved it (`~` expanded,
// absolute) and what is there.
export interface TypedFolder {
  path: string;
  kind: "directory" | "file" | "missing";
}

// One subfolder in the New dialog's browser (epic projects). `changedAt` (ms since
// epoch) is the folder's own modification time. `isRepo`: a
// `.git` folder or file (a worktree) is there. `hasFolders`: it has folders inside
// other than hidden ones and node_modules. A folder that can't be read, or that
// macOS asks permission for (Desktop, Documents, Downloads, iCloud Drive, a volume),
// isn't looked into: it has its own time, isRepo false and hasFolders true, so a
// click goes in.
export interface FolderEntry {
  name: string;
  changedAt: number; // ms since epoch
  isRepo: boolean;
  hasFolders: boolean;
}

// A folder as the browser lists it: its subfolders (files, hidden folders,
// node_modules and the home folder's Library left out), or that it can't be read,
// or that there is no folder there.
// path: absolute, no trailing slash ("/" for the root). display: the same with the
// home folder written as "~" ("~", "~/code/work"). parent: absolute, null at "/".
export type FolderListing =
  | { kind: "ok"; path: string; display: string; parent: string | null; entries: FolderEntry[] }
  | { kind: "unreadable"; path: string; display: string; parent: string | null }
  | { kind: "missing"; path: string; display: string };

// git's latest progress line, and its percentage when the line has one.
export interface CloneProgress {
  line: string;
  percent: number | null;
}

// How a clone ended. `refused`: nothing was started and nothing made (a bad link or
// name, a missing "Clone into", a target already there, another clone running).
// `failed` and `cancelled`: `removed` says whether the folder this clone made at
// `path` is gone again. `output` is git's last lines; `hint` a pointer for a login
// problem.
export type CloneResult =
  | { kind: "done"; path: string }
  | { kind: "refused"; reason: string }
  | { kind: "failed"; path: string; removed: boolean; output: string; hint?: string }
  | { kind: "cancelled"; path: string; removed: boolean };

// ---------------------------------------------------------------------------
// File drop (epic file-drop)
// ---------------------------------------------------------------------------

// A project's default drop folder. `path` is null until the first drop sets one;
// `exists` is false once it has been deleted or moved. `display` is how the dialog
// shows it (`docs/sources/inbox/`, or `~/Downloads/` outside the project), made in
// main because the renderer has no home directory. Null with `path`.
export interface DropFolder {
  path: string | null;
  exists: boolean;
  display: string | null;
}

// One dropped path, for the drop's limits (shared/dropLimits.ts) and the dialog's
// title ("Put 2 files…") and list. lstat's: a link is not a folder, and its size is
// its own. A path that is gone counts as an empty file; its copy then reports it.
export interface DroppedItem {
  name: string;
  isDirectory: boolean;
  // Bytes.
  size: number;
}

// One dropped path's copy, in the drop's order. `destination` is absolute and
// `display` is the same path as the message shows it (`docs/sources/inbox/report
// 2.docx`). `renamed`: the name was taken, so the copy got a number. `reason` is
// short and plain: "no permission", "no longer exists".
export type DropCopyOutcome =
  | { ok: true; source: string; destination: string; renamed: boolean; display: string }
  | { ok: false; source: string; reason: string };

export interface ElectronAPI {
  // Instance management
  createInstance: (
    cwd: string,
    alias?: string,
    backend?: BackendName
  ) => Promise<Instance>;
  startInstance: (id: string) => Promise<Instance | null>;
  killInstance: (id: string) => Promise<void>;
  removeInstance: (id: string) => Promise<void>;
  restartInstance: (id: string) => Promise<Instance | null>;
  // A new contact on the same project, in a fresh session, on the contact's backend
  // or the one named (epic duplicate-options).
  duplicateInstance: (id: string, backend?: BackendName) => Promise<Instance | null>;
  // A fresh session in a project's folder, no alias, at the top of its project (epic
  // projects, the header's "+"). Rejects with a message for a folder no contact has.
  newSessionInProject: (cwd: string, backend: BackendName) => Promise<Instance>;
  // A new contact whose session starts as a copy of this contact's. Rejects with a
  // message for the builder.
  forkInstance: (id: string) => Promise<Instance>;
  // Whether the contact has a conversation of its own to fork.
  canFork: (id: string) => Promise<boolean>;
  listInstances: () => Promise<Instance[]>;
  loadContacts: () => Promise<Instance[]>;
  // Drag-to-reorder: one move inside a project, applied against the stored order
  // without moving the project; a target in another project moves nothing. Returns
  // the list as stored afterwards.
  moveContact: (
    dragId: string,
    targetId: string,
    placeBefore: boolean
  ) => Promise<Instance[]>;
  // Projects (epic projects; shared/projectGroups.ts). moveProject is one project
  // drag, applied against the stored order as moveContact is: all of dragCwd's
  // contacts, in their own order, right before or after targetCwd's project. Returns
  // the list as stored afterwards, unchanged for a drop in place or a folder no
  // contact has. The sidebar's folds are kept in settings.json across restarts;
  // setSidebarFold replaces them whole and resolves to what was saved (entries that
  // aren't folder strings dropped), and rejects something that isn't a fold state.
  moveProject: (
    dragCwd: string,
    targetCwd: string,
    placeBefore: boolean
  ) => Promise<Instance[]>;
  getSidebarFold: () => Promise<FoldState>;
  setSidebarFold: (fold: FoldState) => Promise<FoldState>;
  hasRunningInstanceAt: (cwd: string, backend?: BackendName) => Promise<boolean>;
  // Blank resets the name to the folder's. Resolves to the renamed contact.
  setAlias: (id: string, alias: string) => Promise<Instance | null>;
  // The contact's note (epic session-notes). Empty or blank text removes it; text
  // past NOTE_MAX_LENGTH is refused. Resolves to the contact, or null when refused.
  setNote: (id: string, text: string) => Promise<Instance | null>;
  // The builder selected this contact: main saves the time and resolves to it, or
  // to null for an unknown id (epic session-search).
  markSelected: (id: string) => Promise<number | null>;
  // What was said in the sidebar's sessions: those with a message every word (lower
  // case) is in, and each session's first prompt. Reads what is new first, briefly;
  // `reading` counts the sessions not read yet, to ask again (epic session-search).
  searchSaid: (words: string[]) => Promise<SaidAnswer>;
  // The ids of the contacts that had a note when this run of Multi-Code first
  // asked, for the startup bar. Every later call in the same run gets [].
  takeStartupNotes: () => Promise<string[]>;
  // The project picker, able to make a new folder. It opens at `startFolder`, else
  // where the New browser starts. A pick is remembered as rememberPick does, unless
  // the call gives a `title`: that is Clone into's picker, choosing where to clone
  // rather than a project.
  selectDirectory: (startFolder?: string, title?: string) => Promise<string | null>;
  // The New dialog's folder browser (epic projects). listFolder accepts "~", "~/x" or
  // an absolute path, taken as given (not trimmed), and never rejects for anything
  // on disk. browseStart is the
  // folder the last pick was in (or the nearest one above it that exists), else the
  // home folder. rememberPick saves the folder the picked one is in, kept across
  // restarts; every start from the browser and every "Go to it" calls it.
  listFolder: (path: string) => Promise<FolderListing>;
  browseStart: () => Promise<string>; // absolute path
  rememberPick: (pickedFolder: string) => Promise<void>;
  // New project (epic new-project). checkFolder resolves a typed path; cloneRepo
  // resolves when git has finished, failed or been cancelled, reporting progress on
  // onCloneProgress meanwhile; one clone at a time. cloneDefaultParent is where
  // "Clone into" starts: the folder cloned into last, else where the New browser
  // starts, else next to the newest contact, else home.
  checkFolder: (path: string) => Promise<TypedFolder>;
  cloneRepo: (url: string, parent: string, folderName: string) => Promise<CloneResult>;
  cancelClone: () => Promise<void>;
  cloneDefaultParent: () => Promise<string>;
  backendAvailability: (backend: BackendName) => Promise<BackendAvailability>;
  getGitStatus: (id: string) => Promise<GitStatus>;
  getResumeCommand: (id: string) => Promise<string | null>;
  // What the instance's latest turn concluded with; see shared/replyStart.ts.
  readReplyConclusion: (id: string) => Promise<string | null>;
  readFile: (instanceId: string, path: string) => Promise<ReadFileResult>;
  // `relPath` is repo-relative, as it comes out of the Git section. Paths that
  // escape the instance's cwd are refused in the main process.
  getFileDiff: (
    instanceId: string,
    relPath: string,
    side: DiffSide,
    // Only for a renamed file: git needs both sides in the pathspec to detect
    // the rename at all.
    oldPath?: string
  ) => Promise<FileDiff>;
  openInVSCode: (
    target: string,
    projectRoot?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>;
  // Total unread alerts, shown on the Dock icon; 0 clears it.
  setDockBadge: (count: number) => void;
  // The builder acknowledged an instance that had unread alerts; a Finished session
  // stops being Finished on the phone.
  acknowledgeInstance: (id: string) => void;

  // App
  getAppVersion: () => Promise<string>;
  // True for a dev run (`electron .`), false for a packaged build. Drives the DEV
  // marker, since both can run side by side.
  isDevBuild: () => Promise<boolean>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  setTheme: (theme: ThemeName) => Promise<AppSettings>;
  // Saves the sidebar's width once a drag ends; resolves to what was saved, held
  // between the limits.
  setSidebarWidth: (width: number) => Promise<number>;

  // Phone link
  getRemoteStatus: () => Promise<RemoteStatus>;
  setRemoteEnabled: (enabled: boolean) => Promise<RemoteStatus>;
  // `replacing`: the code "New code" replaces, revoked unless a phone has used it.
  createRemotePairing: (replacing?: string) => Promise<RemotePairing | null>;
  revokeRemoteDevice: (deviceId: string) => Promise<RemoteStatus>;
  // Runs `checks.https.command` when the checks say `serve-missing`; never anything
  // else. The admin console link (`certs-off`) opens through openExternal.
  setUpRemoteHttps: () => Promise<RemoteHttpsSetup>;
  // Opens the Tailscale app, for the builder to turn it on.
  openTailscale: () => Promise<{ ok: boolean; error?: string }>;
  // Sends "Multi-Code · Test" to that phone, whether or not its app is open.
  sendRemoteTestPush: (deviceId: string) => Promise<RemoteTestPush>;

  // Secretary. setSpeechServer saves the address ("" for text only) and applies
  // the key change; testSpeechServer tests what is saved.
  getSecretarySettings: () => Promise<SecretarySettings>;
  setSecretaryMode: (enabled: boolean) => Promise<SecretarySettings>;
  setSpeechServer: (
    url: string,
    key: SpeechKeyChange
  ) => Promise<SecretarySettings>;
  testSpeechServer: () => Promise<SpeechTestResult>;
  // Each instance's latest brief, by id: for a renderer that mounts or reloads after
  // briefs were prepared. Empty while Secretary Mode is off.
  getSecretaryBriefs: () => Promise<Record<string, SecretaryBriefState>>;
  // The wav of that instance's brief, or null when `seq` is no longer its brief
  // or its audio isn't ready (pending, unavailable, or the brief was dropped).
  getSecretaryAudio: (instanceId: string, seq: number) => Promise<Uint8Array | null>;
  // A reply typed or dictated on the card of that brief. What the secretary makes of
  // it arrives on "secretary-brief", in the brief's `exchanges`.
  replyToSecretary: (instanceId: string, seq: number, text: string) => Promise<void>;
  // The secretary bar read that instance's Finished brief for event `seq` ("Got it",
  // or it played to the end). True when main marked it seen and told the phones;
  // false when `seq` is no longer the instance's brief, or it isn't a Finished.
  secretarySeen: (instanceId: string, seq: number) => Promise<boolean>;

  // File drop. The ones taking an instance id act on that contact's project
  // directory, as stored, which keys its default folder: contacts on one project
  // share it. They reject for an unknown contact.
  getDropFolder: (instanceId: string) => Promise<DropFolder>;
  // Resolves to the folder as getDropFolder now reports it.
  setDropFolder: (instanceId: string, folder: string) => Promise<DropFolder>;
  describeDropped: (paths: string[]) => Promise<DroppedItem[]>;
  // Makes Multi-Code the active app with the calling window in front, so the
  // dialog or picker a drop opens gets the keyboard rather than Finder. Does nothing
  // once `until` (epoch ms, when the drop is given up) has passed.
  focusDropWindow: (until: number) => Promise<void>;
  // The native folder picker, able to make a new folder. `message` is the line shown
  // above it; it opens in `startFolder`. Null when cancelled.
  pickDropFolder: (message: string, startFolder: string) => Promise<string | null>;
  // Copies, never moves or overwrites; one outcome per source. A drop past the
  // limits (shared/dropLimits.ts) when the copy starts copies nothing: every outcome
  // fails. The limits steer big drops to Finder; they don't bound a file another
  // program grows during the copy. Never rejects for a file that fails, only for a
  // contact that can't take drops.
  copyDropped: (
    instanceId: string,
    sources: string[],
    targetDir: string
  ) => Promise<DropCopyOutcome[]>;
  // The real path of a dropped File, "" when it has none on disk (an image dragged
  // out of a browser). Synchronous, not an IPC: Electron has no File.path.
  getPathForFile: (file: File) => string;

  // Compose box: clipboard image -> temp file (renderer has no fs access)
  saveClipboardImage: () => Promise<SavedClipboardImage | null>;
  deleteTempImage: (path: string) => Promise<void>;

  // Terminal I/O
  writeToInstance: (id: string, data: string) => void;
  // A key that moves an OpenCode terminal's view, not input; see shared/replyStart.ts.
  sendViewKey: (id: string, command: OpencodeViewCommand) => void;
  resizeInstance: (id: string, cols: number, rows: number) => void;

  // Shell terminal (toolbox Terminal section)
  spawnShell: (id: string) => Promise<{ ok: boolean }>;
  killShell: (id: string) => Promise<void>;
  writeToShell: (id: string, data: string) => void;
  resizeShell: (id: string, cols: number, rows: number) => void;

  // Event listeners
  onPtyOutput: (callback: (id: string, data: string) => void) => () => void;
  onInstanceExit: (callback: (id: string, code: number) => void) => () => void;
  onInstanceWorking: (callback: (id: string, working: boolean) => void) => () => void;
  // A context figure that changed outside a turn; null when there is none to show.
  onInstanceContextUsage: (
    callback: (id: string, usage: ContextUsage | null) => void
  ) => () => void;
  onInstanceActivity: (callback: (id: string, type: string) => void) => () => void;
  onCloneProgress: (callback: (progress: CloneProgress) => void) => () => void;
  // A paired phone read the instance: opened it, or had it open when it reported.
  // Its unread alerts clear here too.
  onInstanceReadOnPhone: (callback: (id: string) => void) => () => void;
  onInstanceSessionId: (callback: (id: string, sessionId: string) => void) => () => void;
  onInstanceAlertsDegraded: (
    callback: (id: string, degraded: boolean, reason?: AlertsDegradedReason) => void
  ) => () => void;
  onShellOutput: (callback: (id: string, data: string) => void) => () => void;
  onShellExit: (callback: (id: string) => void) => () => void;
  onRemoteStatus: (callback: (status: RemoteStatus) => void) => () => void;
  // Every change to an instance's brief; null when it is dropped (the event
  // cleared, or Secretary Mode went off).
  onSecretaryBrief: (
    callback: (instanceId: string, state: SecretaryBriefState | null) => void
  ) => () => void;
  // Whether the secretary is on (saved on and `claude` found) after every change.
  // The value at mount comes from getSecretarySettings().
  onSecretaryMode: (callback: (enabled: boolean) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
