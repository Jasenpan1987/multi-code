// "Said in a session" through ProcessManager (docs/specs/session-search/prd.md,
// Story 4): which session of each contact is searched, and the answer it gives.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedContact } from "./store";
import type { MessagesRead, SessionMessage } from "./backends/types";

const state: { saved: SavedContact[]; records: Map<string, SessionMessage[]>; reads: string[] } = {
  saved: [],
  records: new Map(),
  reads: [],
};

vi.mock("node-pty", () => ({
  spawn: () => ({ write: () => {}, onData: () => {}, onExit: () => {}, resize: () => {}, kill: () => {}, pid: 4242 }),
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/tmp" },
  BrowserWindow: { getAllWindows: () => [] },
}));

vi.mock("./remote/ws-server", () => ({
  remoteServer: { broadcastExit: () => {}, broadcastInstances: () => {}, broadcastOutput: () => {} },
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
    spawn: () => ({ command: name, args: [], env: {}, sessionId: "minted" }),
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: () => ({ handle: () => {}, stop: () => {} }),
    readTranscript: () => [],
    readContextUsage: () => null,
    readFirstMessage: () => "",
    // A folder with no session of a contact's own has none to fall back on.
    findLatestSessionId: () => null,
    findLiveSessionId: () => null,
    buildResumeCommand: () => "x",
    readMessagesFrom: async (sessionId: string, from: number): Promise<MessagesRead> => {
      state.reads.push(`${name}:${sessionId}@${from}`);
      const all = state.records.get(sessionId) ?? [];
      return { from, messages: all.filter((m) => m.pos >= from), next: all.at(-1)?.pos ?? from };
    },
  }),
}));

const { ProcessManager } = await import("./process-manager");

const you = (pos: number, text: string): SessionMessage => ({ who: "you", text, pos });
const agent = (pos: number, text: string): SessionMessage => ({ who: "agent", text, pos });

beforeEach(() => {
  state.saved = [
    { id: "a", cwd: "/p/web", backend: "claude", sessionId: "s-a" },
    { id: "b", cwd: "/p/api", backend: "opencode", sessionId: "s-b" },
    { id: "c", cwd: "/p/new", backend: "claude" },
  ];
  state.records = new Map([
    ["s-a", [you(1, "Check the Redis cache"), agent(2, "Redis is fine")]],
    ["s-b", [you(1, "add a dark mode"), agent(2, "Done, dark by default")]],
  ]);
  state.reads = [];
});

describe("searchSaid", () => {
  it("searches each contact's own session, through its backend", async () => {
    const pm = new ProcessManager();
    pm.loadSavedContacts();

    const answer = await pm.searchSaid(["redis"]);

    expect(answer.reading).toBe(0);
    expect(answer.hits).toEqual([{ instanceId: "a", who: "agent", text: "Redis is fine", more: 1 }]);
    expect(answer.firstMessages).toEqual({ a: "Check the Redis cache", b: "add a dark mode" });
    // The contact with no session yet isn't read at all.
    expect(state.reads.sort()).toEqual(["claude:s-a@0", "opencode:s-b@0"]);
  });

  it("reads only what is new on the next search", async () => {
    const pm = new ProcessManager();
    pm.loadSavedContacts();
    await pm.searchSaid([]);
    state.records.set("s-a", [...(state.records.get("s-a") ?? []), you(3, "now the sidebar")]);

    const answer = await pm.searchSaid(["sidebar"]);

    expect(answer.hits.map((h) => h.instanceId)).toEqual(["a"]);
    expect(state.reads).toContain("claude:s-a@2");
  });

  it("leaves out an OpenCode terminal on its home screen, which shows no session", async () => {
    const pm = new ProcessManager();
    pm.loadSavedContacts();
    (pm as unknown as { instances: Map<string, { homeShown?: boolean }> }).instances.get("b")!.homeShown = true;

    const answer = await pm.searchSaid(["dark"]);

    expect(answer.hits).toEqual([]);
    expect(Object.keys(answer.firstMessages)).toEqual(["a"]);
  });

  it("drops a removed contact", async () => {
    const pm = new ProcessManager();
    pm.loadSavedContacts();
    await pm.searchSaid([]);
    pm.removeInstance("a");

    const answer = await pm.searchSaid(["redis"]);

    expect(answer.hits).toEqual([]);
    expect(Object.keys(answer.firstMessages)).toEqual(["b"]);
  });

  it("answers with what it has when a read takes long, and says how many it hasn't read", async () => {
    const pm = new ProcessManager();
    pm.loadSavedContacts();
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    // Every read held until released: the index's reader, wrapped.
    const index = (pm as unknown as { sessionText: { read: (...a: unknown[]) => Promise<unknown> } })
      .sessionText;
    const read = index.read;
    index.read = async (...args: unknown[]) => {
      await gate;
      return read(...args);
    };

    const answer = await pm.searchSaid(["redis"], 20);

    expect(answer).toEqual({ hits: [], firstMessages: {}, reading: 2 });
    release();
    const later = await pm.searchSaid(["redis"], 1000);
    expect(later.reading).toBe(0);
    expect(later.hits).toHaveLength(1);
  });
});
