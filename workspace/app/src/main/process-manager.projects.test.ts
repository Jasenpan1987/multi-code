// The projects epic in the stored order (docs/specs/projects/prd.md, Stories B1, B4):
// a project dragged as one block, and where a new, duplicated or forked contact goes.
// contacts.json keeps one list, so both are a matter of where ids sit in it.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import type { SessionStart } from "./backends";
import type { SavedContact } from "./store";

// Nothing here should write to userData (./store is mocked), but anything that does
// lands in a temp folder, never in the builder's.
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "multicode projects-"));

const state: {
  saved: SavedContact[];
  saves: number;
  broadcasts: number;
  // Sessions with a conversation in them, by backend.
  conversations: Set<string>;
  // contacts.json refuses the write (a full disk).
  failSave: boolean;
  // How each spawn was asked to open its session, by folder.
  spawns: { cwd: string; session?: SessionStart }[];
} = { saved: [], saves: 0, broadcasts: 0, conversations: new Set(), failSave: false, spawns: [] };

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
  app: { getPath: () => userData },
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
    if (state.failSave) throw new Error("ENOSPC: no space left on device");
    state.saves++;
    state.saved = contacts.map((c) => ({ ...c }));
  },
}));

vi.mock("./backends", () => ({
  getBackend: (name: string) => ({
    name,
    spawn: (cwd: string, _opts?: unknown, session?: SessionStart) => {
      state.spawns.push({ cwd, session });
      return {
        command: name,
        args: [],
        env: {},
        sessionId: session?.kind === "own" ? session.sessionId : `${name}-minted`,
      };
    },
    forkSession: async (_cwd: string, sessionId: string) => ({
      kind: "fork",
      fromSessionId: sessionId,
    }),
    readRecentTurns: (sessionId: string) => ({
      entries: state.conversations.has(`${name}:${sessionId}`)
        ? [{ kind: "user", text: "hi" }]
        : [],
      hasEarlier: false,
    }),
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: () => ({ handle: () => {}, stop: () => {} }),
    readTranscript: () => [],
    readContextUsage: () => null,
    findLatestSessionId: () => null,
    findLiveSessionId: () => null,
    shownSessionId: () => null,
    buildResumeCommand: () => "x",
  }),
}));

const { ProcessManager } = await import("./process-manager");

const SHOP = "/Users/me/code/shop";
const API = "/Users/me/code/api";
const DOCS = "/Users/me/code/docs";

// The builder's kind of list: projects whose contacts don't all sit together, since
// sessions were added and dragged before grouping existed.
//   s1 shop, a1 api, s2 shop, d1 docs, a2 api
const SAVED: SavedContact[] = [
  { id: "s1", cwd: SHOP, backend: "claude", sessionId: "sess-s1" },
  { id: "a1", cwd: API, backend: "claude", sessionId: "sess-a1" },
  { id: "s2", cwd: SHOP, backend: "opencode", sessionId: "sess-s2" },
  { id: "d1", cwd: DOCS, backend: "claude", sessionId: "sess-d1" },
  { id: "a2", cwd: API, backend: "claude", sessionId: "sess-a2" },
];

function loaded() {
  state.saved = SAVED.map((c) => ({ ...c }));
  const pm = new ProcessManager();
  pm.loadSavedContacts();
  // Loading neither saves nor tells the phone; count only what follows.
  state.saves = 0;
  state.broadcasts = 0;
  return pm;
}

const listed = (pm: InstanceType<typeof ProcessManager>) =>
  pm.listInstances().map((i) => i.id);
const savedIds = () => state.saved.map((c) => c.id);

beforeEach(() => {
  state.saved = [];
  state.saves = 0;
  state.broadcasts = 0;
  state.conversations = new Set();
  state.failSave = false;
  state.spawns = [];
});

