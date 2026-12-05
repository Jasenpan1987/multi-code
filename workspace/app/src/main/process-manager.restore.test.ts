// Sessions open when Multi-Code stopped start again at its next launch (rough-edges
// Story 5). Each contact keeps a marker in contacts.json while its session runs: set
// when it starts, any way; cleared when the builder stops or removes it, or when its
// CLI ends by itself; left as it is when Multi-Code quits, crashes or the Mac
// restarts. At launch every marked contact starts again, in stored order, in its own
// session, and nothing is written to it.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedContact } from "./store";

interface Spawn {
  pid: number;
  cwd: string;
  command: string;
  written: string[];
  killed: boolean;
  exit: (e: { exitCode: number }) => void;
  // The CLI writing to its terminal.
  output: (data: string) => void;
}

const state = {
  saved: [] as SavedContact[],
  spawns: [] as Spawn[],
  // What a backend's spawn does: start, refuse with a reason, or throw.
  spawnMode: {} as Record<string, "refuse" | "throw" | undefined>,
  warmed: [] as string[],
  broadcasts: 0,
  // Why a start in a folder can't launch anything (Backend.startProblem), by folder.
  problem: {} as Record<string, string | undefined>,
};
let nextPid = 900;

vi.mock("node-pty", () => ({
  spawn: (command: string, _args: string[], o: { cwd: string }) => {
    const spawn: Spawn = {
      pid: nextPid++,
      cwd: o.cwd,
      command,
      written: [],
      killed: false,
      exit: () => {},
      output: () => {},
    };
    state.spawns.push(spawn);
    state.warmed.push("spawn");
    return {
      write: (data: string) => spawn.written.push(data),
      onData: (cb: (data: string) => void) => {
        spawn.output = cb;
      },
      onExit: (cb: (e: { exitCode: number }) => void) => {
        spawn.exit = cb;
      },
      resize: () => {},
      kill: () => {
        spawn.killed = true;
      },
      pid: spawn.pid,
    };
  },
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/tmp" },
  BrowserWindow: { getAllWindows: () => [] },
}));

vi.mock("./remote/ws-server", () => ({
  remoteServer: {
    broadcastExit: () => {},
    broadcastInstances: () => {
      state.broadcasts++;
    },
    broadcastOutput: () => {},
    broadcastResize: () => {},
    isReading: () => false,
  },
}));

vi.mock("./shell-manager", () => ({ shellManager: { kill: () => {} } }));

vi.mock("./store", () => ({
  loadContacts: () => state.saved.map((c) => ({ ...c })),
  saveContacts: (contacts: SavedContact[]) => {
    state.saved = contacts.map((c) => ({ ...c }));
  },
}));

vi.mock("./backends", () => ({
  getBackend: (name: string) => ({
    name,
    // Ready a moment later, as OpenCode's login-shell read is.
    warm: () =>
      new Promise<void>((resolve) =>
        setTimeout(() => {
          state.warmed.push(`${name} ready`);
          resolve();
        }, 5)
      ),
    spawn: (cwd: string, _opts?: unknown, session?: { kind: string; sessionId?: string }) => {
      const mode = state.spawnMode[cwd];
      if (mode === "throw") throw new Error("posix_spawnp failed.");
      const sessionId = session?.kind === "own" ? session.sessionId : `minted-${cwd}`;
      if (mode === "refuse") {
        return { command: name, args: [], env: {}, refusal: "OpenCode 1.4 is too old." };
      }
      return { command: name, args: [], env: {}, sessionId };
    },
    startProblem: (cwd: string) => state.problem[cwd] ?? null,
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: () => ({ handle: () => {}, stop: () => {} }),
    readTranscript: () => [],
    readContextUsage: () => null,
    readFirstMessage: () => "",
    readRecentTurns: () => ({ entries: [{ local: false }], hasEarlier: false }),
    forkSession: async () => ({ kind: "fork", fromSessionId: "s-a" }),
    findLatestSessionId: () => null,
    findLiveSessionId: () => null,
    interrupt: { keys: ["\x1b"], gapMs: 0 },
  }),
}));

const { ProcessManager } = await import("./process-manager");
type Manager = InstanceType<typeof ProcessManager>;

