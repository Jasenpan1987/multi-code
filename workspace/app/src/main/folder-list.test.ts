// The New dialog's folder browser: what one folder lists, and where the browser
// starts. Everything runs in temp folders: a made-up home folder passed in, and a
// temp userData behind settings-store, never the real HOME or the real settings.
// fs/promises is watched (every path stat, lstat, readdir, realpath or readlink is
// given, and each call), and can be told to fail one call with an error code.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

// A space on purpose, like the real "Application Support".
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "multicode folders-"));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "multicode home-"));

const fsWatch = vi.hoisted(() => ({
  paths: [] as string[],
  // "readdir:<path>", "stat:<path>"… for each call.
  calls: [] as string[],
  // "readdir:<path>" or "stat:<path>" → the error code that call fails with.
  fail: new Map<string, string>(),
}));

vi.mock("electron", () => ({
  app: { getPath: () => userData },
}));

vi.mock("fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("fs/promises")>();
  const watched =
    <F extends (target: any, ...rest: any[]) => Promise<unknown>>(name: string, fn: F) =>
    (target: any, ...rest: any[]) => {
      fsWatch.paths.push(String(target));
      fsWatch.calls.push(`${name}:${String(target)}`);
      const code = fsWatch.fail.get(`${name}:${String(target)}`);
      if (code) return Promise.reject(Object.assign(new Error(`${code}, ${name}`), { code }));
      return fn(target, ...rest);
    };
  return {
    ...real,
    readdir: watched("readdir", real.readdir),
    stat: watched("stat", real.stat),
    lstat: watched("lstat", real.lstat),
    realpath: watched("realpath", real.realpath),
    readlink: watched("readlink", real.readlink),
  };
});

const {
  browseStart,
  displayOf,
  isPrivacyProtected,
  listFolder,
  pickerStart,
  rememberPick,
  rememberedStart,
} = await import("./folder-list");

const settingsFile = path.join(userData, "settings.json");
const DAY = 86_400_000;

function mkdir(...parts: string[]): string {
  const dir = path.join(home, ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function touch(file: string, at?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "x");
  if (at !== undefined) fs.utimesSync(file, at / 1000, at / 1000);
}

function setTime(target: string, at: number): void {
  fs.utimesSync(target, at / 1000, at / 1000);
}

async function entriesOf(folder: string) {
  const listing = await listFolder(folder, home);
  if (listing.kind !== "ok") throw new Error(`expected ok, got ${listing.kind}`);
  return Object.fromEntries(listing.entries.map((e) => [e.name, e]));
}

// Every path under `root` with its type and modification time, to see that a
// listing changed nothing.
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const info = fs.lstatSync(full);
      out[path.relative(root, full)] = `${info.isDirectory() ? "d" : "f"} ${info.mtimeMs}`;
      if (info.isDirectory()) walk(full);
    }
  };
  walk(root);
  return out;
}

beforeEach(() => {
  fsWatch.paths.length = 0;
  fsWatch.calls.length = 0;
  fsWatch.fail.clear();
  fs.rmSync(settingsFile, { force: true });
  for (const name of fs.readdirSync(home)) {
    fs.rmSync(path.join(home, name), { recursive: true, force: true });
  }
});

afterAll(() => {
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
});

