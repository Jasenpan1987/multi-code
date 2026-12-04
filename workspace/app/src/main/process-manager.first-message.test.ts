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
  // The folder's latest session, as findLatestSessionId reads it.
  latest: string | null;
  // Every `instance-session-id` the renderer was sent, as [instance, session].
  sessionIdSends: [string, string][];
  // What the newest spawn's attention was handed, to speak as the agent.
  attention: { onActivity: (type: string) => void; context: AttentionContext } | null;
} = {
  saved: [],
  messages: new Map(),
  reads: [],
  liveSessionId: null,
  latest: null,
  sessionIdSends: [],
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
    spawn: (
      _cwd: string,
      _opts: unknown,
      session?: { kind: string; sessionId?: string; isClaimed?: (id: string) => boolean }
    ) => ({
      command: name,
      args: [],
      env: {},
      // A "latest" start opens the folder's latest unless it is held, as OpenCode's does.
      sessionId:
        session?.kind === "own"
          ? session.sessionId
          : session?.kind === "latest" && state.latest && !session.isClaimed?.(state.latest)
            ? state.latest
            : "ses-fresh",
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
    findLatestSessionId: () => state.latest,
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
  webContents: {
    send: (channel: string, id: string, value: unknown) => {
      if (channel === "instance-session-id") state.sessionIdSends.push([id, value as string]);
    },
  },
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
  state.latest = null;
  state.sessionIdSends = [];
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

  it("not a legacy one (no session saved) whose folder's latest is another contact's", () => {
    // Its start opens a fresh session, so the row says "New session"; the owner
    // shows its own.
    state.latest = "s-b";
    state.messages.set("s-b", "B's first message");
    manager({ id: "a", cwd: "/work/shop", backend: "claude" }, { ...SHOP, id: "b", sessionId: "s-b" });
    expect(firstMessageOf("a")).toBeUndefined();
    expect(firstMessageOf("b")).toBe("B's first message");
    expect(pm.startInstance("a")?.sessionId).toBe("ses-fresh");
  });

  it("a legacy one shows the folder's latest until another contact takes it", () => {
    state.latest = "s-l";
    state.messages.set("s-l", "The latest's first message");
    const legacy = { id: "a", cwd: "/work/shop", backend: "claude" as const };
    manager(legacy, { ...legacy, id: "b" });
    expect(firstMessageOf("a")).toBe("The latest's first message");

    expect(pm.startInstance("b")?.sessionId).toBe("s-l");
    expect(firstMessageOf("a")).toBeUndefined();
    expect(firstMessageOf("b")).toBe("The latest's first message");
  });

  it("a legacy one shows none once the folder's latest is gone", () => {
    state.latest = "s-l";
    state.messages.set("s-l", "The latest's first message");
    manager({ id: "a", cwd: "/work/shop", backend: "claude" });
    expect(firstMessageOf()).toBe("The latest's first message");

    // Its transcript deleted, and no other session in the folder: once the folder is
    // looked at again (60 s), the row says "New session".
    state.latest = null;
    vi.advanceTimersByTime(60_000);
    expect(firstMessageOf()).toBeUndefined();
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
    // Read at load, checked by the start, then the new session's.
    expect(state.reads).toEqual(["s-a", "s-a", "s-b"]);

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

  it("home's coming and going tells the renderer at once, which lists again on it", () => {
    // Spawned on home under the id it named: its first prompt makes that session.
    manager({ ...SHOP, backend: "opencode" });
    pm.startInstance("a");
    state.attention?.context.onHomeShown(true);
    expect(state.sessionIdSends).toEqual([["a", "s-a"]]);
    expect(firstMessageOf()).toBeUndefined();

    // Sent from home: the session is shown, with its first message, well inside the
    // 30 s a listing waits between reads.
    state.messages.set("s-a", "Add a login endpoint");
    state.attention?.context.onHomeShown(false);
    expect(state.sessionIdSends).toEqual([
      ["a", "s-a"],
      ["a", "s-a"],
    ]);
    expect(firstMessageOf()).toBe("Add a login endpoint");

    // `/new`: home again, and the row's first message goes with it.
    state.attention?.context.onHomeShown(true);
    expect(state.sessionIdSends).toHaveLength(3);
    expect(firstMessageOf()).toBeUndefined();
  });

  it("kept by start and restart while its session still has a record", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP });
    expect(pm.startInstance("a")?.firstMessage).toBe("Fix the refund flow");
    expect(pm.restartInstance("a")?.firstMessage).toBe("Fix the refund flow");
    // One read per new record, to check the record is still there.
    expect(state.reads).toEqual(["s-a", "s-a", "s-a"]);

    // One that can't be read just then keeps what was found.
    state.messages.set("s-a", null);
    expect(pm.restartInstance("a")?.firstMessage).toBe("Fix the refund flow");
  });

  it("not carried by a start whose transcript was deleted: the new first prompt shows", () => {
    state.messages.set("s-a", "Fix the refund flow");
    manager({ ...SHOP });
    expect(firstMessageOf()).toBe("Fix the refund flow");

    // Deleted while the contact was stopped: Claude starts a blank conversation under
    // the same id, so the row says "New session".
    state.messages.set("s-a", "");
    expect(pm.startInstance("a")?.firstMessage).toBeUndefined();
    expect(firstMessageOf()).toBeUndefined();

    state.messages.set("s-a", "Add a login endpoint");
    state.attention?.onActivity("waiting");
    expect(firstMessageOf()).toBe("Add a login endpoint");

    // And a restart after a deletion, too.
    state.messages.set("s-a", "");
    expect(pm.restartInstance("a")?.firstMessage).toBeUndefined();
  });

  it("a start whose transcript now starts with another message shows that one", () => {
    state.messages.set("s-a", "Fix refunds");
    manager({ ...SHOP });
    expect(firstMessageOf()).toBe("Fix refunds");

    state.messages.set("s-a", "Add login");
    expect(pm.startInstance("a")?.firstMessage).toBe("Add login");
    expect(firstMessageOf()).toBe("Add login");
  });

  it("a start whose check read fails keeps the message, and the next activity reads it again", () => {
    state.messages.set("s-a", "Fix refunds");
    manager({ ...SHOP });
    expect(firstMessageOf()).toBe("Fix refunds");

    // The transcript starts with "Add login" now, but the check can't read it.
    state.messages.set("s-a", null);
    expect(pm.startInstance("a")?.firstMessage).toBe("Fix refunds");
    state.messages.set("s-a", "Add login");
    expect(firstMessageOf()).toBe("Fix refunds");
    state.attention?.onActivity("waiting");
    expect(firstMessageOf()).toBe("Add login");
  });

  it("a start whose check read fails: a listing reads again 30 s on, keeping it while it fails", () => {
    state.messages.set("s-a", "Fix refunds");
    manager({ ...SHOP });
    state.messages.set("s-a", null);
    expect(pm.startInstance("a")?.firstMessage).toBe("Fix refunds");

    // 30 s after the read that found it: read, failed again, kept.
    vi.advanceTimersByTime(30_000);
    expect(firstMessageOf()).toBe("Fix refunds");
    state.messages.set("s-a", "Add login");
    vi.advanceTimersByTime(29_999);
    expect(firstMessageOf()).toBe("Fix refunds");
    vi.advanceTimersByTime(1);
    expect(firstMessageOf()).toBe("Add login");

    // Read and found: never read again.
    const reads = state.reads.length;
    vi.advanceTimersByTime(60_000);
    state.attention?.onActivity("waiting");
    pm.listInstances();
    expect(state.reads).toHaveLength(reads);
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
