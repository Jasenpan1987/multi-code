// The quit question (rough-edges Story 4): with a session still working, a quit asks
// first, as a sheet on the Multi-Code window, brought back first when it is minimized
// or hidden. Only with no window at all does it show as a box of its own. A second
// quit while it asks brings the window and its sheet to the front.

import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

interface FakeWindow {
  minimized: boolean;
  calls: string[];
  isDestroyed: () => boolean;
  isMinimized: () => boolean;
  restore: () => void;
  show: () => void;
  focus: () => void;
}

const h = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  windows: [] as FakeWindow[],
  unfinished: [] as { id: string; name: string; state: "busy" | "blocked" }[],
  // Each showMessageBox call: its parent (undefined for none) and how to answer it.
  boxes: [] as { parent: unknown; answer: (response: number) => void }[],
  order: [] as string[],
  quits: 0,
  cleanups: 0,
  // What claimContacts answers: false when another Multi-Code holds the lock beside
  // this userData folder's contacts.json.
  lock: true,
  lockCalls: 0,
  restoreSkipped: [] as string[],
}));

vi.mock("electron", () => ({
  app: {
    on: (name: string, handler: Handler) => h.handlers.set(name, handler),
    // Never ready: these tests drive the quit only, with windows of their own.
    whenReady: () => new Promise(() => {}),
    focus: () => h.order.push("app.focus"),
    quit: () => {
      h.quits++;
      h.handlers.get("before-quit")?.({ preventDefault: () => {} });
    },
    isPackaged: true,
  },
  BrowserWindow: { getAllWindows: () => h.windows },
  dialog: {
    showMessageBox: (...args: unknown[]) => {
      // (options) or (window, options).
      const parent = args.length > 1 ? args[0] : undefined;
      h.order.push("dialog");
      return new Promise<{ response: number }>((resolve) => {
        h.boxes.push({ parent, answer: (response) => resolve({ response }) });
      });
    },
  },
  nativeImage: {},
  shell: {},
}));

vi.mock("./process-manager", () => ({
  processManager: {
    unfinishedInstances: () => h.unfinished,
    cleanup: () => {
      h.cleanups++;
    },
    setMainWindow: () => {},
    skipRestore: (reason: string) => {
      h.restoreSkipped.push(reason);
    },
  },
}));
vi.mock("./shell-manager", () => ({ shellManager: { cleanup: () => {}, setMainWindow: () => {} } }));
vi.mock("./ipc-handlers", () => ({ registerIpcHandlers: () => {} }));
vi.mock("./mdimg-protocol", () => ({
  registerMdimgSchemePrivileged: () => {},
  registerMdimgProtocol: () => {},
}));
vi.mock("./remote", () => ({ initRemote: () => {}, shutdownRemote: async () => {} }));
vi.mock("./alert-server", () => ({
  startAlertServer: async () => {},
  shutdownAlertServer: async () => {},
}));
vi.mock("./secretary", () => ({ secretary: { start: () => {}, stop: () => {} } }));
vi.mock("./settings-store", () => ({ loadSettings: () => ({}) }));
vi.mock("./dev-icon", () => ({ paintDevSash: () => {} }));
vi.mock("./new-project", () => ({ abortCloneForQuit: () => {} }));
vi.mock("./store", () => ({
  claimContacts: () => {
    h.lockCalls++;
    return h.lock;
  },
}));

function fakeWindow(minimized = false): FakeWindow {
  const win: FakeWindow = {
    minimized,
    calls: [],
    isDestroyed: () => false,
    isMinimized: () => win.minimized,
    restore: () => {
      win.minimized = false;
      win.calls.push("restore");
      h.order.push("restore");
    },
    show: () => {
      win.calls.push("show");
      h.order.push("show");
    },
    focus: () => {
      win.calls.push("focus");
      h.order.push("focus");
    },
  };
  return win;
}

// A quit request, as Cmd+Q or the Dock's Quit makes one. True when it went through.
function requestQuit(): boolean {
  let prevented = false;
  h.handlers.get("before-quit")?.({ preventDefault: () => (prevented = true) });
  return !prevented;
}

// Lets the awaited answer run on.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// A fresh app per test: a confirmed quit stays confirmed for the rest of a run.
beforeEach(async () => {
  vi.resetModules();
  h.handlers.clear();
  h.lockCalls = 0;
  h.restoreSkipped = [];
  await import("./index");
  h.windows = [];
  h.unfinished = [];
  h.boxes = [];
  h.order = [];
  h.quits = 0;
  h.cleanups = 0;
});

