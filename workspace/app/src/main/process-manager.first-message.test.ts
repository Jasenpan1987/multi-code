// A never-renamed session's first message (epic projects, Story B2; T-1408): the
// sidebar row of a contact still named after its folder shows the first message of its
// current session instead of the folder's name again.
//
// What is tested is the wiring: when it is read, for whom, and for which session. The
// readers themselves are tested on fixtures in claudeTranscript.test.ts and
// opencodeDb.test.ts. Mocked down to a fake pty and a fake backend, as in
// process-manager.live-session.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttentionContext } from "./backends/types";
import type { SavedContact } from "./store";

// Held on an object so TypeScript doesn't narrow the fields to their first values: the
// writes happen inside the module mocks.
const state: {
  saved: SavedContact[];
  // What each session's first message reads as: text, "" for none yet, null for a
  // session that can't be read, an Error for a backend that throws.
  messages: Map<string, string | null | Error>;
  // Every session readFirstMessage was asked about, in order.
  reads: string[];
  liveSessionId: string | null;
  // What the newest spawn's attention was handed, to speak as the agent.
  attention: { onActivity: (type: string) => void; context: AttentionContext } | null;
} = {
  saved: [],
  messages: new Map(),
  reads: [],
  liveSessionId: null,
  attention: null,
};

vi.mock("node-pty", () => ({
  spawn: () => {
    let onExitCb: ((e: { exitCode: number }) => void) | null = null;
    return {
      write: () => {},
      onData: () => {},
      onExit: (fn: (e: { exitCode: number }) => void) => {
        onExitCb = fn;
      },
      resize: () => {},
      kill: () => onExitCb?.({ exitCode: 0 }),
      pid: 51234,
    };
  },
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/nonexistent-userdata" },
  BrowserWindow: { getAllWindows: () => [] },
}));

vi.mock("./remote/ws-server", () => ({
  remoteServer: {
    broadcastExit: () => {},
    broadcastInstances: () => {},
    broadcastOutput: () => {},
    isReading: () => false,
  },
}));

vi.mock("./shell-manager", () => ({ shellManager: { kill: () => {} } }));

vi.mock("./store", () => ({
  loadContacts: () => state.saved.map((c) => ({ ...c })),
  saveContacts: () => {},
}));

vi.mock("./backends", () => ({
  getBackend: (name: string) => ({
    name,
    spawn: (_cwd: string, _opts: unknown, session?: { kind: string; sessionId?: string }) => ({
      command: name,
      args: [],
      env: {},
      sessionId: session?.kind === "own" ? session.sessionId : "ses-fresh",
    }),
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: (
      _pid: number,
      onActivity: (type: string) => void,
      _health: unknown,
      context: AttentionContext
    ) => {
      state.attention = { onActivity, context };
      return { handle: () => {}, stop: () => {} };
    },
    findLiveSessionId: () => state.liveSessionId,
    findLatestSessionId: () => null,
    readContextUsage: () => null,
    readFirstMessage: (sessionId: string) => {
      state.reads.push(sessionId);
      const message = state.messages.get(sessionId);
      if (message instanceof Error) throw message;
      return message === undefined ? "" : message;
    },
    buildResumeCommand: () => "x",
  }),
}));

const { ProcessManager, firstMessageLine } = await import("./process-manager");

const fakeWindow = {
  isDestroyed: () => false,
  webContents: { send: () => {} },
} as unknown as Parameters<InstanceType<typeof ProcessManager>["setMainWindow"]>[0];

const SHOP: SavedContact = { id: "a", cwd: "/work/shop", backend: "claude", sessionId: "s-a" };

let pm: InstanceType<typeof ProcessManager>;

function manager(...contacts: SavedContact[]) {
  state.saved = contacts;
  pm = new ProcessManager();
  pm.setMainWindow(fakeWindow);
  pm.loadSavedContacts();
  return pm;
}

