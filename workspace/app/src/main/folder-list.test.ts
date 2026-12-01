// The New dialog's folder browser: what one folder lists, and where the browser
// starts. Everything runs in temp folders: a made-up home folder passed in, and a
// temp userData behind settings-store, never the real HOME or the real settings.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

// A space on purpose, like the real "Application Support".
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "multicode folders-"));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "multicode home-"));

vi.mock("electron", () => ({
  app: { getPath: () => userData },
}));

const { browseStart, displayOf, listFolder, rememberPick, rememberedStart } = await import(
  "./folder-list"
);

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

  it("dates a folder by the newer of its own time and its .git/index", async () => {
    // Whole seconds: some filesystems keep no finer times.
    const now = Math.floor(Date.now() / 1000) * 1000;
    const staged = mkdir("code", "staged");
    touch(path.join(staged, ".git", "index"), now - 2 * DAY);
    setTime(path.join(staged, ".git"), now - 50 * DAY);
    setTime(staged, now - 30 * DAY);
    const touched = mkdir("code", "touched");
    touch(path.join(touched, ".git", "index"), now - 40 * DAY);
    setTime(touched, now - 3 * DAY);
    const plain = mkdir("code", "plain");
    setTime(plain, now - 9 * DAY);

    const entries = await entriesOf("~/code");
    expect(entries.staged.changedAt).toBe(now - 2 * DAY);
    expect(entries.touched.changedAt).toBe(now - 3 * DAY);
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
    expect(() => rememberPick("   ", home)).toThrow(TypeError);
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
