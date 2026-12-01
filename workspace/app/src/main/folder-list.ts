// The New dialog's folder browser (epic projects, docs/specs/projects/prd.md, Part A):
// one folder's subfolders, and where the browser starts.
//
// Only names, stat times and whether `.git` is there are read, never a file's
// contents. Every subfolder is looked at in parallel, since a folder of 80 repos
// is the usual case and the list should be there as the dialog opens.

import type { Dirent } from "fs";
import { lstat, readdir, stat } from "fs/promises";
import { homedir } from "os";
import { dirname, isAbsolute, join, resolve, sep } from "path";
import { loadLastPickedParent, setLastPickedParent } from "./settings-store";
import type { FolderEntry, FolderListing } from "../shared/types";

// Folders macOS asks the builder about before an app reads inside them (Files and
// Folders privacy, iCloud Drive, removable and network volumes). Looking into one to
// fill in its row would raise that prompt as the dialog opens, for a folder nobody
// opened, so such a row gets only its folder's own stat. Going into it reads it as
// usual: the prompt then is the one Finder shows too.
const PRIVACY_PROTECTED = {
  // Relative to the home folder.
  inHome: ["Desktop", "Documents", "Downloads", join("Library", "Mobile Documents")],
  // Each folder directly inside these.
  everyChildOf: ["/Volumes"],
};

export function isPrivacyProtected(full: string, home: string): boolean {
  if (PRIVACY_PROTECTED.everyChildOf.includes(dirname(full))) return true;
  const root = resolve(home);
  return PRIVACY_PROTECTED.inHome.some((rel) => full === join(root, rel));
}

// Finder hides the home folder's Library with a file flag Node can't read, so the
// name stands in for it, there only.
const HIDDEN_AT_HOME = "Library";

// Hidden folders and node_modules are never a project, and never count as a
// folder inside one.
function isListed(name: string): boolean {
  return !name.startsWith(".") && name !== "node_modules";
}

// A permission refusal (a chmod, or macOS privacy protection) is "can't read".
function refused(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "EACCES" || code === "EPERM";
}

