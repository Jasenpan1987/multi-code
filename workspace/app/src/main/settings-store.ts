import fs from "fs";
import path from "path";
import { app } from "electron";

import type { SecretarySettings, SpeechKeyChange } from "../shared/types";
import { EMPTY_FOLD } from "../shared/projectGroups";
import type { FoldState } from "../shared/projectGroups";
import { SIDEBAR_DEFAULT_WIDTH, sidebarWidthOf } from "../shared/sidebarWidth";
import { normalizeServerUrl, serverOrigin } from "./secretary/speech";
import type { SpeechServer } from "./secretary/speech";

export type ThemeName = "light" | "dark" | "sepia";

export interface Settings {
  theme: ThemeName;
  // Whether the phone-link server listens on startup. Off by default: it opens
  // a port on the local network, so it should be an explicit opt-in.
  remoteEnabled: boolean;
  // Secretary Mode. Off by default; while off, no model or speech server is called.
  secretaryMode: boolean;
  // The speech server's base address; "" means none, and briefs are text only.
  // Its key is deliberately not a field here: see SPEECH_KEY_PATH.
  speechServerUrl: string;
  // Each project's default drop folder: the contact's directory as stored → an
  // absolute folder, which may be outside the project. Kept here, never in the
  // project. Two contacts on one project share their entry.
  dropFolders: Record<string, string>;
  // The folder the last project was picked from (New dialog's browser or Browse…),
  // where the browser and the pickers start next; null before the first pick.
  lastPickedParent: string | null;
  // The sidebar's folds (epic projects); see "Sidebar folds" below.
  sidebarFold: FoldState;
  // The sidebar's width in pixels, as the builder last dragged it; see "Sidebar
  // width" below.
  sidebarWidth: number;
}

const DEFAULT_SETTINGS: Settings = {
  theme: "light",
  remoteEnabled: false,
  secretaryMode: false,
  speechServerUrl: "",
  dropFolders: {},
  lastPickedParent: null,
  sidebarFold: EMPTY_FOLD,
  sidebarWidth: SIDEBAR_DEFAULT_WIDTH,
};

const SETTINGS_PATH = path.join(app.getPath("userData"), "settings.json");

// The speech server's bearer key, alone in its own 0600 file: never in
// settings.json, never logged, never sent to the renderer, which learns only
// whether one is set. Kept across runs, unlike the per-run spawn files.
const SPEECH_KEY_PATH = path.join(app.getPath("userData"), "speech-key");

function isThemeName(value: unknown): value is ThemeName {
  return value === "light" || value === "dark" || value === "sepia";
}

// Only entries whose folder is an absolute path; anything else in the file is
// dropped rather than handed to a picker or a copy. fromEntries, so a key such as
// "__proto__" stays an ordinary entry.
function dropFoldersOf(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && path.isAbsolute(entry[1])
    )
  );
}

export function loadSettings(): Settings {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8"));
      const theme: ThemeName = isThemeName(data?.theme)
        ? data.theme
        : DEFAULT_SETTINGS.theme;
      return {
        theme,
        remoteEnabled: data?.remoteEnabled === true,
        secretaryMode: data?.secretaryMode === true,
        speechServerUrl:
          typeof data?.speechServerUrl === "string" ? data.speechServerUrl : "",
        dropFolders: dropFoldersOf(data?.dropFolders),
        lastPickedParent:
          typeof data?.lastPickedParent === "string" && path.isAbsolute(data.lastPickedParent)
            ? data.lastPickedParent
            : null,
        sidebarFold: foldStateOf(data?.sidebarFold) ?? EMPTY_FOLD,
        sidebarWidth: sidebarWidthOf(data?.sidebarWidth) ?? SIDEBAR_DEFAULT_WIDTH,
      };
    }
  } catch {
    // fall through to defaults
  }
  // A fresh object, so a caller adding an entry can't change the defaults.
  return { ...DEFAULT_SETTINGS, dropFolders: {} };
}

