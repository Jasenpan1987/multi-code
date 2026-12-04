// The New dialog's folder browser (epic projects, docs/specs/projects/prd.md, Part A):
// one folder's subfolders, and where the browser starts.
//
// Only names, stat times and whether `.git` is there are read, never a file's
// contents. Every subfolder is looked at in parallel, since a folder of 80 repos
// is the usual case and the list should be there as the dialog opens.

import type { Dirent } from "fs";
import { lstat, readdir, readlink, realpath, stat } from "fs/promises";
import { homedir } from "os";
import { dirname, isAbsolute, join, resolve, sep } from "path";
import { loadLastPickedParent, setLastPickedParent } from "./settings-store";
import type { FolderEntry, FolderListing } from "../shared/types";

// Folders macOS asks the builder about before an app reads inside them (Files and
// Folders privacy, iCloud Drive, removable and network volumes). Looking into one to
// fill in its row would raise that prompt as the dialog opens, for a folder nobody
// opened, so such a row gets only its folder's own stat. A row is checked by its real
// path too, so one reached through a link to a folder above it is known
// (`~/code/my-home → ~`). A link into one (`~/code/receipts → ~/Documents/Receipts`,
// also through other links) isn't looked through at all (followLink), so its row
// gets the link's own time. Going into it reads it as usual: the prompt then is the
// one Finder shows too.
const PRIVACY_PROTECTED = {
  // Relative to the home folder.
  inHome: ["Desktop", "Documents", "Downloads", join("Library", "Mobile Documents")],
  // Each folder directly inside these.
  everyChildOf: ["/Volumes"],
};

// Compared ignoring letter case: macOS's disk does by default, so `~/documents` is
// `~/Documents` there. On a case-sensitive volume this only guards a little more.
export function isPrivacyProtected(full: string, home: string): boolean {
  const lower = full.toLowerCase();
  if (PRIVACY_PROTECTED.everyChildOf.some((p) => p.toLowerCase() === dirname(lower))) return true;
  const root = resolve(home);
  return PRIVACY_PROTECTED.inHome.some((rel) => lower === join(root, rel).toLowerCase());
}

// Whether `full` is, or is inside, a folder macOS asks about (by the path as given).
export function insidePrivacyProtected(full: string, home: string): boolean {
  return protectedRootOf(full, (p) => isPrivacyProtected(p, home)) !== null;
}

// The folder macOS asks about that `full` is or is inside, or null.
function protectedRootOf(full: string, guarded: (path: string) => boolean): string | null {
  for (let at = full; ; at = dirname(at)) {
    if (guarded(at)) return at;
    if (dirname(at) === at) return null;
  }
}

const within = (path: string, root: string) => path === root || path.startsWith(root + sep);

// How many links a lookup follows before it takes the chain for a loop.
const MAX_LINKS = 8;

/**
 * Where the link `name` in the folder `realDir` (a real path) leads, followed with
 * lstat and readlink one part at a time, each part checked by `stop` before anything
 * looks it up: so no lookup reaches into a folder macOS asks about, through a chain
 * of links or a linked folder on the way. "stop" for such a target, and for a chain
 * of more than MAX_LINKS links (a loop); null when a part can't be looked up
 * (missing, unreadable), left to stat; "clear" otherwise.
 */
