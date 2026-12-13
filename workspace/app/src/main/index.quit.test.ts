// The quit question (rough-edges Story 4): with a session still working, a quit asks
// first, as a sheet on the Multi-Code window, brought back first when it is minimized
// or hidden. Only with no window at all does it show as a box of its own. A second
// quit while it asks brings the window and its sheet to the front.
//
// Closing the window hides it; only a quit closes it for real.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

interface FakeWindow {
  minimized: boolean;
  visible: boolean;
  fullScreen: boolean;
  calls: string[];
  handlers: Map<string, Handler>;
  isDestroyed: () => boolean;
  isMinimized: () => boolean;
  isVisible: () => boolean;
  isFullScreen: () => boolean;
  restore: () => void;
  show: () => void;
  hide: () => void;
  focus: () => void;
  setFullScreen: (on: boolean) => void;
  on: (name: string, handler: Handler) => void;
  once: (name: string, handler: Handler) => void;
  loadFile: () => void;
  webContents: { on: () => void; setWindowOpenHandler: () => void };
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
  // What `new BrowserWindow()` makes (fakeWindow, set once it is defined).
  makeWindow: null as null | (() => FakeWindow),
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
  // `new BrowserWindow()` (createWindow) makes a fake window, the app's one window.
  BrowserWindow: Object.assign(
    function BrowserWindow() {
      const win = h.makeWindow!();
      h.windows.push(win);
      return win;
    },
    { getAllWindows: () => h.windows }
  ),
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
    visible: true,
    fullScreen: false,
    calls: [],
    handlers: new Map(),
    isDestroyed: () => false,
    isMinimized: () => win.minimized,
    isVisible: () => win.visible,
    isFullScreen: () => win.fullScreen,
    restore: () => {
      win.minimized = false;
      win.calls.push("restore");
      h.order.push("restore");
    },
    show: () => {
      win.visible = true;
      win.calls.push("show");
      h.order.push("show");
    },
    hide: () => {
      win.visible = false;
      win.calls.push("hide");
    },
    focus: () => {
      win.calls.push("focus");
      h.order.push("focus");
    },
    setFullScreen: (on) => {
      win.calls.push(`setFullScreen(${on})`);
    },
    on: (name, handler) => win.handlers.set(name, handler),
    once: (name, handler) => win.handlers.set(name, handler),
    loadFile: () => {},
    webContents: { on: () => {}, setWindowOpenHandler: () => {} },
  };
  return win;
}
h.makeWindow = () => fakeWindow();

// A quit request, as Cmd+Q or the Dock's Quit makes one. True when it went through.
function requestQuit(): boolean {
  let prevented = false;
  h.handlers.get("before-quit")?.({ preventDefault: () => (prevented = true) });
  return !prevented;
}

// The red close button or Cmd+W: a "close" the window may refuse. True when it closed.
function closeWindow(win: FakeWindow): boolean {
  let prevented = false;
  win.handlers.get("close")?.({ preventDefault: () => (prevented = true) });
  return !prevented;
}

// A click on the Dock icon.
const openFromDock = () => h.handlers.get("activate")?.({}, false);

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

describe("closing the window", () => {
  // Read as the window closes. Set here so these run alike on any machine.
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const runOn = (value: NodeJS.Platform) => Object.defineProperty(process, "platform", { value });
  beforeEach(() => runOn("darwin"));
  afterEach(() => Object.defineProperty(process, "platform", platform));

  // Its terminals hold what each CLI set up once as it started (OpenCode's mouse
  // reporting): a new window would start them blank, and OpenCode's wheel stopped.
  it("hides it, and a Dock click shows the same window again", () => {
    openFromDock();
    expect(h.windows).toHaveLength(1);
    const [win] = h.windows;

    expect(closeWindow(win)).toBe(false);
    expect(win.visible).toBe(false);

    openFromDock();
    expect(h.windows).toEqual([win]);
    expect(win.visible).toBe(true);
  });

  it("leaves full screen first, and hides once it has left", () => {
    openFromDock();
    const [win] = h.windows;
    win.fullScreen = true;

    expect(closeWindow(win)).toBe(false);
    expect(win.calls).toContain("setFullScreen(false)");
    expect(win.visible).toBe(true);

    win.fullScreen = false;
    win.handlers.get("leave-full-screen")?.();
    expect(win.visible).toBe(false);
  });

  it("stays shown when a Dock click comes while it leaves full screen", () => {
    openFromDock();
    const [win] = h.windows;
    win.fullScreen = true;
    closeWindow(win);

    openFromDock();
    win.fullScreen = false;
    win.handlers.get("leave-full-screen")?.();
    expect(win.visible).toBe(true);
  });

  it("stays shown, with the quit question on it, when a quit comes while it leaves full screen", async () => {
    openFromDock();
    const [win] = h.windows;
    win.fullScreen = true;
    closeWindow(win);
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    expect(h.boxes[0].parent).toBe(win);

    win.fullScreen = false;
    win.handlers.get("leave-full-screen")?.();
    expect(win.visible).toBe(true);
  });

  it("closes it, which quits, off macOS: there is no Dock to bring it back", () => {
    runOn("linux");
    openFromDock();
    const [win] = h.windows;

    expect(closeWindow(win)).toBe(true);
    expect(win.calls).not.toContain("hide");
  });

  it("closes it for real once a quit goes through", () => {
    openFromDock();
    const [win] = h.windows;

    expect(requestQuit()).toBe(true);
    expect(closeWindow(win)).toBe(true);
  });

  it("still hides it after a quit the builder cancelled", async () => {
    openFromDock();
    const [win] = h.windows;
    h.unfinished = [{ id: "a", name: "shop", state: "busy" }];

    requestQuit();
    await settle();
    h.boxes[0].answer(1);
    await settle();

    expect(closeWindow(win)).toBe(false);
    expect(win.visible).toBe(false);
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
