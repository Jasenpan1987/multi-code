// The secretary's settings: the two new fields round-trip through settings.json,
// and the speech key lives only in its own 0600 file. Whatever the renderer gets
// back (settings-get and every secretary:* reply) must not contain the key.
// Each project's default drop folder rides in the same file.
// So does the sidebar's fold state (epic projects), which writes the file on every
// click, so the file is written through a temp file and a rename. And the sidebar's
// width, which a drag of its edge sets.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { EMPTY_FOLD } from "../shared/projectGroups";

// A space on purpose, like the real "Application Support".
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "multicode settings-"));

vi.mock("electron", () => ({
  app: { getPath: () => userData },
}));

const {
  loadSettings,
  saveSettings,
  loadSecretarySettings,
  loadSpeechServer,
  setSecretaryMode,
  setSpeechServer,
  loadDropFolder,
  setDropFolder,
  loadSidebarFold,
  setSidebarFold,
  setSidebarWidth,
} = await import("./settings-store");

const settingsFile = path.join(userData, "settings.json");
const keyFile = path.join(userData, "speech-key");
const KEY = "sk-live-9f8e7d6c5b4a3210";
const modeOf = (file: string) => (fs.statSync(file).mode & 0o777).toString(8);

beforeEach(() => {
  fs.rmSync(settingsFile, { force: true });
  fs.rmSync(keyFile, { force: true });
});

afterAll(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

describe("secretary settings", () => {
  it("default to off, no server, no key", () => {
    expect(loadSettings()).toEqual({
      theme: "light",
      remoteEnabled: false,
      secretaryMode: false,
      speechServerUrl: "",
      dropFolders: {},
      lastPickedParent: null,
      sidebarFold: EMPTY_FOLD,
      sidebarWidth: 240,
    });
    expect(loadSecretarySettings()).toEqual({
      secretaryMode: false,
      speechServerUrl: "",
      hasSpeechKey: false,
    });
    expect(loadSpeechServer()).toEqual({ url: "", key: "" });
  });

  it("keep Secretary Mode across a reload without touching other settings", () => {
    saveSettings({ ...loadSettings(), theme: "dark", remoteEnabled: true });
    expect(setSecretaryMode(true).secretaryMode).toBe(true);
    expect(loadSettings()).toMatchObject({
      theme: "dark",
      remoteEnabled: true,
      secretaryMode: true,
    });
    expect(setSecretaryMode(false).secretaryMode).toBe(false);
    expect(loadSettings().secretaryMode).toBe(false);
  });

  it("only take a real true or a string from settings.json", () => {
    fs.writeFileSync(
      settingsFile,
      JSON.stringify({ secretaryMode: "yes", speechServerUrl: 42, speechKey: KEY })
    );
    expect(loadSettings()).toEqual({
      theme: "light",
      remoteEnabled: false,
      secretaryMode: false,
      speechServerUrl: "",
      dropFolders: {},
      lastPickedParent: null,
      sidebarFold: EMPTY_FOLD,
      sidebarWidth: 240,
    });
  });
});

describe("drop folders", () => {
  it("default to none, for an old settings.json too", () => {
    expect(loadSettings().dropFolders).toEqual({});
    fs.writeFileSync(settingsFile, JSON.stringify({ theme: "dark" }));
    expect(loadSettings().dropFolders).toEqual({});
    expect(loadDropFolder("/Users/me/code/app")).toBeNull();
  });

  it("keep only entries whose folder is an absolute path", () => {
    fs.writeFileSync(
      settingsFile,
      JSON.stringify({
        dropFolders: {
          "/Users/me/code/app": "/Users/me/code/app/docs/inbox",
          "/Users/me/code/num": 42,
          "/Users/me/code/rel": "docs/inbox",
          "/Users/me/code/empty": "",
          "/Users/me/code/obj": { path: "/x" },
        },
      })
    );
    expect(loadSettings().dropFolders).toEqual({
      "/Users/me/code/app": "/Users/me/code/app/docs/inbox",
    });
  });

  it("are dropped whole when the field is not an object", () => {
    for (const bad of ["/x", 7, null, ["/a", "/b"]]) {
      fs.writeFileSync(settingsFile, JSON.stringify({ dropFolders: bad }));
      expect(loadSettings().dropFolders).toEqual({});
    }
  });

  it("save next to the other settings and the other projects, and survive a reload", () => {
    saveSettings({ ...loadSettings(), theme: "sepia", remoteEnabled: true });
    setSecretaryMode(true);
    setDropFolder("/Users/me/code/a", "/Users/me/code/a/inbox");
    setDropFolder("/Users/me/code/b", "/Users/me/Downloads");
    setDropFolder("/Users/me/code/a", "/Users/me/code/a/docs/sources");

    expect(loadSettings()).toMatchObject({
      theme: "sepia",
      remoteEnabled: true,
      secretaryMode: true,
      dropFolders: {
        "/Users/me/code/a": "/Users/me/code/a/docs/sources",
        "/Users/me/code/b": "/Users/me/Downloads",
      },
    });
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8")).dropFolders).toEqual({
      "/Users/me/code/a": "/Users/me/code/a/docs/sources",
      "/Users/me/code/b": "/Users/me/Downloads",
    });
    // And the other way: the theme handler's merge keeps them.
    saveSettings({ ...loadSettings(), theme: "dark" });
    expect(loadDropFolder("/Users/me/code/b")).toBe("/Users/me/Downloads");
  });

  it("are keyed by the directory string exactly", () => {
    setDropFolder("/Users/me/code/a", "/Users/me/code/a/inbox");
    expect(loadDropFolder("/Users/me/code/a/")).toBeNull();
    expect(loadDropFolder("/Users/me/code")).toBeNull();
    // A key that names something on every object is still only an entry.
    expect(loadDropFolder("constructor")).toBeNull();
    setDropFolder("__proto__", "/tmp/x");
    expect(loadDropFolder("__proto__")).toBe("/tmp/x");
    expect(loadDropFolder("/Users/me/code/a")).toBe("/Users/me/code/a/inbox");
  });

  it("refuse a folder that is not an absolute path, saving nothing", () => {
    expect(() => setDropFolder("/Users/me/code/a", "inbox")).toThrow();
    expect(() => setDropFolder("/Users/me/code/a", 7 as never)).toThrow();
    expect(() => setDropFolder("", "/tmp/x")).toThrow();
    expect(fs.existsSync(settingsFile)).toBe(false);
  });

  it("never let a caller's change reach the defaults", () => {
    loadSettings().dropFolders["/x"] = "/y";
    expect(loadSettings().dropFolders).toEqual({});
  });
});