const A: SavedContact = { id: "a", cwd: "/p/shop", backend: "claude", sessionId: "s-a" };
const B: SavedContact = { id: "b", cwd: "/p/billing", backend: "claude", sessionId: "s-b" };
const C: SavedContact = { id: "c", cwd: "/p/portal", backend: "opencode", sessionId: "s-c" };

const openOf = (id: string) => state.saved.find((c) => c.id === id)?.open;
const spawnAt = (cwd: string) => state.spawns.filter((s) => s.cwd === cwd).at(-1);

function loaded(...contacts: SavedContact[]): Manager {
  state.saved = contacts.map((c) => ({ ...c }));
  const manager = new ProcessManager();
  manager.loadSavedContacts();
  return manager;
}

beforeEach(() => {
  state.saved = [];
  state.spawns = [];
  state.spawnMode = {};
  state.warmed = [];
  state.broadcasts = 0;
  state.problem = {};
});

describe("the marker", () => {
  it("is set when a session starts, any way", async () => {
    const manager = loaded(A, B);

    manager.startInstance("a");
    expect(openOf("a")).toBe(true);
    expect(openOf("b")).toBeUndefined();

    const created = manager.createInstance("/p/new", undefined, "claude");
    const duplicate = manager.duplicateInstance("a");
    const fresh = manager.newSessionInProject("/p/shop", "claude");
    const fork = await manager.forkInstance("a");
    for (const id of [created.id, duplicate?.id, fresh.id, fork.id]) {
      expect(openOf(id!)).toBe(true);
    }
  });

  it("is cleared by Stop", () => {
    const manager = loaded(A);
    manager.startInstance("a");

    manager.killInstance("a");
    expect(openOf("a")).toBeUndefined();
    spawnAt("/p/shop")?.exit({ exitCode: 0 });
    expect(openOf("a")).toBeUndefined();
  });

  it("goes with the contact on Remove", () => {
    const manager = loaded(A, B);
    manager.startInstance("a");
    manager.startInstance("b");

    manager.removeInstance("a");
    expect(state.saved.map((c) => c.id)).toEqual(["b"]);
    expect(openOf("b")).toBe(true);
  });

  it("is cleared when the CLI ends by itself (/exit, a crash of the CLI)", () => {
    const manager = loaded(A);
    manager.startInstance("a");

    spawnAt("/p/shop")?.exit({ exitCode: 0 });
    expect(openOf("a")).toBeUndefined();
    expect(manager.infoOf("a")?.status).toBe("stopped");
  });

  it("stays through a restart: the process it replaced ends after", () => {
    const manager = loaded(A);
    manager.startInstance("a");
    const first = spawnAt("/p/shop");

    manager.restartInstance("a");
    first?.exit({ exitCode: 0 });

    expect(openOf("a")).toBe(true);
    expect(manager.infoOf("a")?.status).toBe("running");
  });

  it("stays when Multi-Code quits: cleanup's kills don't count as the CLI ending", () => {
    const manager = loaded(A, B);
    manager.startInstance("a");
    manager.startInstance("b");
    manager.killInstance("b");

    manager.cleanup();
    for (const spawn of state.spawns) spawn.exit({ exitCode: 0 });

    expect(openOf("a")).toBe(true);
    expect(openOf("b")).toBeUndefined();
  });

  it("is not set by a start the backend refuses", () => {
    state.spawnMode["/p/portal"] = "refuse";
    const manager = loaded({ ...C, open: true });

    manager.startInstance("c");
    expect(manager.infoOf("c")?.status).toBe("stopped");
    expect(openOf("c")).toBeUndefined();
  });
});