describe("listFolder", () => {
  it("lists subfolders only: no files, hidden folders or node_modules", async () => {
    mkdir("code", "alpha");
    mkdir("code", "beta");
    mkdir("code", ".hidden");
    mkdir("code", ".git");
    mkdir("code", "node_modules");
    touch(path.join(home, "code", "notes.txt"));
    touch(path.join(home, "code", ".env"));

    expect(Object.keys(await entriesOf("~/code")).sort()).toEqual(["alpha", "beta"]);
  });

  it("follows a link to a folder, and leaves out links to files or to nothing", async () => {
    const real = mkdir("elsewhere", "project");
    mkdir("code");
    touch(path.join(home, "file.txt"));
    fs.symlinkSync(real, path.join(home, "code", "linked"));
    fs.symlinkSync(path.join(home, "file.txt"), path.join(home, "code", "to-file"));
    fs.symlinkSync(path.join(home, "gone"), path.join(home, "code", "broken"));

    const entries = await entriesOf("~/code");
    expect(Object.keys(entries)).toEqual(["linked"]);
    expect(entries.linked).toMatchObject({ isRepo: false, hasFolders: false });
  });

  it("counts a .git folder, or a .git file as a worktree has, as a repo", async () => {
    mkdir("code", "repo", ".git");
    touch(path.join(home, "code", "worktree", ".git"));
    touch(path.join(home, "code", "plain", "README.md"));
    mkdir("code", "nested", "inner", ".git");

    const entries = await entriesOf("~/code");
    expect(entries.repo.isRepo).toBe(true);
    expect(entries.worktree.isRepo).toBe(true);
    expect(entries.plain.isRepo).toBe(false);
    // Only the folder's own .git: a repo further down doesn't make it one.
    expect(entries.nested.isRepo).toBe(false);
  });

  it("follows a .git link: to a folder or a file it is a repo, to nothing it is not", async () => {
    const now = Math.floor(Date.now() / 1000) * 1000;
    const realGit = mkdir("elsewhere", "git-dir");
    touch(path.join(realGit, "index"), now - DAY);
    touch(path.join(home, "elsewhere", "git-file"));
    for (const name of ["to-folder", "to-file", "dangling"]) setTime(mkdir("code", name), now - 5 * DAY);
    fs.symlinkSync(realGit, path.join(home, "code", "to-folder", ".git"));
    fs.symlinkSync(path.join(home, "elsewhere", "git-file"), path.join(home, "code", "to-file", ".git"));
    fs.symlinkSync(path.join(home, "nowhere"), path.join(home, "code", "dangling", ".git"));
    for (const name of ["to-folder", "to-file", "dangling"]) setTime(path.join(home, "code", name), now - 5 * DAY);

    const entries = await entriesOf("~/code");
    expect(entries["to-folder"]).toMatchObject({ isRepo: true, changedAt: now - 5 * DAY });
    expect(entries["to-file"]).toMatchObject({ isRepo: true, changedAt: now - 5 * DAY });
    expect(entries.dangling.isRepo).toBe(false);
  });

  it("says a folder has folders inside, not counting hidden ones or node_modules", async () => {
    mkdir("code", "with-src", "src");
    mkdir("code", "only-hidden", ".git");
    mkdir("code", "only-hidden", ".cache");
    mkdir("code", "only-hidden", "node_modules", "left-pad");
    touch(path.join(home, "code", "only-hidden", "index.ts"));
    mkdir("code", "empty");
    mkdir("code", "with-link");
    fs.symlinkSync(mkdir("elsewhere"), path.join(home, "code", "with-link", "docs"));
    mkdir("code", "with-file-link");
    touch(path.join(home, "a.txt"));
    fs.symlinkSync(path.join(home, "a.txt"), path.join(home, "code", "with-file-link", "a"));

    const entries = await entriesOf("~/code");
    expect(entries["with-src"].hasFolders).toBe(true);
    expect(entries["only-hidden"].hasFolders).toBe(false);
    expect(entries.empty.hasFolders).toBe(false);
    expect(entries["with-link"].hasFolders).toBe(true);
    expect(entries["with-file-link"].hasFolders).toBe(false);
  });

  it("dates a folder by its own time, not by its .git/index", async () => {
    // Whole seconds: some filesystems keep no finer times.
    const now = Math.floor(Date.now() / 1000) * 1000;
    const staged = mkdir("code", "staged");
    touch(path.join(staged, ".git", "index"), now - 2 * DAY);
    setTime(path.join(staged, ".git"), now - 50 * DAY);
    setTime(staged, now - 30 * DAY);
    const plain = mkdir("code", "plain");
    setTime(plain, now - 9 * DAY);

    const entries = await entriesOf("~/code");
    expect(entries.staged.changedAt).toBe(now - 30 * DAY);
    expect(entries.staged.isRepo).toBe(true);
    expect(entries.plain.changedAt).toBe(now - 9 * DAY);
  });

  it.skipIf(process.getuid?.() === 0)(
    "gives a folder it can't read as unreadable, with its parent so going up still works",
    async () => {
      const locked = mkdir("code", "locked");
      mkdir("code", "locked", "inside");
      mkdir("code", "open", "src");
      fs.chmodSync(locked, 0o000);
      try {
        expect(await listFolder("~/code/locked", home)).toEqual({
          kind: "unreadable",
          path: locked,
          display: "~/code/locked",
          parent: path.join(home, "code"),
        });
        // In its parent's list it is there, with a way in to see why.
        const entries = await entriesOf("~/code");
        expect(entries.locked).toMatchObject({ isRepo: false, hasFolders: true });
        expect(entries.open.hasFolders).toBe(true);
        // A path below it can't be checked either: it reads as unreadable too.
        expect((await listFolder("~/code/locked/inside", home)).kind).toBe("unreadable");
      } finally {
        fs.chmodSync(locked, 0o755);
      }
    }
  );

  it.skipIf(process.getuid?.() === 0)(
    "gives a folder that can be read but not searched (0400) as unreadable, not as a short list",
    async () => {
      const readOnly = mkdir("code", "read-only");
      mkdir("code", "read-only", "a");
      mkdir("code", "read-only", "b");
      fs.chmodSync(readOnly, 0o400);
      try {
        expect(await listFolder("~/code/read-only", home)).toEqual({
          kind: "unreadable",
          path: readOnly,
          display: "~/code/read-only",
          parent: path.join(home, "code"),
        });
      } finally {
        fs.chmodSync(readOnly, 0o755);
      }
    }
  );

  it("skips a folder gone between reading the list and looking at it", async () => {
    mkdir("code", "stays");
    mkdir("code", "goes");
    fsWatch.fail.set(`stat:${path.join(home, "code", "goes")}`, "ENOENT");
    expect(Object.keys(await entriesOf("~/code"))).toEqual(["stays"]);
  });

  it("skips a link whose target alone is out of reach, and lists the rest", async () => {
    mkdir("code", "stays");
    fs.symlinkSync(mkdir("elsewhere"), path.join(home, "code", "fenced"));
    fsWatch.fail.set(`stat:${path.join(home, "code", "fenced")}`, "EACCES");
    expect(Object.keys(await entriesOf("~/code"))).toEqual(["stays"]);
  });

  it("gives a folder whose list fails to read (EIO) as unreadable, and one gone meanwhile as missing", async () => {
    const broken = mkdir("code", "broken");
    fsWatch.fail.set(`readdir:${broken}`, "EIO");
    expect(await listFolder("~/code/broken", home)).toEqual({
      kind: "unreadable",
      path: broken,
      display: "~/code/broken",
      parent: path.join(home, "code"),
    });
    fsWatch.fail.set(`readdir:${broken}`, "ENOENT");
    expect((await listFolder("~/code/broken", home)).kind).toBe("missing");
  });

  it("gives a folder whose own lookup fails with a disk error as unreadable, not missing", async () => {
    const broken = mkdir("code", "broken");
    for (const code of ["EIO", "ELOOP", "EACCES"]) {
      fsWatch.fail.set(`stat:${broken}`, code);
      expect(await listFolder("~/code/broken", home)).toEqual({
        kind: "unreadable",
        path: broken,
        display: "~/code/broken",
        parent: path.join(home, "code"),
      });
    }
    for (const code of ["ENOENT", "ENOTDIR"]) {
      fsWatch.fail.set(`stat:${broken}`, code);
      expect((await listFolder("~/code/broken", home)).kind).toBe("missing");
    }
  });

  it("takes the path as given: a name ending in a space is not trimmed", async () => {
    const spaced = mkdir("code", "draft ");
    mkdir("code", "draft ", "src");
    expect(await listFolder(spaced, home)).toMatchObject({ kind: "ok", path: spaced });
    expect(await listFolder("~/code/draft ", home)).toMatchObject({
      kind: "ok",
      path: spaced,
      display: "~/code/draft ",
    });
    expect((await listFolder("~/code/draft", home)).kind).toBe("missing");
  });

  it("gives a path with no folder at it as missing", async () => {
    touch(path.join(home, "code", "notes.txt"));
    expect(await listFolder("~/code/nope", home)).toEqual({
      kind: "missing",
      path: path.join(home, "code", "nope"),
      display: "~/code/nope",
    });
    expect((await listFolder("~/code/notes.txt", home)).kind).toBe("missing");
    expect((await listFolder("~/code/notes.txt/deeper", home)).kind).toBe("missing");
  });

  it("resolves ~ and writes the home folder back as ~", async () => {
    mkdir("code", "work");
    const atHome = await listFolder("~", home);
    expect(atHome).toMatchObject({ kind: "ok", path: home, display: "~", parent: path.dirname(home) });
    expect(await listFolder("~/code/work", home)).toMatchObject({
      path: path.join(home, "code", "work"),
      display: "~/code/work",
      parent: path.join(home, "code"),
    });
    // An absolute path inside home reads the same, without its trailing slash.
    expect(await listFolder(path.join(home, "code") + "/", home)).toMatchObject({
      path: path.join(home, "code"),
      display: "~/code",
    });
  });

  it("writes a path outside home as it is, and a home-like prefix is not home", () => {
    expect(displayOf("/opt/tools", "/Users/me")).toBe("/opt/tools");
    expect(displayOf("/Users/meow/x", "/Users/me")).toBe("/Users/meow/x");
    expect(displayOf("/Users/me/x", "/Users/me/")).toBe("~/x");
    // A home of "/" would make every path "~/…".
    expect(displayOf("/opt", "/")).toBe("/opt");
  });

  it("never looks inside a folder macOS asks permission for, only at the folder itself", async () => {
    const now = Math.floor(Date.now() / 1000) * 1000;
    const desktop = mkdir("Desktop");
    touch(path.join(desktop, ".git", "index"), now - DAY);
    mkdir("Desktop", "src");
    setTime(desktop, now - 20 * DAY);
    mkdir("Documents", "notes");
    mkdir("Downloads");
    const icloud = mkdir("Library", "Mobile Documents", "com~apple~CloudDocs");
    mkdir("Library", "Caches", "app");
    mkdir("code", "app", ".git");
    const guarded = [
      desktop,
      path.join(home, "Documents"),
      path.join(home, "Downloads"),
      path.dirname(icloud),
    ];
    const lookedInside = () =>
      fsWatch.paths.filter((p) => guarded.some((g) => p.startsWith(g + path.sep)));

    const atHome = await entriesOf("~");
    expect(Object.keys(atHome).sort()).toEqual(["Desktop", "Documents", "Downloads", "code"]);
    expect(atHome.Desktop).toEqual({
      name: "Desktop",
      changedAt: now - 20 * DAY,
      isRepo: false,
      hasFolders: true,
    });
    expect(atHome.Downloads).toMatchObject({ isRepo: false, hasFolders: true });
    expect(atHome.code).toMatchObject({ hasFolders: true });

    const inLibrary = await entriesOf("~/Library");
    expect(inLibrary["Mobile Documents"]).toMatchObject({ isRepo: false, hasFolders: true });
    expect(inLibrary.Caches.hasFolders).toBe(true);
    expect(lookedInside()).toEqual([]);

    // Going into one reads it, as Finder would (and asks, as Finder would).
    expect(Object.keys(await entriesOf("~/Desktop"))).toEqual(["src"]);
    expect(lookedInside()).not.toEqual([]);
  });

  it("never looks inside a link to such a folder either, but goes in through it", async () => {
    // The temp home is under /var, itself a link to /private/var: the link's real
    // path is under the real home.
    mkdir("Documents", "notes");
    mkdir("Documents", ".git");
    mkdir("code", "app");
    const inbox = path.join(home, "code", "inbox");
    fs.symlinkSync(path.join(home, "Documents"), inbox);
    const lookedInside = () =>
      fsWatch.calls.filter((c) => {
        const target = c.slice(c.indexOf(":") + 1);
        return c === `readdir:${inbox}` || target.startsWith(inbox + path.sep);
      });

    const entries = await entriesOf("~/code");
    expect(entries.inbox).toMatchObject({ isRepo: false, hasFolders: true });
    expect(entries.app.hasFolders).toBe(false);
    expect(lookedInside()).toEqual([]);

    // Going in reads it, as for the folder itself.
    expect(Object.keys(await entriesOf("~/code/inbox"))).toEqual(["notes"]);
    expect(lookedInside()).not.toEqual([]);
  });

  it("never looks inside one reached through a link to a folder above it", async () => {
    mkdir("Documents", "notes");
    mkdir("Desktop", "src");
    mkdir("code", "app", "src");
    const myHome = path.join(home, "code", "my-home");
    fs.symlinkSync(home, myHome);
    const guarded = ["Documents", "Desktop"].map((n) => path.join(myHome, n));
    const lookedInside = () =>
      fsWatch.calls.filter((c) => {
        const target = c.slice(c.indexOf(":") + 1);
        return guarded.some((g) => c === `readdir:${g}` || target.startsWith(g + path.sep));
      });

    const entries = await entriesOf("~/code/my-home");
    expect(entries.Documents).toMatchObject({ isRepo: false, hasFolders: true });
    expect(entries.Desktop).toMatchObject({ isRepo: false, hasFolders: true });
    expect(entries.code.hasFolders).toBe(true);
    expect(lookedInside()).toEqual([]);
    // A row of the same name elsewhere is read as usual.
    mkdir("code", "Documents", "src");
    expect((await entriesOf("~/code")).Documents).toMatchObject({ hasFolders: true });
    expect(fsWatch.calls).toContain(`readdir:${path.join(home, "code", "Documents")}`);
  });

  it("never looks through a link into such a folder: not even the target's time", async () => {
    const now = Math.floor(Date.now() / 1000) * 1000;
    mkdir("Documents", "Receipts", "2026");
    mkdir("Documents", "Receipts", ".git");
    mkdir("code");
    const receipts = path.join(home, "code", "receipts");
    const relative = path.join(home, "code", "relative");
    const volume = path.join(home, "code", "photos");
    fs.symlinkSync(path.join(home, "Documents", "Receipts"), receipts);
    fs.symlinkSync(path.join("..", "Documents", "Receipts", "2026"), relative);
    fs.symlinkSync("/Volumes/Backup/photos", volume);
    for (const link of [receipts, relative, volume]) fs.lutimesSync(link, (now - 3 * DAY) / 1000, (now - 3 * DAY) / 1000);

    const entries = await entriesOf("~/code");
    for (const name of ["receipts", "relative", "photos"]) {
      expect(entries[name]).toEqual({ name, changedAt: now - 3 * DAY, isRepo: false, hasFolders: true });
    }
    const links = [receipts, relative, volume];
    expect(
      fsWatch.calls.filter((c) => {
        const [op, ...rest] = c.split(":");
        const target = rest.join(":");
        return (
          target.includes(`${path.sep}Documents`) ||
          target.startsWith("/Volumes") ||
          (links.includes(target) && op !== "readlink" && op !== "lstat")
        );
      })
    ).toEqual([]);
  });

  it("never looks through a chain of links, or a linked folder on the way, into such a folder", async () => {
    const now = Math.floor(Date.now() / 1000) * 1000;
    mkdir("Documents", "Receipts", ".git");
    mkdir("shortcuts");
    mkdir("code");
    // Two hops: code/receipts → shortcuts/receipts → Documents/Receipts.
    fs.symlinkSync(path.join(home, "Documents", "Receipts"), path.join(home, "shortcuts", "receipts"));
    const chained = path.join(home, "code", "receipts");
    fs.symlinkSync(path.join(home, "shortcuts", "receipts"), chained);
    // Through a linked folder: code/through → docs/Receipts, docs → Documents.
    fs.symlinkSync(path.join(home, "Documents"), path.join(home, "docs"));
    const through = path.join(home, "code", "through");
    fs.symlinkSync(path.join(home, "docs", "Receipts"), through);
    // A loop is never followed for long.
    const loop = path.join(home, "code", "loop");
    fs.symlinkSync("loop-back", loop);
    fs.symlinkSync("loop", path.join(home, "code", "loop-back"));
    for (const link of [chained, through, loop]) {
      fs.lutimesSync(link, (now - 4 * DAY) / 1000, (now - 4 * DAY) / 1000);
    }

    const entries = await entriesOf("~/code");
    for (const name of ["receipts", "through", "loop"]) {
      expect(entries[name]).toEqual({ name, changedAt: now - 4 * DAY, isRepo: false, hasFolders: true });
    }
    const links = [chained, through, loop];
    expect(
      fsWatch.calls.filter((c) => {
        const [op, ...rest] = c.split(":");
        const target = rest.join(":");
        return (
          target.includes(`${path.sep}Documents`) ||
          (links.includes(target) && op !== "readlink" && op !== "lstat")
        );
      })
    ).toEqual([]);
  });

  it("counts a link into such a folder as a folder inside a row, without looking through it", async () => {
    mkdir("Documents", "Receipts");
    mkdir("code", "project");
    const link = path.join(home, "code", "project", "receipts");
    fs.symlinkSync(path.join(home, "Documents", "Receipts"), link);
    // Even a link to a file there: it can't be known without looking.
    touch(path.join(home, "Documents", "receipt.pdf"));
    mkdir("code", "pdf-only");
    fs.symlinkSync(path.join(home, "Documents", "receipt.pdf"), path.join(home, "code", "pdf-only", "receipt"));

    const entries = await entriesOf("~/code");
    expect(entries.project).toMatchObject({ isRepo: false, hasFolders: true });
    expect(entries["pdf-only"].hasFolders).toBe(true);
    expect(fsWatch.calls.filter((c) => c.includes(`${path.sep}Documents`))).toEqual([]);
    expect(fsWatch.calls).not.toContain(`stat:${link}`);
  });

  it("counts a .git link into such a folder as a repo, without looking through it", async () => {
    mkdir("Documents", "project-git");
    mkdir("code", "project", "src");
    const git = path.join(home, "code", "project", ".git");
    fs.symlinkSync(path.join(home, "Documents", "project-git"), git);
    expect((await entriesOf("~/code")).project).toMatchObject({ isRepo: true, hasFolders: true });
    expect(fsWatch.calls.filter((c) => c.includes(`${path.sep}Documents`))).toEqual([]);
    expect(fsWatch.calls).not.toContain(`stat:${git}`);
  });

  it("reads a link within the folder macOS asked about when listing inside it", async () => {
    mkdir("Documents", "Receipts", ".git");
    fs.symlinkSync(path.join(home, "Documents", "Receipts"), path.join(home, "Documents", "current"));
    fs.symlinkSync("Receipts", path.join(home, "Documents", "relative"));
    const entries = await entriesOf("~/Documents");
    expect(entries.current.isRepo).toBe(true);
    expect(entries.relative.isRepo).toBe(true);
  });

  it("doesn't look inside a link whose real path can't be found", async () => {
    mkdir("elsewhere", "project", "src");
    const linked = path.join(home, "code", "linked");
    mkdir("code");
    fs.symlinkSync(path.join(home, "elsewhere", "project"), linked);
    fsWatch.fail.set(`realpath:${linked}`, "EIO");
    expect((await entriesOf("~/code")).linked).toMatchObject({ isRepo: false, hasFolders: true });
    expect(fsWatch.calls).not.toContain(`readdir:${linked}`);
  });

  it("treats each volume under /Volumes as asking permission, and nothing below it", () => {
    expect(isPrivacyProtected("/Volumes/Backup", home)).toBe(true);
    expect(isPrivacyProtected("/Volumes", home)).toBe(false);
    expect(isPrivacyProtected("/Volumes/Backup/photos", home)).toBe(false);
    expect(isPrivacyProtected("/VolumesX/a", home)).toBe(false);
    expect(isPrivacyProtected(path.join(home, "code", "Desktop"), home)).toBe(false);
    expect(isPrivacyProtected(path.join(home, "Library"), home)).toBe(false);
  });

  it("hides Library in the home folder only, as Finder does", async () => {
    mkdir("Library", "Caches");
    mkdir("code", "Library");
    mkdir("code", "Libraryish");
    expect(Object.keys(await entriesOf("~"))).toEqual(["code"]);
    expect(Object.keys(await entriesOf("~/code")).sort()).toEqual(["Library", "Libraryish"]);
    // However the home folder is reached.
    fs.symlinkSync(home, path.join(home, "code", "my-home"));
    expect(Object.keys(await entriesOf("~/code/my-home"))).toEqual(["code"]);
  });

  it("has no parent at the disk's root", async () => {
    const root = await listFolder("/", home);
    expect(root.kind).not.toBe("missing");
    expect(root).toMatchObject({ path: "/", display: "/", parent: null });
  });

  it("lists 500 subfolders within 200 ms", async () => {
    const big = mkdir("big");
    const now = Date.now();
    for (let i = 0; i < 500; i++) {
      const repo = path.join(big, `project-${String(i).padStart(3, "0")}`);
      fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
      fs.mkdirSync(path.join(repo, "src"));
      fs.mkdirSync(path.join(repo, "node_modules"));
      fs.writeFileSync(path.join(repo, ".git", "index"), "");
      fs.writeFileSync(path.join(repo, "package.json"), "{}");
      setTime(repo, now - i * DAY);
    }
    // The best of three, so a test run busy elsewhere doesn't read as a slow listing.
    let took = Infinity;
    let listing = await listFolder(big, home);
    for (let run = 0; run < 3; run++) {
      const started = performance.now();
      listing = await listFolder(big, home);
      took = Math.min(took, performance.now() - started);
    }
    expect(listing.kind === "ok" && listing.entries.length).toBe(500);
    expect(listing.kind === "ok" && listing.entries.every((e) => e.isRepo && e.hasFolders)).toBe(
      true
    );
    expect(took).toBeLessThan(200);
  });
});