describe("sidebar folds", () => {
  const FOLD = {
    folded: ["/Users/me/code/shop", "/Users/me/code/api"],
    stoppedShown: ["/Users/me/code/api"],
    stoppedProjectsOpen: true,
  };

  it("default to nothing folded and Stopped projects closed, for an old settings.json too", () => {
    expect(loadSidebarFold()).toEqual(EMPTY_FOLD);
    fs.writeFileSync(settingsFile, JSON.stringify({ theme: "dark" }));
    expect(loadSidebarFold()).toEqual(EMPTY_FOLD);
    fs.writeFileSync(settingsFile, "{ not json");
    expect(loadSidebarFold()).toEqual(EMPTY_FOLD);
  });

  it("survive a reload, next to the other settings", async () => {
    saveSettings({ ...loadSettings(), theme: "sepia" });
    setDropFolder("/Users/me/code/shop", "/Users/me/code/shop/inbox");
    expect(setSidebarFold(FOLD)).toEqual(FOLD);

    // A fresh module reads the file again, as the next launch does.
    vi.resetModules();
    const fresh = await import("./settings-store");
    expect(fresh.loadSidebarFold()).toEqual(FOLD);
    expect(fresh.loadSettings()).toMatchObject({
      theme: "sepia",
      dropFolders: { "/Users/me/code/shop": "/Users/me/code/shop/inbox" },
    });
    // And the other way: the theme handler's merge and a drop folder keep them.
    saveSettings({ ...loadSettings(), theme: "dark" });
    setDropFolder("/Users/me/code/api", "/Users/me/Downloads");
    expect(loadSidebarFold()).toEqual(FOLD);
  });

  it("fall back to the default when the field on disk is not an object", () => {
    for (const bad of ["/x", 7, null, true, ["/Users/me/code/shop"]]) {
      fs.writeFileSync(settingsFile, JSON.stringify({ sidebarFold: bad }));
      expect(loadSidebarFold()).toEqual(EMPTY_FOLD);
    }
  });

  it("keep only folder strings from disk, each once, and only a real true", () => {
    fs.writeFileSync(
      settingsFile,
      JSON.stringify({
        sidebarFold: {
          folded: ["/a", 3, "", null, { cwd: "/b" }, "/a", "/c"],
          stoppedShown: "/a",
          stoppedProjectsOpen: "yes",
        },
      })
    );
    expect(loadSidebarFold()).toEqual({
      folded: ["/a", "/c"],
      stoppedShown: [],
      stoppedProjectsOpen: false,
    });
  });

  it("set the whole state, cleaned the same way, and return what was saved", () => {
    setSidebarFold(FOLD);
    const saved = setSidebarFold({
      folded: ["/a", 7, "/a"],
      stoppedShown: null,
      stoppedProjectsOpen: 1,
    } as never);

    expect(saved).toEqual({ folded: ["/a"], stoppedShown: [], stoppedProjectsOpen: false });
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8")).sidebarFold).toEqual(saved);
    expect(loadSidebarFold()).toEqual(saved);
  });

  it("refuse a set that is not a fold state at all, keeping the saved one", () => {
    expect(() => setSidebarFold(null)).toThrow(TypeError);
    expect(fs.existsSync(settingsFile)).toBe(false);

    setSidebarFold(FOLD);
    for (const bad of [undefined, "x", 7, ["/Users/me/code/shop"]]) {
      expect(() => setSidebarFold(bad)).toThrow(TypeError);
    }
    expect(loadSidebarFold()).toEqual(FOLD);
  });
});