export function saveSettings(settings: Settings) {
  const dir = path.dirname(SETTINGS_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Through a file beside it and a rename, as contacts.json is (store.ts), so a
  // write cut short (a full disk, a kill) leaves the old settings whole: a torn
  // settings.json loads as all defaults, the phone link and every drop folder with
  // them. The sidebar's folds write it on every click, so this is no rare write.
  // Named by process, so two apps on one userData (see CLAUDE.md, Data Storage)
  // never rename each other's half-written file into place; within a process saves
  // don't overlap, being synchronous.
  const tmp = `${SETTINGS_PATH}.${process.pid}.tmp`;
  // The new file takes the old one's mode, as writing over it in place did: a
  // builder who made it owner-only keeps it so.
  const mode = fs.statSync(SETTINGS_PATH, { throwIfNoEntry: false })?.mode ?? 0o644;
  try {
    // A leftover from a crash would keep its own mode through the write.
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), { mode: mode & 0o777 });
    fs.renameSync(tmp, SETTINGS_PATH);
  } catch (err) {
    // What didn't go in leaves nothing behind. The caller hears why the save
    // failed, not why the tidying did.
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // Nothing more to do: the disk refuses writes by now.
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// File drop
// ---------------------------------------------------------------------------

// The project's default drop folder, or null before its first drop sets one.
export function loadDropFolder(projectDir: string): string | null {
  const { dropFolders } = loadSettings();
  return Object.hasOwn(dropFolders, projectDir) ? dropFolders[projectDir] : null;
}

// Merged into what is saved, so every other setting and every other project's
// folder stays as it was.
export function setDropFolder(projectDir: string, folder: string): void {
  if (typeof projectDir !== "string" || projectDir === "") {
    throw new TypeError("project directory must be a non-empty string");
  }
  if (typeof folder !== "string" || !path.isAbsolute(folder)) {
    throw new TypeError("drop folder must be an absolute path");
  }
  const current = loadSettings();
  saveSettings({
    ...current,
    dropFolders: { ...current.dropFolders, [projectDir]: folder },
  });
}

// ---------------------------------------------------------------------------
// Where the New dialog's browser starts (epic projects)
// ---------------------------------------------------------------------------

export function loadLastPickedParent(): string | null {
  return loadSettings().lastPickedParent;
}

// Merged into what is saved, as setDropFolder is. Not written when unchanged, so
// picking the next project from the same folder leaves the file alone.
export function setLastPickedParent(folder: string): void {
  if (typeof folder !== "string" || !path.isAbsolute(folder)) {
    throw new TypeError("the picked folder's parent must be an absolute path");
  }
  const current = loadSettings();
  if (current.lastPickedParent === folder) return;
  saveSettings({ ...current, lastPickedParent: folder });
}

// ---------------------------------------------------------------------------
// Sidebar folds (epic projects)
// ---------------------------------------------------------------------------

// What the builder folded and opened in the grouped sidebar, kept across restarts.
// Main only keeps it: the renderer decides what folds and sends the whole state.
// A project removed while folded stays listed; it costs one path, and folding is
// by folder, so the same folder used again comes back as the builder left it.

// The fold state in `value`, or null when it isn't an object at all. Inside one,
// a list that isn't an array is empty, entries that aren't non-empty strings are
// dropped and repeats kept once; only a real true opens "Stopped projects".
function foldStateOf(value: unknown): FoldState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fold = value as Record<string, unknown>;
  const folders = (list: unknown): string[] =>
    Array.isArray(list)
      ? [...new Set(list.filter((v): v is string => typeof v === "string" && v !== ""))]
      : [];
  return {
    folded: folders(fold.folded),
    stoppedShown: folders(fold.stoppedShown),
    stoppedProjectsOpen: fold.stoppedProjectsOpen === true,
  };
}

export function loadSidebarFold(): FoldState {
  return loadSettings().sidebarFold;
}

// Replaces the whole fold state and returns what was saved, merged into the file so
// every other setting stays as it was. Throws on something that isn't a fold state
// at all, saving nothing, rather than wiping the builder's folds.
export function setSidebarFold(fold: unknown): FoldState {
  const next = foldStateOf(fold);
  if (!next) throw new TypeError("fold state must be an object");
  saveSettings({ ...loadSettings(), sidebarFold: next });
  return next;
}