describe("where the system picker opens", () => {
  it("is the browser's folder exactly, a name ending in a space included", async () => {
    const spaced = mkdir("code", "draft ");
    const plain = mkdir("code", "draft");
    expect(await pickerStart(spaced, true, home)).toBe(spaced);
    expect(await pickerStart("~/code/draft ", true, home)).toBe(spaced);
    expect(await pickerStart(plain, true, home)).toBe(plain);
  });

  it("reads text with no folder as given as typed, trimmed", async () => {
    const work = mkdir("code", "work");
    touch(path.join(home, "code", "notes.txt"));
    expect(await pickerStart("~/code/work ", true, home)).toBe(work);
    expect(await pickerStart(" ~/code/work\n", true, home)).toBe(work);
    expect(await pickerStart("~/code/nope", true, home)).toBe(path.join(home, "code", "nope"));
    expect(await pickerStart("code/work", true, home)).toBe(work);
  });

  it("is Clone into's text as typed, trimmed, as the clone reads it, even beside a folder ending in a space", async () => {
    mkdir("code", "draft ");
    const plain = mkdir("code", "draft");
    expect(await pickerStart("~/code/draft ", false, home)).toBe(plain);
    expect(await pickerStart("  ~/code/draft", false, home)).toBe(plain);
    expect(await pickerStart("~", false, home)).toBe(home);
  });
});