describe("sidebar width", () => {
  it("defaults to 240, for an old settings.json and a torn one too", () => {
    expect(loadSettings().sidebarWidth).toBe(240);
    fs.writeFileSync(settingsFile, JSON.stringify({ theme: "dark" }));
    expect(loadSettings().sidebarWidth).toBe(240);
    fs.writeFileSync(settingsFile, "{ not json");
    expect(loadSettings().sidebarWidth).toBe(240);
  });

  it("falls back to 240 for anything on disk that is not a finite number", () => {
    // NaN and Infinity can't be written as JSON; they arrive as null.
    for (const bad of ["300", null, true, [300], { width: 300 }, NaN, Infinity]) {
      fs.writeFileSync(settingsFile, JSON.stringify({ sidebarWidth: bad }));
      expect(loadSettings().sidebarWidth).toBe(240);
    }
  });

  it("holds a number on disk between 180 and 480, in whole pixels", () => {
    const read = (width: number) => {
      fs.writeFileSync(settingsFile, JSON.stringify({ sidebarWidth: width }));
      return loadSettings().sidebarWidth;
    };
    expect(read(320)).toBe(320);
    expect(read(180)).toBe(180);
    expect(read(480)).toBe(480);
    expect(read(100)).toBe(180);
    expect(read(-5)).toBe(180);
    expect(read(9000)).toBe(480);
    expect(read(301.6)).toBe(302);
  });

  it("saves next to the other settings and survives a reload", async () => {
    saveSettings({ ...loadSettings(), theme: "sepia" });
    setDropFolder("/Users/me/code/shop", "/Users/me/code/shop/inbox");
    expect(setSidebarWidth(320)).toBe(320);
    expect(JSON.parse(fs.readFileSync(settingsFile, "utf8")).sidebarWidth).toBe(320);

    vi.resetModules();
    const fresh = await import("./settings-store");
    expect(fresh.loadSettings()).toMatchObject({
      theme: "sepia",
      sidebarWidth: 320,
      dropFolders: { "/Users/me/code/shop": "/Users/me/code/shop/inbox" },
    });
    // And the other way: the theme handler's merge keeps it.
    saveSettings({ ...loadSettings(), theme: "dark" });
    expect(loadSettings().sidebarWidth).toBe(320);
  });

  it("holds a set width between the limits and returns what was saved", () => {
    expect(setSidebarWidth(40)).toBe(180);
    expect(loadSettings().sidebarWidth).toBe(180);
    expect(setSidebarWidth(1200)).toBe(480);
    expect(loadSettings().sidebarWidth).toBe(480);
    expect(setSidebarWidth(255.4)).toBe(255);
  });

  it("refuses a set that is not a finite number, keeping the saved width", () => {
    expect(() => setSidebarWidth("300")).toThrow(TypeError);
    expect(fs.existsSync(settingsFile)).toBe(false);

    setSidebarWidth(300);
    for (const bad of [undefined, null, NaN, Infinity, "wide", { width: 400 }]) {
      expect(() => setSidebarWidth(bad)).toThrow(TypeError);
    }
    expect(loadSettings().sidebarWidth).toBe(300);
  });
});

