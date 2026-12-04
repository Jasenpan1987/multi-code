// Which project a session in a git worktree belongs to (epic projects, PRD v1.3, B1):
// the repository's main folder, the main working tree. A linked worktree, whether
// Claude's `--worktree` made it under `.claude/worktrees/` or `git worktree add` put it
// beside the repo, has a small `.git` file naming its gitdir inside the main repo's
// `.git/worktrees/`; that gitdir's `commondir` leads back to the main `.git`.
//
// Only those two small pointer files are read, never anything inside a folder macOS
// asks permission for: such a worktree stays a project of its own, rather than a
// prompt at launch for a folder nobody opened in this run.

import fs from "fs";
import path from "path";
import { insidePrivacyProtected } from "./folder-list";

// A gitdir pointer is one short line; anything bigger isn't one.
const MAX_POINTER = 4096;

function readPointer(file: string): string | null {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.size > MAX_POINTER) return null;
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * The main folder of the repository `folder` is a linked worktree of, or null: for a
 * main folder, no repo, a submodule (its gitdir has no commondir), a bare
 * repository's worktree (no main folder), a main folder that is gone, anything that
 * can't be read, and anything inside a folder macOS asks about (`home` says where
 * those are).
 */
export function mainWorktreeOf(folder: string, home: string): string | null {
  if (insidePrivacyProtected(folder, home)) return null;
  const pointer = readPointer(path.join(folder, ".git"));
  const gitdir = pointer && /^gitdir:[ \t]*(.+?)[ \t]*$/m.exec(pointer)?.[1];
  if (!gitdir) return null;
  const linked = path.resolve(folder, gitdir);
  if (insidePrivacyProtected(linked, home)) return null;
  const common = readPointer(path.join(linked, "commondir"))?.trim();
  if (!common) return null;
  const shared = path.resolve(linked, common);
  // A bare repository's own folder is its git folder: there is no main folder.
  if (path.basename(shared) !== ".git") return null;
  const main = path.dirname(shared);
  if (main === folder || insidePrivacyProtected(main, home)) return null;
  try {
    return fs.statSync(path.join(main, ".git")).isDirectory() ? main : null;
  } catch {
    return null;
  }
}

/**
 * The main folder as a contact there spells it. Git writes real paths, and a contact
 * may hold another path to the same folder (`/tmp/…` for `/private/tmp/…`); grouping
 * compares paths as written, so the worktree's project takes the contact's. `real`
 * gives a path's real path. Git's own path when no contact is in that folder.
 */
export function contactSpelling(
  main: string,
  contactCwds: Iterable<string>,
  real: (folder: string) => string
): string {
  const target = real(main);
  for (const cwd of contactCwds) if (cwd === main || real(cwd) === target) return cwd;
  return main;
}