describe("where the browser starts", () => {
  it("is the home folder before the first pick", async () => {
    expect(await browseStart(home)).toBe(home);
    expect(await rememberedStart()).toBeNull();
    expect(fs.existsSync(settingsFile)).toBe(false);
  });

  it("is the folder the picked one is in, kept in settings.json across a reload", async () => {
    const work = mkdir("code", "work");
    mkdir("code", "work", "app");
    rememberPick(path.join(work, "app"), home);
    expect(await browseStart(home)).toBe(work);
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8")).lastPickedParent).toBe(work);

    // A restart: both modules read afresh from the same userData.
    vi.resetModules();
    const again = await import("./folder-list");
    expect(await again.browseStart(home)).toBe(work);
  });

  it("takes a ~ path as listFolder does", async () => {
    const study = mkdir("code", "study");
    rememberPick("~/code/study/rust-book", home);
    expect(await browseStart(home)).toBe(study);
  });

  it("keeps the other settings as they were", async () => {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(
      settingsFile,
      JSON.stringify({ theme: "dark", dropFolders: { "/a": "/a/inbox" } })
    );
    rememberPick(path.join(mkdir("code"), "app"), home);
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8"))).toMatchObject({
      theme: "dark",
      dropFolders: { "/a": "/a/inbox" },
      lastPickedParent: path.join(home, "code"),
    });
  });

  it("falls back to the nearest folder above that exists, without forgetting the saved one", async () => {
    const deep = mkdir("code", "work", "team", "repos");
    rememberPick(path.join(deep, "app"), home);
    fs.rmSync(path.join(home, "code", "work", "team"), { recursive: true });
    expect(await browseStart(home)).toBe(path.join(home, "code", "work"));
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8")).lastPickedParent).toBe(deep);

    // Back again (a drive plugged in again), it is used again.
    fs.mkdirSync(deep, { recursive: true });
    expect(await browseStart(home)).toBe(deep);

    // A file where the folder was is not a folder to open in.
    fs.rmSync(path.join(home, "code", "work"), { recursive: true });
    touch(path.join(home, "code", "work"));
    expect(await browseStart(home)).toBe(path.join(home, "code"));
  });

  it("ignores a saved start that is not an absolute path", async () => {
    fs.writeFileSync(settingsFile, JSON.stringify({ lastPickedParent: "code/work" }));
    expect(await browseStart(home)).toBe(home);
    fs.writeFileSync(settingsFile, JSON.stringify({ lastPickedParent: 42 }));
    expect(await browseStart(home)).toBe(home);
  });

  it("refuses an empty pick, saving nothing", () => {
    expect(() => rememberPick("", home)).toThrow(TypeError);
    expect(() => rememberPick(7 as never, home)).toThrow(TypeError);
    expect(fs.existsSync(settingsFile)).toBe(false);
  });
});

describe("what the browser writes", () => {
  it("is settings.json and nothing else", async () => {
    mkdir("code", "work", "app", ".git");
    touch(path.join(home, "code", "work", "app", ".git", "index"));
    mkdir("code", "work", "lib", "src");
    fs.mkdirSync(userData, { recursive: true });
    const before = snapshot(home);
    const userDataBefore = fs.readdirSync(userData);

    await listFolder("~", home);
    await listFolder("~/code/work", home);
    await listFolder("~/code/work/app", home);
    await browseStart(home);
    rememberPick("~/code/work/app", home);
    await browseStart(home);

    expect(snapshot(home)).toEqual(before);
    expect(fs.readdirSync(userData).sort()).toEqual([...userDataBefore, "settings.json"].sort());
  });
});