afterAll(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

describe("moveProject", () => {
  it("moves every contact of the project as one block, in its own order, and saves once", () => {
    const pm = loaded();
    const after = pm.moveProject(API, SHOP, true);

    expect(after.map((i) => i.id)).toEqual(["a1", "a2", "s1", "s2", "d1"]);
    expect(savedIds()).toEqual(["a1", "a2", "s1", "s2", "d1"]);
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
    // The contacts themselves are as they were.
    expect(state.saved.find((c) => c.id === "s2")).toEqual(SAVED[2]);
  });

  it("puts the project after the target's, before the project that follows it", () => {
    const pm = loaded();
    pm.moveProject(SHOP, API, false);
    // Projects were shop, api, docs; now api, shop, docs.
    expect(savedIds()).toEqual(["a1", "s1", "s2", "d1", "a2"]);
    expect(listed(pm)).toEqual(savedIds());
  });

  it("saves and broadcasts nothing for a drop that changes no project's place", () => {
    const pm = loaded();
    for (const [drag, target, before] of [
      [SHOP, SHOP, true],
      [SHOP, API, true],
      [API, SHOP, false],
      [DOCS, API, false],
    ] as const) {
      expect(pm.moveProject(drag, target, before).map((i) => i.id)).toEqual(
        SAVED.map((c) => c.id)
      );
    }
    expect(state.saves).toBe(0);
    expect(state.broadcasts).toBe(0);
  });

  it("refuses a folder no contact has, as the dragged project or the target", () => {
    const pm = loaded();
    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    pm.moveProject("/Users/me/code/gone", SHOP, true);
    pm.moveProject(DOCS, "/Users/me/code/gone", true);
    // A folder is matched exactly, as grouping does.
    pm.moveProject(`${DOCS}/`, SHOP, true);

    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    expect(state.saves).toBe(0);
    expect(state.broadcasts).toBe(0);
  });
});

describe("a move contacts.json refuses", () => {
  it("leaves the old order, and the same drop goes through once the disk recovers", () => {
    const pm = loaded();
    state.failSave = true;
    expect(() => pm.moveProject(API, SHOP, true)).toThrow("ENOSPC");
    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    expect(savedIds()).toEqual(SAVED.map((c) => c.id));
    expect(state.broadcasts).toBe(0);

    state.failSave = false;
    const after = pm.moveProject(API, SHOP, true);
    expect(after.map((i) => i.id)).toEqual(["a1", "a2", "s1", "s2", "d1"]);
    expect(savedIds()).toEqual(["a1", "a2", "s1", "s2", "d1"]);
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
  });

  it("is the same for one contact's drag", () => {
    const pm = loaded();
    state.failSave = true;
    expect(() => pm.moveInstance("s2", "s1", true)).toThrow("ENOSPC");
    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    expect(state.broadcasts).toBe(0);

    state.failSave = false;
    pm.moveInstance("s2", "s1", true);
    expect(savedIds()).toEqual(["s2", "a1", "s1", "d1", "a2"]);
    expect(listed(pm)).toEqual(savedIds());
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
  });
});

describe("moveInstance", () => {
  it("moves a session inside its project without moving the project", () => {
    const pm = loaded();
    // api's first contact (a1) dropped below its last (a2): api keeps its place
    // between shop and docs, rather than dropping below docs with a1.
    const after = pm.moveInstance("a1", "a2", false);
    expect(after.map((i) => i.id)).toEqual(["s1", "a2", "s2", "d1", "a1"]);
    expect(savedIds()).toEqual(["s1", "a2", "s2", "d1", "a1"]);
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
    // The same places hold api's contacts; every other contact stayed put.
    expect(savedIds().filter((id) => !id.startsWith("a"))).toEqual(["s1", "s2", "d1"]);
    expect(savedIds().indexOf("s1")).toBe(0);
    expect(savedIds().indexOf("d1")).toBe(3);
  });

  it("refuses a drag onto another project's session, saving and telling nobody", () => {
    const pm = loaded();
    for (const [drag, target, before] of [
      ["d1", "s1", true],
      ["s1", "a2", false],
      ["a1", "d1", true],
    ] as const) {
      expect(pm.moveInstance(drag, target, before).map((i) => i.id)).toEqual(
        SAVED.map((c) => c.id)
      );
    }
    expect(state.saves).toBe(0);
    expect(state.broadcasts).toBe(0);
  });

  it("does nothing for a drop in place or an unknown id", () => {
    const pm = loaded();
    pm.moveInstance("s1", "s2", true);
    pm.moveInstance("s1", "s1", false);
    pm.moveInstance("gone", "s1", true);
    pm.moveInstance("s1", "gone", true);
    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    expect(state.saves).toBe(0);
    expect(state.broadcasts).toBe(0);
  });
});

describe("removeInstance", () => {
  it("a project's first contact: its next one takes the slot, so the project keeps its place", () => {
    const pm = loaded();
    // Dropping s1 alone would put shop below api: [a1, s2, d1, a2].
    pm.removeInstance("s1");
    expect(listed(pm)).toEqual(["s2", "a1", "d1", "a2"]);
    expect(savedIds()).toEqual(["s2", "a1", "d1", "a2"]);
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);

    // And after a restart.
    const again = new ProcessManager();
    again.loadSavedContacts();
    expect(listed(again)).toEqual(["s2", "a1", "d1", "a2"]);

    // api's first: docs stays below it.
    pm.removeInstance("a1");
    expect(savedIds()).toEqual(["s2", "a2", "d1"]);
  });

  it("a later contact, or a project's last, is just dropped", () => {
    const pm = loaded();
    pm.removeInstance("s2");
    expect(savedIds()).toEqual(["s1", "a1", "d1", "a2"]);
    pm.removeInstance("d1");
    expect(listed(pm)).toEqual(["s1", "a1", "a2"]);
    expect(savedIds()).toEqual(["s1", "a1", "a2"]);
  });
});

