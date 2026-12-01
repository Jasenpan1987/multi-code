// The New dialog's folder browser (epic projects, docs/specs/projects/prd.md, Part A):
// one folder's subfolders, and where the browser starts.
//
// Only names, stat times and whether `.git` is there are read, never a file's
// contents. Every subfolder is looked at in parallel, since a folder of 80 repos
// is the usual case and the list should be there as the dialog opens.

import type { Dirent } from "fs";
import { readdir, stat } from "fs/promises";
import { homedir } from "os";
import { dirname, join, resolve, sep } from "path";
import { resolveTypedPath } from "./new-project";
import { loadLastPickedParent, setLastPickedParent } from "./settings-store";
import type { FolderEntry, FolderListing } from "../shared/types";

// Hidden folders and node_modules are never a project, and never count as a
// folder inside one.
function isListed(name: string): boolean {
  return !name.startsWith(".") && name !== "node_modules";
}

// A permission refusal (a chmod, or macOS privacy protection on Desktop, Documents
// and Downloads) is "can't read"; anything else stat or readdir fails on is not a
// folder there.
function refused(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "EACCES" || code === "EPERM";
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

// "Last changed" is the newer of the folder's own time and its `.git/index`: a
// repo's folder time moves only when its top level changes, its index on every
// stage, commit and checkout. A worktree's `.git` is a file naming its index
// elsewhere, which would mean reading it, so a worktree has its folder time only.
async function entryOf(folder: string, name: string): Promise<FolderEntry | null> {
  const full = join(folder, name);
  const info = await stat(full).catch(() => null);
  if (!info?.isDirectory()) return null;
  const changed = Math.trunc(info.mtimeMs);
  const inside = await readdir(full, { withFileTypes: true }).catch(() => null);
  // Can't look inside: shown as having folders, so a click goes in and the
  // listing there says it can't be read, rather than starting a session in it.
  if (!inside) return { name, changedAt: changed, isRepo: false, hasFolders: true };
  const git = inside.find((d) => d.name === ".git");
  const gitFolder = !!git && (git.isDirectory() || git.isSymbolicLink());
  const isRepo = gitFolder || !!git?.isFile();
  const [indexTime, hasFolders] = await Promise.all([
    gitFolder
      ? stat(join(full, ".git", "index")).then(
          (s) => Math.trunc(s.mtimeMs),
          () => 0
        )
      : 0,
    hasListedFolder(full, inside),
  ]);
  return { name, changedAt: Math.max(changed, indexTime), isRepo, hasFolders };
}

// Accepts "~", "~/x" or an absolute path. Never throws for anything on disk: a
// folder that can't be read is "unreadable", with its parent so the browser can
// still go up; no folder at the path is "missing".
export async function listFolder(input: string, home = homedir()): Promise<FolderListing> {
  const path = resolveTypedPath(input, home);
  const display = displayOf(path, home);
  const parent = path === sep ? null : dirname(path);
  let names: Dirent[];
  try {
    if (!(await stat(path)).isDirectory()) return { kind: "missing", path, display };
    names = await readdir(path, { withFileTypes: true });
  } catch (err) {
    return refused(err)
      ? { kind: "unreadable", path, display, parent }
      : { kind: "missing", path, display };
  }
  const candidates = names.filter(
    (d) => isListed(d.name) && (d.isDirectory() || d.isSymbolicLink())
  );
  const entries = await Promise.all(candidates.map((d) => entryOf(path, d.name)));
  return {
    kind: "ok",
    path,
    display,
    parent,
    entries: entries.filter((e): e is FolderEntry => e !== null),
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
  if (typeof pickedFolder !== "string" || pickedFolder.trim() === "") {
    throw new TypeError("the picked folder must be a non-empty path");
  }
  setLastPickedParent(dirname(resolveTypedPath(pickedFolder, home)));
}