describe("the restore at launch", () => {
  it("starts every marked contact in stored order, in its own session, and the rest stay stopped", async () => {
    const manager = loaded({ ...A, open: true }, B, { ...C, open: true });

    const list = await manager.restoreOpenContacts();

    expect(list.map((i) => [i.id, i.status])).toEqual([
      ["a", "running"],
      ["b", "stopped"],
      ["c", "running"],
    ]);
    expect(state.spawns.map((s) => s.cwd)).toEqual(["/p/shop", "/p/portal"]);
    expect(list.find((i) => i.id === "a")?.sessionId).toBe("s-a");
    expect(list.find((i) => i.id === "c")?.sessionId).toBe("s-c");
    expect(openOf("a")).toBe(true);
    expect(openOf("b")).toBeUndefined();
    expect(openOf("c")).toBe(true);
  });

  it("writes nothing to the agents", async () => {
    const manager = loaded({ ...A, open: true }, { ...B, open: true });
    await manager.restoreOpenContacts();
    expect(state.spawns.flatMap((s) => s.written)).toEqual([]);
  });

  it("waits for each backend's preparation before the first start", async () => {
    // OpenCode's spawn reads the login shell's env, blocking for a second and more
    // when it isn't ready yet.
    const manager = loaded({ ...C, open: true });
    await manager.restoreOpenContacts();
    expect(state.warmed).toEqual(["opencode ready", "opencode ready", "spawn"]);
  });

  it("runs once per launch, whoever asks, and every caller gets the list after it", async () => {
    const manager = loaded({ ...A, open: true });

    const [first, second] = await Promise.all([
      manager.restoreOpenContacts(),
      manager.restoreOpenContacts(),
    ]);
    const third = await manager.restoreOpenContacts();

    expect(state.spawns).toHaveLength(1);
    for (const list of [first, second, third]) {
      expect(list.find((i) => i.id === "a")?.status).toBe("running");
    }
  });

  it("a contact that can't start stays stopped with its reason, and the others start", async () => {
    state.spawnMode["/p/shop"] = "throw";
    state.spawnMode["/p/portal"] = "refuse";
    const manager = loaded({ ...A, open: true }, { ...B, open: true }, { ...C, open: true });

    const list = await manager.restoreOpenContacts();

    const byId = new Map(list.map((i) => [i.id, i]));
    expect(byId.get("a")?.status).toBe("stopped");
    expect(byId.get("a")?.startError).toContain("posix_spawnp failed.");
    expect(byId.get("b")?.status).toBe("running");
    expect(byId.get("c")?.status).toBe("stopped");
    expect(byId.get("c")?.startError).toBe("OpenCode 1.4 is too old.");
    // Not tried again at the next launch: Start is the builder's to press.
    expect(openOf("a")).toBeUndefined();
    expect(openOf("c")).toBeUndefined();
    expect(openOf("b")).toBe(true);
  });

  it("tells a paired phone about the restored list", async () => {
    const manager = loaded({ ...A, open: true });
    state.broadcasts = 0;
    await manager.restoreOpenContacts();
    expect(state.broadcasts).toBeGreaterThan(0);
  });

  it("keeps a contact's other fields as they were", async () => {
    const note = { text: "carry on with the refund", writtenAt: 5 };
    const manager = loaded({ ...A, alias: "Shop", note, open: true });
    await manager.restoreOpenContacts();
    expect(state.saved[0]).toEqual({ ...A, alias: "Shop", note, open: true });
  });
});