async function followLink(
  realDir: string,
  name: string,
  stop: (path: string) => boolean
): Promise<"stop" | "clear" | null> {
  let done = realDir;
  let rest = [name];
  let links = 0;
  while (rest.length > 0) {
    const at = join(done, rest[0]);
    if (stop(at)) return "stop";
    const own = await lstat(at).catch(() => null);
    if (!own) return null;
    if (!own.isSymbolicLink()) {
      done = at;
      rest = rest.slice(1);
      continue;
    }
    if (++links > MAX_LINKS) return "stop";
    const target = await readlink(at).catch(() => null);
    if (target === null) return null;
    const next = resolve(done, target, ...rest.slice(1));
    if (stop(next)) return "stop";
    done = sep;
    rest = next.split(sep).filter(Boolean);
  }
  return "clear";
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

// A link into a folder macOS asks about counts as a folder, unlooked-at, as its row
// would be one (`realFolder`, `leadsIn`: see Lookup).
async function hasListedFolder(
  folder: string,
  realFolder: string,
  inside: Dirent[],
  leadsIn: (target: string) => boolean
): Promise<boolean> {
  const listed = inside.filter((d) => isListed(d.name));
  if (listed.some((d) => d.isDirectory())) return true;
  const links = listed.filter((d) => d.isSymbolicLink());
  const linked = await Promise.all(
    links.map(async (d) => {
      if ((await followLink(realFolder, d.name, leadsIn)) === "stop") return true;
      return isFolder(join(folder, d.name));
    })
  );
  return linked.includes(true);
}

// Whether a folder's `.git` makes it a repo: a folder, or a file (a worktree's
// pointer to one elsewhere). A link counts as what it points at, and a link to
// nothing is no repo; a link into a folder macOS asks about is a repo, not looked
// through (`realFolder`, `leadsIn`: see Lookup).
async function isRepoOf(
  folder: string,
  realFolder: string,
  git: Dirent | undefined,
  leadsIn: (target: string) => boolean
): Promise<boolean> {
  if (!git) return false;
  if (!git.isSymbolicLink()) return git.isDirectory() || git.isFile();
  if ((await followLink(realFolder, ".git", leadsIn)) === "stop") return true;
  return stat(join(folder, ".git")).then(
    (s) => s.isDirectory() || s.isFile(),
    () => false
  );
}

// One row, "skip" for something that isn't a folder (a file behind a link, a link
// to nothing, a folder gone since the list was read), or "refused" when the folder
// being listed won't let its entries be looked up (readable but not searchable,
// mode 0400): then the whole listing is "can't read", not a list with rows missing.
// A link whose target alone is out of reach is only skipped.
//
// "Last changed" is the folder's own time. Its `.git/index` time was tried too, and
// on the builder's real folders (2026-12-05) it ranked worse: tools refresh the index
// of repos nobody is working in, which pushed the projects in use down the list.
//
// `realFolder` is the folder's real path; `guarded` says whether a path is a folder
// macOS asks about, `leadsIn` whether a link's target is in one.
interface Lookup {
  realFolder: string;
  guarded: (path: string) => boolean;
  leadsIn: (target: string) => boolean;
}

// Shown as having folders, so a click goes in rather than starting a session in a
// folder that wasn't looked at.
const unseenRow = (name: string, changedMs: number): FolderEntry => ({
  name,
  changedAt: Math.trunc(changedMs),
  isRepo: false,
  hasFolders: true,
});

async function entryOf(
  folder: string,
  item: Dirent,
  { realFolder, guarded, leadsIn }: Lookup
): Promise<FolderEntry | "skip" | "refused"> {
  const name = item.name;
  const full = join(folder, name);
  // A link into one is not looked through: the link's own time, not its target's.
  if (item.isSymbolicLink() && (await followLink(realFolder, name, leadsIn)) === "stop") {
    return lstat(full).then(
      (own) => unseenRow(name, own.mtimeMs),
      () => "skip" as const
    );
  }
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
  const unseen = unseenRow(name, changed);
  if (guarded(full) || guarded(join(realFolder, name))) return unseen;
  // A link by where it really leads. One whose real path can't be found isn't read
  // inside either.
  let realRow = join(realFolder, name);
  if (item.isSymbolicLink()) {
    const real = await realpath(full).catch(() => null);
    if (real === null || leadsIn(real)) return unseen;
    realRow = real;
  }
  const inside = await readdir(full, { withFileTypes: true }).catch(() => null);
  // Can't look inside: going in shows why.
  if (!inside) return unseen;
  const [isRepo, hasFolders] = await Promise.all([
    isRepoOf(
      full,
      realRow,
      inside.find((d) => d.name === ".git"),
      leadsIn
    ),
    hasListedFolder(full, realRow, inside, leadsIn),
  ]);
  return { name, changedAt: changed, isRepo, hasFolders };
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
  // Nothing there is "missing"; anything else that stops the lookup (no permission, a
  // disk error) is "can't read".
  const info = await stat(path).catch((err: unknown) => (gone(err) ? null : "unreadable"));
  if (info === "unreadable") return unreadable;
  if (!info?.isDirectory()) return missing;
  let names: Dirent[];
  try {
    names = await readdir(path, { withFileTypes: true });
  } catch (err) {
    // stat saw a folder here, so anything but its going away is "can't read".
    return gone(err) ? missing : unreadable;
  }
  // Real paths once per listing, the home folder's too: it may be reached through a
  // link itself (a temp folder under /var is under /private/var).
  const [realFolder, realHome] = await Promise.all([
    realpath(path).catch(() => path),
    realpath(home).catch(() => resolve(home)),
  ]);
  const guarded = (p: string) => isPrivacyProtected(p, home) || isPrivacyProtected(p, realHome);
  // In a folder macOS asked about already (this listing is inside it), its links
  // within it are read as its folders are.
  const leadsIn = (target: string) => {
    const root = protectedRootOf(target, guarded);
    return root !== null && !within(path, root) && !within(realFolder, root);
  };
  // However the home folder was reached.
  const atHome = path === resolve(home) || realFolder === realHome;
  const candidates = names.filter(
    (d) =>
      isListed(d.name) &&
      !(atHome && d.name === HIDDEN_AT_HOME) &&
      (d.isDirectory() || d.isSymbolicLink())
  );
  const lookup = { realFolder, guarded, leadsIn };
  const rows = await Promise.all(candidates.map((d) => entryOf(path, d, lookup)));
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

// Where the system picker opens for a start folder. `exact` (the New browser's
// Browse…, passing the folder it lists): the folder as given when one is there, as
// its name may end in a space. Else, or with no folder as given, the text is read as
// typed, trimmed, as Clone into's clone reads it (resolveTypedPath).
export async function pickerStart(
  startFolder: string,
  exact: boolean,
  home = homedir()
): Promise<string> {
  if (exact) {
    const given = resolveGiven(startFolder, home);
    if (await isFolder(given)) return given;
  }
  return resolveGiven(startFolder.trim(), home);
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