describe("the quit question", () => {
  it("asks nothing when no session works", () => {
    h.windows = [fakeWindow()];
    expect(requestQuit()).toBe(true);
    expect(h.boxes).toHaveLength(0);
    expect(h.cleanups).toBe(1);
  });

  it("opens as a sheet on the window, after showing and focusing it", async () => {
    const win = fakeWindow();
    h.windows = [win];
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    expect(requestQuit()).toBe(false);
    await settle();
    expect(h.boxes).toHaveLength(1);
    expect(h.boxes[0].parent).toBe(win);
    expect(win.calls).toEqual(["show", "focus"]);
    // Shown before the sheet goes on it: a sheet on a hidden window is never seen.
    expect(h.order.indexOf("show")).toBeLessThan(h.order.indexOf("dialog"));
  });

  it("brings a minimized window back first", async () => {
    const win = fakeWindow(true);
    h.windows = [win];
    h.unfinished = [{ id: "a", name: "shop", state: "blocked" }];

    requestQuit();
    await settle();
    expect(win.calls).toEqual(["restore", "show", "focus"]);
    expect(h.boxes[0].parent).toBe(win);
  });

  it("shows a box of its own when there is no window", async () => {
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    expect(h.boxes).toHaveLength(1);
    expect(h.boxes[0].parent).toBeUndefined();
    expect(h.order[0]).toBe("app.focus");
  });

  it("a second quit while it asks brings the window and its sheet forward, and asks once", async () => {
    const win = fakeWindow();
    h.windows = [win];
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    win.calls.length = 0;
    win.minimized = true;

    expect(requestQuit()).toBe(false);
    await settle();
    expect(h.boxes).toHaveLength(1);
    expect(win.calls).toEqual(["restore", "show", "focus"]);
  });

  it("Quit Anyway quits in one go", async () => {
    h.windows = [fakeWindow()];
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    h.boxes[0].answer(0);
    await settle();

    expect(h.quits).toBe(1);
    expect(h.boxes).toHaveLength(1);
    expect(h.cleanups).toBe(1);
  });

  it("Quit Anyway asks again first when a session it didn't name started working meanwhile", async () => {
    // The app keeps working under the sheet: a paired phone can start a turn.
    h.windows = [fakeWindow()];
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    h.unfinished = [
      { id: "a", name: "shop", state: "busy" },
      { id: "b", name: "billing", state: "busy" },
    ];
    h.boxes[0].answer(0);
    await settle();

    expect(h.quits).toBe(0);
    expect(h.cleanups).toBe(0);
    expect(h.boxes).toHaveLength(2);

    h.boxes[1].answer(0);
    await settle();
    expect(h.quits).toBe(1);
    expect(h.cleanups).toBe(1);
  });

  it("Quit Anyway quits at once when the sessions it named are still the ones working, or fewer", async () => {
    h.windows = [fakeWindow()];
    h.unfinished = [
      { id: "a", name: "shop", state: "busy" },
      { id: "b", name: "billing", state: "busy" },
    ];

    requestQuit();
    await settle();
    // One finished, the other went on to a dialog.
    h.unfinished = [{ id: "b", name: "billing", state: "blocked" }];
    h.boxes[0].answer(0);
    await settle();

    expect(h.boxes).toHaveLength(1);
    expect(h.quits).toBe(1);
  });

  it("Cancel keeps everything running, and the next quit asks again", async () => {
    h.windows = [fakeWindow()];
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    h.boxes[0].answer(1);
    await settle();
    expect(h.quits).toBe(0);
    expect(h.cleanups).toBe(0);

    requestQuit();
    await settle();
    expect(h.boxes).toHaveLength(2);
  });
});

describe("the contacts lock", () => {
  // A dev build run without --user-data-dir shares the installed app's userData
  // folder (CLAUDE.md, Data Storage): the one that starts second restores nothing, or
  // every session the first has open would get a second CLI.
  it("is taken once at startup, and the restore goes on when this app holds it", () => {
    expect(h.lockCalls).toBe(1);
    expect(h.restoreSkipped).toEqual([]);
  });

  it("leaves the restore to the Multi-Code that holds it, and runs on", async () => {
    vi.resetModules();
    h.handlers.clear();
    h.lockCalls = 0;
    h.lock = false;
    try {
      await import("./index");
      expect(h.restoreSkipped).toHaveLength(1);
      // Still a working app: it quits only when asked.
      expect(h.quits).toBe(0);
      expect(h.handlers.has("before-quit")).toBe(true);
    } finally {
      h.lock = true;
    }
  });
});