function firstMessageOf(id = "a"): string | undefined {
  return pm.listInstances().find((i) => i.id === id)?.firstMessage;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.saved = [];
  state.messages = new Map();
  state.reads = [];
  state.liveSessionId = null;
  state.attention = null;
});

afterEach(() => {
  pm?.cleanup();
  vi.useRealTimers();
});

describe("which contacts show a first message", () => {
  it("one with no alias, as one line", () => {
    state.messages.set("s-a", "  Fix the refund\n\n  flow,\tplease  ");
    manager({ ...SHOP });
    expect(firstMessageOf()).toBe("Fix the refund flow, please");
  });

  it("one whose alias is the folder's own name", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP, alias: "shop" });
    expect(firstMessageOf()).toBe("Fix the refund flow");
  });

  it("not a renamed one, which reads nothing, activity or not", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP, alias: "Refunds" }, { ...SHOP, id: "dup", alias: "shop 2", sessionId: "s-dup" });
    pm.startInstance("a");
    state.attention?.onActivity("waiting");
    state.attention?.context.onWorking(true);
    expect(firstMessageOf()).toBeUndefined();
    expect(firstMessageOf("dup")).toBeUndefined();
    expect(state.reads).toEqual([]);
  });

  it("follows a rename both ways", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP });
    expect(firstMessageOf()).toBe("Fix the refund flow");

    expect(pm.setAlias("a", "Refunds")?.firstMessage).toBeUndefined();
    expect(firstMessageOf()).toBeUndefined();

    // Typed while it was renamed: read again once it is named after its folder.
    state.messages.set("s-a", "Something else");
    expect(pm.setAlias("a", "  ")?.firstMessage).toBe("Something else");
  });
});

describe("when it is read", () => {
  it("once per session, however often the contact is listed", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP });
    for (let i = 0; i < 5; i++) pm.listInstances();
    expect(state.reads).toEqual(["s-a"]);
  });

  it("with none yet, again on the contact's activity at once", () => {
    manager({ ...SHOP });
    pm.startInstance("a");
    expect(firstMessageOf()).toBeUndefined();

    // Typed and recorded, but nothing has happened yet that would say so, and a
    // listing this soon doesn't look again.
    state.messages.set("s-a", "Add a login endpoint");
    pm.listInstances();
    expect(state.reads).toEqual(["s-a"]);

    // The turn it started: the renderer lists again on this activity.
    state.attention?.onActivity("waiting");
    expect(firstMessageOf()).toBe("Add a login endpoint");
    expect(state.reads).toEqual(["s-a", "s-a"]);

    // Found, it is never read again for this session.
    state.attention?.onActivity("waiting");
    state.attention?.onActivity("prompt");
    state.attention?.context.onWorking(true);
    pm.listInstances();
    expect(state.reads).toHaveLength(2);
  });

  it("with none yet, again by a listing every 30 s: a prompt no activity followed", () => {
    manager({ ...SHOP });
    pm.startInstance("a");
    // Sent, then stopped with Esc before the turn could end: no activity says so.
    state.messages.set("s-a", "Add a login endpoint");
    vi.advanceTimersByTime(29_999);
    expect(firstMessageOf()).toBeUndefined();
    expect(state.reads).toEqual(["s-a"]);

    vi.advanceTimersByTime(1);
    expect(firstMessageOf()).toBe("Add a login endpoint");
    expect(state.reads).toEqual(["s-a", "s-a"]);

    // Found, a listing never reads it again.
    vi.advanceTimersByTime(60_000);
    pm.listInstances();
    expect(state.reads).toHaveLength(2);
  });

  it("with none yet, at most once per 30 s by listings however many there are", () => {
    manager({ ...SHOP });
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(10_000);
      pm.listInstances();
    }
    // At 0, 30 s and 60 s.
    expect(state.reads).toEqual(["s-a", "s-a", "s-a"]);
  });

  it("when a turn starts", () => {
    manager({ ...SHOP });
    pm.startInstance("a");
    state.messages.set("s-a", "Add a login endpoint");
    state.attention?.context.onWorking(true);
    expect(firstMessageOf()).toBe("Add a login endpoint");
  });

  it("again for the new session after /clear, which has none until its first prompt", () => {
    state.messages.set("s-a", "The old session's first message");
    manager({ ...SHOP });
    pm.startInstance("a");
    expect(firstMessageOf()).toBe("The old session's first message");

    state.liveSessionId = "s-b";
    vi.advanceTimersByTime(4000);
    expect(pm.infoOf("a")?.sessionId).toBe("s-b");
    expect(firstMessageOf()).toBeUndefined();
    expect(state.reads).toEqual(["s-a", "s-b"]);

    state.messages.set("s-b", "The new session's first message");
    state.attention?.onActivity("waiting");
    expect(firstMessageOf()).toBe("The new session's first message");
  });

  it("again for a session the terminal moved to (OpenCode's /sessions or a tab)", () => {
    state.messages.set("s-a", "First of a");
    state.messages.set("s-c", "First of c");
    manager({ ...SHOP, backend: "opencode" });
    pm.startInstance("a");
    expect(firstMessageOf()).toBe("First of a");

    state.attention?.context.onSessionShown("s-c");
    expect(firstMessageOf()).toBe("First of c");
  });

  it("not shown while OpenCode's terminal is on its home screen, and back after", () => {
    state.messages.set("s-a", "First of a");
    manager({ ...SHOP, backend: "opencode" });
    pm.startInstance("a");
    expect(firstMessageOf()).toBe("First of a");

    state.attention?.context.onHomeShown(true);
    expect(firstMessageOf()).toBeUndefined();
    state.attention?.context.onHomeShown(false);
    expect(firstMessageOf()).toBe("First of a");
  });

  it("kept by start and restart, without reading again", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP });
    expect(pm.startInstance("a")?.firstMessage).toBe("Fix the refund flow");
    expect(pm.restartInstance("a")?.firstMessage).toBe("Fix the refund flow");
    expect(state.reads).toEqual(["s-a"]);
  });
});