describe("saveSettings", () => {
  const leftovers = () => fs.readdirSync(userData).filter((f) => f.endsWith(".tmp"));
  const onDisk = () => JSON.parse(fs.readFileSync(settingsFile, "utf8"));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes what loadSettings reads back, and leaves no temporary file", () => {
    saveSettings({ ...loadSettings(), theme: "dark" });
    setSidebarFold({ folded: ["/Users/me/code/shop"], stoppedShown: [], stoppedProjectsOpen: true });
    expect(loadSettings()).toMatchObject({ theme: "dark", sidebarFold: { stoppedProjectsOpen: true } });
    expect(leftovers()).toEqual([]);
  });

  it("keeps the old file whole when the write fails partway", () => {
    saveSettings({ ...loadSettings(), theme: "sepia", remoteEnabled: true });
    setDropFolder("/Users/me/code/shop", "/Users/me/code/shop/inbox");
    const before = onDisk();
    const real = fs.writeFileSync;
    vi.spyOn(fs, "writeFileSync").mockImplementation((file, data, ...rest) => {
      // Half the bytes land, then the disk is full.
      real(file, String(data).slice(0, 10), ...(rest as []));
      throw new Error("ENOSPC: no space left on device");
    });

    expect(() =>
      setSidebarFold({ folded: ["/Users/me/code/shop"], stoppedShown: [], stoppedProjectsOpen: false })
    ).toThrow("ENOSPC");
    vi.restoreAllMocks();
    expect(onDisk()).toEqual(before);
    expect(loadSettings()).toMatchObject({ theme: "sepia", remoteEnabled: true });
    expect(loadSidebarFold()).toEqual(EMPTY_FOLD);
    expect(leftovers()).toEqual([]);
  });

  it("keeps the old file whole when the rename fails, leaving nothing behind", () => {
    saveSettings({ ...loadSettings(), theme: "dark" });
    const before = onDisk();
    vi.spyOn(fs, "renameSync").mockImplementation(() => {
      throw new Error("EACCES");
    });

    expect(() => saveSettings({ ...loadSettings(), theme: "sepia" })).toThrow("EACCES");
    vi.restoreAllMocks();
    expect(onDisk()).toEqual(before);
    expect(leftovers()).toEqual([]);
  });

  it("reports the save's own error when the tidying fails too", () => {
    saveSettings(loadSettings());
    vi.spyOn(fs, "renameSync").mockImplementation(() => {
      throw new Error("EACCES: rename");
    });
    const realRm = fs.rmSync;
    let rmCalls = 0;
    vi.spyOn(fs, "rmSync").mockImplementation((...args) => {
      // The first call clears a leftover before the write; the second tidies up.
      if (++rmCalls > 1) throw new Error("EROFS: rm");
      realRm(...(args as Parameters<typeof fs.rmSync>));
    });

    expect(() => saveSettings({ ...loadSettings(), theme: "dark" })).toThrow("EACCES: rename");
    vi.restoreAllMocks();
    for (const f of leftovers()) fs.rmSync(path.join(userData, f));
  });

  it("keeps an owner-only file owner-only", () => {
    saveSettings(loadSettings());
    fs.chmodSync(settingsFile, 0o600);
    saveSettings({ ...loadSettings(), theme: "dark" });
    expect(modeOf(settingsFile)).toBe("600");
  });
});

