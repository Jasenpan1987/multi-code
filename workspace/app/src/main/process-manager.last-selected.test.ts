// When each contact was last selected (docs/specs/session-search/prd.md, Story 2):
// the search box lists recent sessions in that order. It is kept in contacts.json
// with the contact, so the order survives a restart.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedContact } from "./store";

const state: { saved: SavedContact[]; broadcasts: number; failSave: boolean } = {
  saved: [],
  broadcasts: 0,
  failSave: false,
};

vi.mock("node-pty", () => ({
  spawn: () => ({
    write: () => {},
    onData: () => {},
    onExit: () => {},
    resize: () => {},
    kill: () => {},
    pid: 4242,
  }),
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
  },
}));

vi.mock("./shell-manager", () => ({ shellManager: { kill: () => {} } }));

vi.mock("./store", () => ({
  loadContacts: () => state.saved.map((c) => ({ ...c })),
  saveContacts: (contacts: SavedContact[]) => {
    if (state.failSave) throw new Error("EROFS: read-only file system");
    state.saved = contacts.map((c) => ({ ...c }));
  },
}));

vi.mock("./backends", () => ({
  getBackend: (name: string) => ({
    name,
    spawn: (_cwd: string, _opts?: unknown, session?: { kind: string; sessionId?: string }) => ({
      command: name,
      args: [],
      env: {},
      sessionId: session?.kind === "own" ? session.sessionId : "minted",
    }),
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: () => ({ handle: () => {}, stop: () => {} }),
    readTranscript: () => [],
    readContextUsage: () => null,
    findLatestSessionId: () => null,
    findLiveSessionId: () => null,
    buildResumeCommand: () => "x",
  }),
}));

const { ProcessManager } = await import("./process-manager");
const A: SavedContact = { id: "a", cwd: "/p/billing", backend: "claude", sessionId: "s-a" };
const B: SavedContact = { id: "b", cwd: "/p/portal", backend: "claude", sessionId: "s-b" };

beforeEach(() => {
  state.saved = [];
  state.broadcasts = 0;
  state.failSave = false;
});

describe("markSelected", () => {
  it("saves the time with the contact and shows it in the listing", () => {
    state.saved = [{ ...A }, { ...B }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    const before = Date.now();
    const at = pm.markSelected("a");

    expect(at).toBeGreaterThanOrEqual(before);
    expect(state.saved.find((c) => c.id === "a")?.lastSelectedAt).toBe(at);
    expect(state.saved.find((c) => c.id === "b")?.lastSelectedAt).toBeUndefined();
    expect(pm.listInstances().find((i) => i.id === "a")?.lastSelectedAt).toBe(at);
  });

  it("keeps the time across a restart", () => {
    state.saved = [{ ...A, lastSelectedAt: 1234 }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    expect(pm.listInstances()[0].lastSelectedAt).toBe(1234);
    // A save of something else writes it back unchanged.
    pm.setAlias("a", "refunds");
    expect(state.saved[0].lastSelectedAt).toBe(1234);
  });

  it("keeps the time through a start and a restart", () => {
    state.saved = [{ ...A, lastSelectedAt: 1234 }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    pm.startInstance("a");
    expect(pm.listInstances()[0].lastSelectedAt).toBe(1234);
    expect(state.saved[0].lastSelectedAt).toBe(1234);
    pm.killInstance("a");
    pm.restartInstance("a");
    expect(pm.listInstances()[0].lastSelectedAt).toBe(1234);
  });

  it("drops a stored value that is not a time", () => {
    state.saved = [{ ...A, lastSelectedAt: "yesterday" as unknown as number }, { ...B, lastSelectedAt: -5 }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    expect(pm.listInstances().map((i) => i.lastSelectedAt)).toEqual([undefined, undefined]);
  });

  it("does nothing for an unknown contact", () => {
    state.saved = [{ ...A }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    expect(pm.markSelected("nope")).toBeNull();
    expect(state.saved[0].lastSelectedAt).toBeUndefined();
  });

  it("keeps the time in memory when the save fails, and tells nobody", () => {
    state.saved = [{ ...A }];
    const pm = new ProcessManager();
    pm.loadSavedContacts();
    state.failSave = true;

    const at = pm.markSelected("a");

    expect(at).not.toBeNull();
    expect(pm.listInstances()[0].lastSelectedAt).toBe(at);
    expect(state.saved[0].lastSelectedAt).toBeUndefined();
    expect(state.broadcasts).toBe(0);
  });
});
