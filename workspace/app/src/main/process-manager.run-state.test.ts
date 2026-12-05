// A session counts as working only by what it does (rough-edges Story 4): xterm's
// focus reports and mouse motion or wheel reports go down the same channel as keys,
// but they aren't the builder giving it work, so an idle session stays idle and a
// quit doesn't ask about it.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityCallback } from "./backends/types";

interface Spawn {
  pid: number;
  written: string[];
  report: ActivityCallback;
}
const spawns: Spawn[] = [];
let nextPid = 700;

vi.mock("node-pty", () => ({
  spawn: () => {
    const spawn: Spawn = { pid: nextPid++, written: [], report: () => {} };
    spawns.push(spawn);
    return {
      write: (data: string) => spawn.written.push(data),
      onData: () => {},
      onExit: () => {},
      resize: () => {},
      kill: () => {},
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
    broadcastInstances: () => {},
    broadcastOutput: () => {},
    broadcastResize: () => {},
    isReading: () => false,
  },
}));

vi.mock("./shell-manager", () => ({ shellManager: { kill: () => {} } }));
vi.mock("./store", () => ({ loadContacts: () => [], saveContacts: () => {} }));

vi.mock("./backends", () => ({
  getBackend: (name: string) => ({
    name,
    spawn: () => ({ command: name, args: [], env: {}, sessionId: "s-1" }),
    discoverSessionId: () => ({ cancel: () => {} }),
    createHookAttention: (pid: number, onActivity: ActivityCallback) => {
      const spawn = spawns.find((s) => s.pid === pid);
      if (spawn) spawn.report = onActivity;
      return { handle: () => {}, stop: () => {} };
    },
    readTranscript: () => [],
    readContextUsage: () => null,
    readFirstMessage: () => "",
    findLatestSessionId: () => null,
    findLiveSessionId: () => null,
    interrupt: { keys: ["\x1b"], gapMs: 0 },
  }),
}));

const { ProcessManager } = await import("./process-manager");
type Manager = InstanceType<typeof ProcessManager>;

// A Claude session whose turn has ended: idle.
function idleSession(manager: Manager, cwd = "/p/shop"): string {
  const { id } = manager.createInstance(cwd, undefined, "claude");
  spawns.at(-1)?.report("waiting");
  expect(manager.infoOf(id)?.runState).toBe("idle");
  return id;
}

beforeEach(() => {
  spawns.length = 0;
});

describe("what makes a session count as working", () => {
  it("focus reports leave an idle session idle, and still reach the CLI", () => {
    const manager = new ProcessManager();
    const id = idleSession(manager);

    manager.writeToInstance(id, "\x1b[I");
    manager.writeToInstance(id, "\x1b[O");
    manager.writeToInstance(id, "\x1b[O\x1b[I");

    expect(manager.infoOf(id)?.runState).toBe("idle");
    expect(spawns.at(-1)?.written).toEqual(["\x1b[I", "\x1b[O", "\x1b[O\x1b[I"]);
  });

  it("mouse motion and the wheel leave it idle", () => {
    const manager = new ProcessManager();
    const id = idleSession(manager);

    manager.writeToInstance(id, "\x1b[<35;40;12M"); // motion, no button
    manager.writeToInstance(id, "\x1b[<35;41;12M\x1b[<35;42;13M");
    manager.writeToInstance(id, "\x1b[<64;42;13M\x1b[<65;42;13M"); // wheel up, down
    manager.writeToInstance(id, "\x1b[I\x1b[<35;10;3M"); // focus, then a move

    expect(manager.infoOf(id)?.runState).toBe("idle");
  });

  it.each([
    ["a typed key", "h"],
    ["Esc", "\x1b"],
    ["Enter", "\r"],
    ["a click, which can pick something in the TUI", "\x1b[<0;42;13M"],
    ["a key alongside a focus report", "\x1b[Iy"],
    ["a key alongside a mouse move", "\x1b[<35;40;12My"],
  ])("%s marks it busy", (_name, data) => {
    const manager = new ProcessManager();
    const id = idleSession(manager);

    manager.writeToInstance(id, data);

    expect(manager.infoOf(id)?.runState).toBe("busy");
  });

  it("a prompt from the compose box or the phone marks it busy", () => {
    const manager = new ProcessManager();
    const id = idleSession(manager);

    manager.sendPrompt(id, "carry on");

    expect(manager.infoOf(id)?.runState).toBe("busy");
  });

  it("a quit asks only about the sessions that work", () => {
    const manager = new ProcessManager();
    const idle = idleSession(manager, "/p/shop");
    const working = idleSession(manager, "/p/billing");
    const waiting = idleSession(manager, "/p/portal");

    // The pointer crosses every terminal on its way to the menu; focus moves about.
    for (const id of [idle, working, waiting]) {
      manager.writeToInstance(id, "\x1b[I\x1b[<35;10;3M\x1b[O");
    }
    manager.writeToInstance(working, "fix the build\r");
    spawns[2].report("prompt");

    // In list order: a new session goes to the top.
    expect(manager.unfinishedInstances()).toEqual([
      { id: waiting, name: "portal", state: "blocked" },
      { id: working, name: "billing", state: "busy" },
    ]);
  });
});