describe("setSpeechServer", () => {
  it("writes the key to its own 0600 file and never into settings.json", () => {
    const reply = setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });

    expect(reply).toEqual({
      secretaryMode: false,
      speechServerUrl: "https://tts.example.com",
      hasSpeechKey: true,
    });
    expect(fs.readFileSync(keyFile, "utf8")).toBe(KEY);
    expect(modeOf(keyFile)).toBe("600");
    expect(fs.readFileSync(settingsFile, "utf8")).not.toContain(KEY);
    expect(loadSpeechServer()).toEqual({ url: "https://tts.example.com", key: KEY });
  });

  it("never hands the key back to the renderer", () => {
    const replies = [
      setSpeechServer("https://tts.example.com", { kind: "set", key: KEY }),
      setSecretaryMode(true),
      loadSecretarySettings(),
      loadSettings(),
      setSpeechServer("https://tts.example.com", { kind: "unchanged" }),
    ];
    for (const reply of replies) expect(JSON.stringify(reply)).not.toContain(KEY);
  });

  it("tightens a key file that was world-readable", () => {
    fs.writeFileSync(keyFile, "old", { mode: 0o644 });
    fs.chmodSync(keyFile, 0o644);
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    expect(modeOf(keyFile)).toBe("600");
    expect(fs.readFileSync(keyFile, "utf8")).toBe(KEY);
  });

  it("keeps the key on unchanged and on a blank set at the same server, and removes it on clear", () => {
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });

    setSpeechServer("https://tts.example.com/v1/", { kind: "unchanged" });
    expect(loadSpeechServer()).toEqual({ url: "https://tts.example.com", key: KEY });

    setSpeechServer("https://tts.example.com", { kind: "set", key: "   " });
    expect(loadSpeechServer().key).toBe(KEY);

    const reply = setSpeechServer("https://tts.example.com", { kind: "clear" });
    expect(reply.hasSpeechKey).toBe(false);
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it("drops the key when the address moves to another server without a new key", () => {
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    const reply = setSpeechServer("https://attacker.example", { kind: "unchanged" });
    expect(reply).toMatchObject({ speechServerUrl: "https://attacker.example", hasSpeechKey: false });
    expect(loadSpeechServer().key).toBe("");
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it("drops the key on another port or scheme too, since that is another server", () => {
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    expect(setSpeechServer("https://tts.example.com:8443", { kind: "unchanged" }).hasSpeechKey).toBe(false);
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    expect(setSpeechServer("http://tts.example.com", { kind: "unchanged" }).hasSpeechKey).toBe(false);
  });

  it("never pairs a new key with the old server when saving the address fails", () => {
    setSpeechServer("https://a.example", { kind: "set", key: KEY });
    // settings.json can't be written: a directory stands in its place.
    const settingsFile = path.join(userData, "settings.json");
    const saved = fs.readFileSync(settingsFile, "utf8");
    fs.rmSync(settingsFile);
    fs.mkdirSync(settingsFile);
    try {
      expect(() =>
        setSpeechServer("https://b.example", { kind: "set", key: "sk-b-key" })
      ).toThrow();
      expect(fs.existsSync(keyFile) ? fs.readFileSync(keyFile, "utf8") : "").not.toBe("sk-b-key");
    } finally {
      fs.rmSync(settingsFile, { recursive: true });
      fs.writeFileSync(settingsFile, saved);
    }
    // A's address is still the saved one, and B's key went nowhere near it.
    expect(loadSpeechServer()).toEqual({ url: "https://a.example", key: "" });
  });

  it("keeps a key given with the move", () => {
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    setSpeechServer("https://other.example.com", { kind: "set", key: "sk-other-key" });
    expect(loadSpeechServer()).toEqual({ url: "https://other.example.com", key: "sk-other-key" });
  });

  it("allows an empty address, which means text only, and forgets the key with it", () => {
    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });
    const reply = setSpeechServer("", { kind: "unchanged" });
    expect(reply).toMatchObject({ speechServerUrl: "", hasSpeechKey: false });
    // Coming back from "" is a move too: no key rides along to whatever is set next.
    expect(setSpeechServer("https://attacker.example", { kind: "unchanged" }).hasSpeechKey).toBe(false);
  });

  it("writes the key through a fresh file, replacing a planted one rather than writing into it", () => {
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, "planted", { mode: 0o644 });
    const elsewhere = path.join(path.dirname(keyFile), "planted-target");
    fs.writeFileSync(elsewhere, "untouched");
    fs.rmSync(keyFile);
    fs.symlinkSync(elsewhere, keyFile);

    setSpeechServer("https://tts.example.com", { kind: "set", key: KEY });

    expect(fs.lstatSync(keyFile).isSymbolicLink()).toBe(false);
    expect(fs.statSync(keyFile).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(keyFile, "utf8")).toBe(KEY);
    expect(fs.readFileSync(elsewhere, "utf8")).toBe("untouched");
    expect(fs.readdirSync(path.dirname(keyFile)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("trims a pasted key and normalizes the address", () => {
    setSpeechServer("  https://tts.example.com/v1/ ", { kind: "set", key: `  ${KEY}\n` });
    expect(loadSpeechServer()).toEqual({ url: "https://tts.example.com", key: KEY });
  });

  it("refuses a key with spaces or control characters, without echoing it", () => {
    const bad = "sk-has a-space";
    expect(() =>
      setSpeechServer("https://tts.example.com", { kind: "set", key: bad })
    ).toThrow(/printable/);
    try {
      setSpeechServer("https://tts.example.com", { kind: "set", key: bad });
    } catch (err) {
      expect(String(err)).not.toContain(bad);
    }
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it("refuses a malformed change rather than guessing", () => {
    expect(() =>
      setSpeechServer("https://tts.example.com", { kind: "nope" } as never)
    ).toThrow();
    expect(() => setSpeechServer("https://tts.example.com", null as never)).toThrow();
    expect(() => setSpeechServer(7 as never, { kind: "unchanged" })).toThrow();
    expect(fs.existsSync(settingsFile)).toBe(false);
  });
});