// Nothing there (any more), as opposed to something there that can't be read.
function gone(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

// The path as given apart from a leading "~". Not trimmed: a folder's name may end
// in a space, and the dialog's box trims what is typed. A relative path is taken
// from home, as resolveTypedPath does.
function resolveGiven(input: string, home: string): string {
  const expanded =
    input === "~" ? home : input.startsWith("~/") ? join(home, input.slice(2)) : input;
  return isAbsolute(expanded) ? resolve(expanded) : resolve(home, expanded);
}

// The path with the home folder written as "~". A home of "/" would turn every
// path into "~/…", so it is never shortened then.
export function displayOf(path: string, home: string): string {
  const root = resolve(home);
  if (root === sep) return path;
  if (path === root) return "~";
  return path.startsWith(root + sep) ? "~" + path.slice(root.length) : path;
}

// stat, not lstat: a folder reached through a link is listed like any other.
async function isFolder(path: string): Promise<boolean> {
  return stat(path).then(
    (s) => s.isDirectory(),
    () => false
  );
}

async function hasListedFolder(folder: string, inside: Dirent[]): Promise<boolean> {
  const listed = inside.filter((d) => isListed(d.name));
  if (listed.some((d) => d.isDirectory())) return true;
  const links = listed.filter((d) => d.isSymbolicLink());
  const linked = await Promise.all(links.map((d) => isFolder(join(folder, d.name))));
  return linked.includes(true);
}

// What a folder's `.git` says. A folder holds the index; a file is a worktree's
// pointer to one elsewhere, which would mean reading it, so a worktree has its
// folder time only. A link counts as what it points at, and a link to nothing is
// no repo.
async function gitOf(
  folder: string,
  git: Dirent | undefined
): Promise<{ isRepo: boolean; indexTime: number }> {
  if (!git) return { isRepo: false, indexTime: 0 };
  const dotGit = join(folder, ".git");
  const kind = git.isSymbolicLink()
    ? await stat(dotGit).then(
        (s) => (s.isDirectory() ? "folder" : s.isFile() ? "file" : null),
        () => null
      )
    : git.isDirectory()
      ? "folder"
      : git.isFile()
        ? "file"
        : null;
  if (kind !== "folder") return { isRepo: kind === "file", indexTime: 0 };
  const indexTime = await stat(join(dotGit, "index")).then(
    (s) => Math.trunc(s.mtimeMs),
    () => 0
  );
  return { isRepo: true, indexTime };
}

// One row, "skip" for something that isn't a folder (a file behind a link, a link
// to nothing, a folder gone since the list was read), or "refused" when the folder
// being listed won't let its entries be looked up (readable but not searchable,
// mode 0400): then the whole listing is "can't read", not a list with rows missing.
// A link whose target alone is out of reach is only skipped.
//
// "Last changed" is the newer of the folder's own time and its `.git/index`: a
// repo's folder time moves only when its top level changes, its index on every
// stage, commit and checkout.
async function entryOf(
  folder: string,
  name: string,
  home: string
): Promise<FolderEntry | "skip" | "refused"> {
  const full = join(folder, name);
  let info;
  try {
    info = await stat(full);
  } catch (err) {
    if (!refused(err)) return "skip";
    return lstat(full).then(
      () => "skip" as const,
      (again: unknown) => (refused(again) ? "refused" : "skip")
    );
  }
  if (!info.isDirectory()) return "skip";
  const changed = Math.trunc(info.mtimeMs);
  // Shown as having folders, so a click goes in rather than starting a session in
  // a folder that wasn't looked at.
  const unseen = { name, changedAt: changed, isRepo: false, hasFolders: true };
  if (isPrivacyProtected(full, home)) return unseen;
  const inside = await readdir(full, { withFileTypes: true }).catch(() => null);
  // Can't look inside: going in shows why.
  if (!inside) return unseen;
  const [git, hasFolders] = await Promise.all([
    gitOf(
      full,
      inside.find((d) => d.name === ".git")
    ),
    hasListedFolder(full, inside),
  ]);
  return {
    name,
    changedAt: Math.max(changed, git.indexTime),
    isRepo: git.isRepo,
    hasFolders,
  };
}

// Accepts "~", "~/x" or an absolute path. Never throws for anything on disk: a
// folder that can't be read is "unreadable", with its parent so the browser can
// still go up; no folder at the path is "missing".
export async function listFolder(input: string, home = homedir()): Promise<FolderListing> {
  const path = resolveGiven(input, home);
  const display = displayOf(path, home);
  const parent = path === sep ? null : dirname(path);
  const unreadable: FolderListing = { kind: "unreadable", path, display, parent };
  const missing: FolderListing = { kind: "missing", path, display };
  const info = await stat(path).catch((err: unknown) => (refused(err) ? "refused" : null));
  if (info === "refused") return unreadable;
  if (!info?.isDirectory()) return missing;
  let names: Dirent[];
  try {
    names = await readdir(path, { withFileTypes: true });
  } catch (err) {
    // stat saw a folder here, so anything but its going away is "can't read".
    return gone(err) ? missing : unreadable;
  }
  const atHome = path === resolve(home);
  const candidates = names.filter(
    (d) =>
      isListed(d.name) &&
      !(atHome && d.name === HIDDEN_AT_HOME) &&
      (d.isDirectory() || d.isSymbolicLink())
  );
  const rows = await Promise.all(candidates.map((d) => entryOf(path, d.name, home)));
  if (rows.includes("refused")) return unreadable;
  return {
    kind: "ok",
    path,
    display,
    parent,
    entries: rows.filter((e): e is FolderEntry => typeof e === "object"),
  };
}

// The folder the last pick was in, or the nearest one above it that still exists
// (a project folder renamed, a drive unplugged); null before the first pick. The
// saved folder stays as it was, so it is used again once it is back.
export async function rememberedStart(): Promise<string | null> {
  const saved = loadLastPickedParent();
  if (saved === null) return null;
  let folder = saved;
  while (!(await isFolder(folder)) && dirname(folder) !== folder) folder = dirname(folder);
  return folder;
}

export async function browseStart(home = homedir()): Promise<string> {
  return (await rememberedStart()) ?? resolve(home);
}

// Saves the folder the picked one is in: the next New opens beside it.
export function rememberPick(pickedFolder: string, home = homedir()): void {
  if (typeof pickedFolder !== "string" || pickedFolder === "") {
    throw new TypeError("the picked folder must be a non-empty path");
  }
  setLastPickedParent(dirname(resolveGiven(pickedFolder, home)));
}
