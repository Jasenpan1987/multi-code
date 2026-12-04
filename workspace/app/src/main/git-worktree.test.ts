import { execFileSync } from "child_process";
import fs from "fs";
import * as realFsModule from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contactSpelling, mainWorktreeOf, safeRealPath } from "./git-worktree";

// folder-list loads the settings store, which asks Electron for userData.
vi.mock("electron", () => ({ app: { getPath: () => os.tmpdir() } }));

// The functions as they were before any spy, to call through to.
const realFs = {
  lstatSync: realFsModule.lstatSync,
  statSync: realFsModule.statSync,
  readFileSync: realFsModule.readFileSync,
  realpathSync: realFsModule.realpathSync,
  readlinkSync: realFsModule.readlinkSync,
};

let root: string;
let home: string;
// Neither the machine's nor the developer's git settings (commit signing, hooks):
// only what the tests pass.
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    stdio: "ignore",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: os.devNull },
  });

function repo(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "x");
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mc-wt-")));
  home = path.join(root, "home");
  fs.mkdirSync(home);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("mainWorktreeOf", () => {
  it("finds the main folder of a worktree beside it and of one Claude makes inside", () => {
    const main = path.join(home, "code", "shop");
    repo(main);
    git(main, "worktree", "add", "-q", "-b", "fix", path.join(home, "code", "shop-fix"));
    git(main, "worktree", "add", "-q", "-b", "wt-auth", path.join(main, ".claude", "worktrees", "auth"));
    expect(mainWorktreeOf(path.join(home, "code", "shop-fix"), home)).toBe(main);
    expect(mainWorktreeOf(path.join(main, ".claude", "worktrees", "auth"), home)).toBe(main);
  });

  it("finds it when git wrote the worktree's paths relative", () => {
    const main = path.join(home, "code", "shop");
    repo(main);
    const wt = path.join(home, "code", "shop-rel");
    git(main, "worktree", "add", "-q", "-b", "rel", wt);
    const gitdir = path.join(main, ".git", "worktrees", "shop-rel");
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${path.relative(wt, gitdir)}\n`);
    expect(mainWorktreeOf(wt, home)).toBe(main);
  });

  it("is null for a main folder, a plain folder and a missing one", () => {
    const main = path.join(home, "code", "shop");
    repo(main);
    fs.mkdirSync(path.join(home, "notes"));
    expect(mainWorktreeOf(main, home)).toBeNull();
    expect(mainWorktreeOf(path.join(home, "notes"), home)).toBeNull();
    expect(mainWorktreeOf(path.join(home, "gone"), home)).toBeNull();
  });

  it("is null for a submodule, a bare repository's worktree, and a main folder that is gone", () => {
    // A submodule's .git names a gitdir with no commondir.
    const sub = path.join(home, "code", "app", "lib");
    fs.mkdirSync(path.join(home, "code", "app", ".git", "modules", "lib"), { recursive: true });
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, ".git"), "gitdir: ../.git/modules/lib\n");
    expect(mainWorktreeOf(sub, home)).toBeNull();

    const bare = path.join(home, "code", "tool.git");
    fs.mkdirSync(bare, { recursive: true });
    git(bare, "init", "-q", "--bare");
    const seed = path.join(root, "seed");
    repo(seed);
    git(seed, "push", "-q", bare, "HEAD:main");
    const bareWt = path.join(home, "code", "tool-main");
    git(bare, "worktree", "add", "-q", bareWt, "main");
    expect(mainWorktreeOf(bareWt, home)).toBeNull();

    const main = path.join(home, "code", "old");
    repo(main);
    const wt = path.join(home, "code", "old-wt");
    git(main, "worktree", "add", "-q", "-b", "w", wt);
    // The main folder moved away; its .git went with it.
    fs.renameSync(main, path.join(root, "elsewhere"));
    expect(mainWorktreeOf(wt, home)).toBeNull();
  });

  it("reads nothing inside a folder macOS asks permission for", () => {
    const main = path.join(home, "Documents", "shop");
    repo(main);
    const wt = path.join(home, "Documents", "shop-fix");
    git(main, "worktree", "add", "-q", "-b", "fix", wt);
    expect(mainWorktreeOf(wt, home)).toBeNull();
    // A worktree outside whose main folder is inside one.
    const outside = path.join(home, "code", "shop-out");
    git(main, "worktree", "add", "-q", "-b", "out", outside);
    expect(mainWorktreeOf(outside, home)).toBeNull();
  });

  it("ignores a .git that is not a small gitdir file", () => {
    const dir = path.join(home, "code", "odd");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ".git"), "not a pointer\n");
    expect(mainWorktreeOf(dir, home)).toBeNull();
  });
});

describe("contactSpelling", () => {
  const real = (p: string) => p.replace(/^\/tmp\//, "/private/tmp/");

  it("gives the main folder as a contact spells it, when one is there by another path", () => {
    expect(contactSpelling("/private/tmp/code/shop", ["/tmp/code/blog", "/tmp/code/shop"], real)).toBe(
      "/tmp/code/shop"
    );
  });

  it("keeps git's path when no contact is in the main folder", () => {
    expect(contactSpelling("/private/tmp/code/shop", ["/tmp/code/blog"], real)).toBe(
      "/private/tmp/code/shop"
    );
  });
});

describe("never looking inside a folder macOS asks about", () => {
  it("doesn't look through a link into one, though its target is a worktree", () => {
    const main = path.join(home, "code", "rmain");
    repo(main);
    fs.mkdirSync(path.join(home, "Documents"));
    const inside = path.join(home, "Documents", "Receipts");
    git(main, "worktree", "add", "-q", "-b", "r", inside);
    const link = path.join(home, "code", "receipts");
    fs.symlinkSync(inside, link);
    const touched: string[] = [];
    const names = ["lstatSync", "statSync", "readFileSync", "realpathSync", "readlinkSync"] as const;
    const spies = names.map((name) => {
      const original = realFs[name] as (...args: unknown[]) => unknown;
      return vi.spyOn(fs, name).mockImplementation(((p: fs.PathLike, ...rest: unknown[]) => {
        touched.push(String(p));
        return original(p, ...rest);
      }) as never);
    });
    try {
      expect(mainWorktreeOf(link, home)).toBeNull();
      expect(safeRealPath(link, home)).toBeNull();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    const documents = path.join(home, "Documents");
    expect(touched.filter((p) => p === documents || p.startsWith(documents + path.sep))).toEqual([]);
  });

  it("finds a real path through ordinary links", () => {
    const main = path.join(home, "code", "shop");
    repo(main);
    const link = path.join(home, "shop-link");
    fs.symlinkSync(main, link);
    expect(safeRealPath(link, home)).toBe(main);
    expect(safeRealPath(path.join(link, ".git"), home)).toBe(path.join(main, ".git"));
  });
});

describe("the privacy check and letter case", () => {
  it("takes another case of a protected folder's name as that folder, as macOS's disk does", () => {
    fs.mkdirSync(path.join(home, "Documents", "Receipts"), { recursive: true });
    fs.mkdirSync(path.join(home, "Desktop"));
    expect(safeRealPath(path.join(home, "documents", "Receipts"), home)).toBeNull();
    expect(safeRealPath(path.join(home, "DESKTOP"), home)).toBeNull();
  });
});