// ---------------------------------------------------------------------------
// Sidebar width
// ---------------------------------------------------------------------------

// Saved once a drag of the sidebar's edge ends, and read back at launch. A number
// outside the limits is held to the nearer one (sidebarWidthOf); anything else
// throws, saving nothing, so the saved width stays as it was. Returns what was saved.
export function setSidebarWidth(width: unknown): number {
  const next = sidebarWidthOf(width);
  if (next === null) throw new TypeError("sidebar width must be a finite number");
  saveSettings({ ...loadSettings(), sidebarWidth: next });
  return next;
}

// ---------------------------------------------------------------------------
// Secretary
// ---------------------------------------------------------------------------

// What the speech client needs, read fresh on every call so a new address or key
// applies to the next brief without a restart.
export function loadSpeechServer(): SpeechServer {
  return { url: loadSettings().speechServerUrl, key: readSpeechKey() };
}

// What is saved. Whether `claude` is there is added by the IPC handler.
export type SavedSecretarySettings = Omit<SecretarySettings, "claudeFound">;

export function loadSecretarySettings(): SavedSecretarySettings {
  const { secretaryMode, speechServerUrl } = loadSettings();
  return { secretaryMode, speechServerUrl, hasSpeechKey: readSpeechKey() !== "" };
}

export function setSecretaryMode(enabled: boolean): SavedSecretarySettings {
  saveSettings({ ...loadSettings(), secretaryMode: enabled });
  return loadSecretarySettings();
}

// Throws on a malformed change or an unwritable key file, so the renderer's call
// rejects rather than reporting a key as saved when it isn't. No message here
// ever contains the key.
//
// A saved key belongs to the server it was saved for. Moving the address to
// another origin (or to none) without giving a key drops the saved one, so
// nothing that can reach this IPC, a compromised renderer included, can point
// the key at a server of its choosing and have Test or a brief hand it over.
export function setSpeechServer(
  url: string,
  key: SpeechKeyChange
): SavedSecretarySettings {
  if (typeof url !== "string") throw new TypeError("speech server address must be a string");
  const next = normalizeServerUrl(url);
  const movesOrigin = serverOrigin(next) !== serverOrigin(loadSettings().speechServerUrl);
  let newKey: string | null = null;
  if (key?.kind === "set" && typeof key.key === "string") {
    const value = key.key.trim();
    // A bearer key is printable ASCII with no spaces (RFC 6750); anything else
    // would only fail later as a confusing header error.
    if (/[^\x21-\x7e]/.test(value)) {
      throw new Error("the key can only contain printable characters without spaces");
    }
    newKey = value || null;
  } else if (key?.kind !== "clear" && key?.kind !== "unchanged") {
    throw new TypeError("unknown speech key change");
  }
  // In this order so a failure at any step leaves no key paired with a server it
  // wasn't saved for: the old key goes before the address moves, and a new key is
  // written only once the address it belongs to is saved.
  if (key.kind === "clear" || movesOrigin) fs.rmSync(SPEECH_KEY_PATH, { force: true });
  saveSettings({ ...loadSettings(), speechServerUrl: next });
  if (newKey) writeSpeechKey(newKey);
  return loadSecretarySettings();
}

function readSpeechKey(): string {
  try {
    return fs.readFileSync(SPEECH_KEY_PATH, "utf8").trim();
  } catch {
    return "";
  }
}

// Written to a fresh file of our own and renamed into place, so the key is never
// in a file anyone else could have opened first: `wx` refuses a name that already
// exists, and the rename replaces whatever sits at the real path, a planted file
// or symlink included, without writing through it. chmod after the write because
// the create mode is subject to the umask.
function writeSpeechKey(value: string): void {
  fs.mkdirSync(path.dirname(SPEECH_KEY_PATH), { recursive: true });
  const temp = `${SPEECH_KEY_PATH}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(temp, value, { mode: 0o600, flag: "wx" });
    fs.chmodSync(temp, 0o600);
    fs.renameSync(temp, SPEECH_KEY_PATH);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