describe("where a new contact goes", () => {
  it("createInstance in a folder with no project yet goes to the top of the list", () => {
    const pm = loaded();
    const added = pm.createInstance("/Users/me/code/new");

    expect(listed(pm)).toEqual([added.id, "s1", "a1", "s2", "d1", "a2"]);
    expect(savedIds()).toEqual(listed(pm));
  });

  it("createInstance in an existing project goes to the top of that project", () => {
    const pm = loaded();
    const added = pm.createInstance(API, undefined, "opencode");

    expect(listed(pm)).toEqual(["s1", added.id, "a1", "s2", "d1", "a2"]);
    expect(savedIds()).toEqual(listed(pm));
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
  });

  it("Duplicate goes to the top of its project, on either backend", () => {
    const pm = loaded();
    const copy = pm.duplicateInstance("a2")!;
    const other = pm.duplicateInstance("d1", "opencode")!;

    expect(copy.cwd).toBe(API);
    expect(other.cwd).toBe(DOCS);
    expect(listed(pm)).toEqual(["s1", copy.id, "a1", "s2", other.id, "d1", "a2"]);
    expect(savedIds()).toEqual(listed(pm));
  });

  it("Fork goes to the top of its project", async () => {
    state.conversations.add("claude:sess-d1");
    const pm = loaded();
    const copy = await pm.forkInstance("d1");

    expect(copy.cwd).toBe(DOCS);
    expect(listed(pm)).toEqual(["s1", "a1", "s2", copy.id, "d1", "a2"]);
    expect(savedIds()).toEqual(listed(pm));
  });

  it("a new session from a project's header: fresh, no alias, top of its project", () => {
    const pm = loaded();
    const added = pm.newSessionInProject(DOCS, "opencode");

    expect(added.cwd).toBe(DOCS);
    expect(added.backend).toBe("opencode");
    expect(added.alias).toBeUndefined();
    expect(added.name).toBe("docs");
    // Never the folder's latest session, which d1 may be in.
    expect(state.spawns.at(-1)).toEqual({ cwd: DOCS, session: { kind: "fresh" } });
    expect(listed(pm)).toEqual(["s1", "a1", "s2", added.id, "d1", "a2"]);
    expect(savedIds()).toEqual(listed(pm));
    expect(state.saves).toBe(1);
    expect(state.broadcasts).toBe(1);
  });

  it("refuses a new session in a folder no contact has", () => {
    const pm = loaded();
    expect(() => pm.newSessionInProject("/Users/me/code/gone", "claude")).toThrow(
      "That project is no longer in the list."
    );
    // Matched exactly, as grouping does.
    expect(() => pm.newSessionInProject(`${SHOP}/`, "claude")).toThrow();
    expect(listed(pm)).toEqual(SAVED.map((c) => c.id));
    expect(state.saves).toBe(0);
    expect(state.spawns).toEqual([]);
  });

  it("the first contact in an empty list is the list", () => {
    const pm = new ProcessManager();
    const added = pm.createInstance(SHOP);
    expect(listed(pm)).toEqual([added.id]);
  });
});