describe("a restored session's first output", () => {
  // What the window was sent, in order.
  function windowFor(manager: Manager) {
    const sent: [string, string][] = [];
    manager.setMainWindow({
      isDestroyed: () => false,
      webContents: {
        send: (channel: string, id: string, data: string) => {
          if (channel === "pty-output") sent.push([id, data]);
        },
      },
    } as unknown as Parameters<Manager["setMainWindow"]>[0]);
    return sent;
  }

  it("is held until its terminal mounts and gives its size, then sent in order", async () => {
    // The window mounts a terminal for each running session only once the list comes
    // back; what reached it before then was dropped. A resumed Claude prints its
    // conversation first, and asks the terminal about itself.
    const manager = loaded({ ...A, open: true }, { ...B, open: true }, C);
    const sent = windowFor(manager);
    await manager.restoreOpenContacts();

    spawnAt("/p/shop")?.output("history ");
    spawnAt("/p/shop")?.output("and the prompt");
    spawnAt("/p/billing")?.output("other");
    expect(sent).toEqual([]);

    // A session the builder starts meanwhile is drawn as ever.
    manager.startInstance("c");
    spawnAt("/p/portal")?.output("hello");
    expect(sent).toEqual([["c", "hello"]]);

    manager.resizeInstance("a", 100, 40);
    expect(sent).toEqual([
      ["c", "hello"],
      ["a", "history and the prompt"],
    ]);
    spawnAt("/p/shop")?.output("more");
    expect(sent.at(-1)).toEqual(["a", "more"]);
    // Still held: its terminal hasn't mounted.
    expect(sent.some(([id]) => id === "b")).toBe(false);
  });

  it("goes to the window after a while even if no terminal mounts", async () => {
    vi.useFakeTimers();
    try {
      const manager = loaded({ ...A, open: true });
      const sent = windowFor(manager);
      const restoring = manager.restoreOpenContacts();
      await vi.advanceTimersByTimeAsync(10);
      await restoring;
      spawnAt("/p/shop")?.output("history");

      await vi.advanceTimersByTimeAsync(10_000);
      expect(sent).toEqual([["a", "history"]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a quit while the restore waits for a backend", () => {
  it("starts nothing after cleanup", async () => {
    const manager = loaded({ ...C, open: true });
    const restoring = manager.restoreOpenContacts();
    manager.cleanup();
    await restoring;
    expect(state.spawns).toEqual([]);
    expect(openOf("c")).toBe(true);
  });
});

describe("a contact that can't start", () => {
  // Its folder deleted, or its CLI not installed: a spawn would only exit at once.
  it("stays stopped from the restore's first list, with its reason, and is never spawned", async () => {
    state.problem["/p/shop"] = "Its folder is gone: /p/shop";
    state.problem["/p/portal"] = "OpenCode isn't installed.";
    const manager = loaded({ ...A, open: true }, { ...B, open: true }, { ...C, open: true });

    const list = await manager.restoreOpenContacts();

    expect(list.map((i) => [i.id, i.status, i.startError])).toEqual([
      ["a", "stopped", "Its folder is gone: /p/shop"],
      ["b", "running", undefined],
      ["c", "stopped", "OpenCode isn't installed."],
    ]);
    expect(state.spawns.map((s) => s.cwd)).toEqual(["/p/billing"]);
    // Not tried again at the next launch.
    expect(openOf("a")).toBeUndefined();
    expect(openOf("c")).toBeUndefined();
  });

  it("gives its reason to a Start too", () => {
    state.problem["/p/shop"] = "Its folder is gone: /p/shop";
    const manager = loaded(A);

    const info = manager.startInstance("a");

    expect(info?.status).toBe("stopped");
    expect(info?.startError).toBe("Its folder is gone: /p/shop");
    expect(state.spawns).toEqual([]);
  });

  it("starts as ever once the problem is fixed, and the reason goes", () => {
    state.problem["/p/shop"] = "Its folder is gone: /p/shop";
    const manager = loaded(A);
    manager.startInstance("a");

    state.problem["/p/shop"] = undefined;
    const info = manager.startInstance("a");

    expect(info?.status).toBe("running");
    expect(info?.startError).toBeUndefined();
    expect(info?.sessionId).toBe("s-a");
  });
});

describe("the preparation at app start", () => {
  it("reads the contacts and starts each backend's preparation before the window asks", async () => {
    // OpenCode's login-shell read then overlaps the window's own start instead of
    // holding up the first list.
    // Earlier tests' preparations are done first.
    await new Promise((resolve) => setTimeout(resolve, 10));
    state.warmed = [];
    state.saved = [{ ...A }, { ...C, open: true }];
    const manager = new ProcessManager();

    manager.prepareSavedContacts();
    expect(state.warmed).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(state.warmed).toEqual(["claude ready", "opencode ready"]);

    // The window's load later finds them there, once each.
    expect(manager.loadSavedContacts().map((i) => i.id)).toEqual(["a", "c"]);
    const list = await manager.restoreOpenContacts();
    expect(list.map((i) => [i.id, i.status])).toEqual([
      ["a", "stopped"],
      ["c", "running"],
    ]);
  });
});

describe("another Multi-Code on the same userData", () => {
  // A dev build run without --user-data-dir shares the installed app's folder, and
  // with it contacts.json and its markers: the sessions they name run in the other.
  it("restores nothing and leaves every marker to the app that holds the folder", async () => {
    const manager = loaded({ ...A, open: true }, { ...C, open: true });
    manager.skipRestore("another Multi-Code uses this userData");

    const list = await manager.restoreOpenContacts();

    expect(list.map((i) => [i.id, i.status, i.startError])).toEqual([
      ["a", "stopped", undefined],
      ["c", "stopped", undefined],
    ]);
    expect(state.spawns).toEqual([]);
    expect(openOf("a")).toBe(true);
    expect(openOf("c")).toBe(true);

    // A Start is still the builder's to press.
    expect(manager.startInstance("a")?.status).toBe("running");
  });
});