describe("a session that can't be read", () => {
  it("has none, and is tried again by a listing 30 s later", () => {
    state.messages.set("s-a", null);
    manager({ ...SHOP });
    expect(firstMessageOf()).toBeUndefined();
    vi.advanceTimersByTime(29_999);
    pm.listInstances();
    expect(state.reads).toEqual(["s-a"]);

    state.messages.set("s-a", "Readable now");
    vi.advanceTimersByTime(1);
    expect(firstMessageOf()).toBe("Readable now");
    expect(state.reads).toEqual(["s-a", "s-a"]);
  });

  it("never takes the listing down when the backend throws", () => {
    state.messages.set("s-a", new Error("SQLITE_BUSY"));
    state.messages.set("s-b", "The other one");
    manager({ ...SHOP }, { ...SHOP, id: "b", sessionId: "s-b" });
    const list = pm.listInstances();
    expect(list.map((i) => [i.id, i.firstMessage])).toEqual([
      ["a", undefined],
      ["b", "The other one"],
    ]);
  });
});

describe("firstMessageLine", () => {
  it("cuts a long message at 120 characters, the ellipsis included", () => {
    const line = firstMessageLine(`Refactor ${"the billing module ".repeat(20)}`);
    expect(line).toHaveLength(120);
    expect(line.endsWith("…")).toBe(true);
    expect(line.startsWith("Refactor the billing module the billing")).toBe(true);
  });

  it("leaves no space before the ellipsis", () => {
    const line = firstMessageLine(`${"a".repeat(118)} bcd`);
    expect(line).toBe(`${"a".repeat(118)}…`);
  });

  it("keeps one that fits as it is, and cuts no emoji in half", () => {
    expect(firstMessageLine("x".repeat(120))).toBe("x".repeat(120));
    const cut = Array.from(firstMessageLine("😀".repeat(130)));
    expect(cut).toHaveLength(120);
    expect(cut.slice(0, 119).every((c) => c === "😀")).toBe(true);
  });
});
