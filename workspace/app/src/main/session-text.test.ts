// The index behind "Said in a session" (docs/specs/session-search/prd.md, Story 4),
// over a fake reader that plays the backends' part.

import { describe, expect, it } from "vitest";
import { HIT_TEXT_MAX, SessionTextIndex, type ReadMessages } from "./session-text";
import type { MessagesRead, SessionMessage } from "./backends/types";

// Each session's record as a list of messages; a read from `from` returns those at
// or after it, as an OpenCode read does (the last one again).
function fakeRecords() {
  const records = new Map<string, SessionMessage[]>();
  const reads: string[] = [];
  const read: ReadMessages = async (backend, sessionId, from): Promise<MessagesRead | null> => {
    reads.push(`${backend}:${sessionId}@${from}`);
    if (sessionId === "broken") return null;
    if (sessionId === "throws") throw new Error("EIO");
    const all = records.get(sessionId) ?? [];
    const messages = all.filter((m) => m.pos >= from);
    return { from, messages, next: all.at(-1)?.pos ?? from };
  };
  return { records, reads, read };
}

const you = (pos: number, text: string): SessionMessage => ({ who: "you", text, pos, at: pos * 1000 });
const agent = (pos: number, text: string): SessionMessage => ({ who: "agent", text, pos, at: pos * 1000 });

describe("SessionTextIndex", () => {
  it("finds the newest message every word is in, and counts the others", async () => {
    const { records, read } = fakeRecords();
    records.set("sa", [you(1, "Check the Redis cache"), agent(2, "Redis evicts keys; the cache is fine"), you(3, "ok")]);
    records.set("sb", [you(1, "dark mode toggle"), agent(2, "Added the toggle")]);
    const index = new SessionTextIndex(read);
    index.track([
      { instanceId: "a", backend: "claude", sessionId: "sa" },
      { instanceId: "b", backend: "opencode", sessionId: "sb" },
    ]);
    expect(index.search(["redis"]).reading).toBe(2);
    await index.refresh();

    const answer = index.search(["redis", "cache"]);
    expect(answer.reading).toBe(0);
    expect(answer.hits).toEqual([
      { instanceId: "a", who: "agent", text: "Redis evicts keys; the cache is fine", at: 2000, more: 1 },
    ]);
    expect(answer.firstMessages).toEqual({ a: "Check the Redis cache", b: "dark mode toggle" });
    // Every word in one message, not spread over two.
    expect(index.search(["dark", "added"]).hits).toEqual([]);
    expect(index.search(["toggle"]).hits.map((h) => h.instanceId)).toEqual(["b"]);
  });

  it("reads only what is new, and replaces what a read starts again from", async () => {
    const { records, reads, read } = fakeRecords();
    records.set("sa", [you(1, "first"), agent(5, "writing a rep")]);
    const index = new SessionTextIndex(read);
    index.track([{ instanceId: "a", backend: "opencode", sessionId: "sa" }]);
    await index.refresh();
    // The reply grew in place, and a new prompt came.
    records.set("sa", [you(1, "first"), agent(5, "writing a reply about sqlite"), you(9, "thanks")]);
    await index.refresh();
    expect(reads).toEqual(["opencode:sa@0", "opencode:sa@5"]);
    expect(index.search(["rep"]).hits[0].text).toBe("writing a reply about sqlite");
    expect(index.search(["rep"]).hits[0].more).toBe(0);
    expect(index.search(["thanks"]).hits).toHaveLength(1);
  });

  it("starts again for a contact on another session, and drops a removed one", async () => {
    const { records, read } = fakeRecords();
    records.set("old", [you(1, "before clear")]);
    records.set("new", [you(1, "after clear")]);
    const index = new SessionTextIndex(read);
    index.track([{ instanceId: "a", backend: "claude", sessionId: "old" }]);
    await index.refresh();
    index.track([{ instanceId: "a", backend: "claude", sessionId: "new" }]);
    expect(index.search(["clear"]).reading).toBe(1);
    await index.refresh();
    expect(index.search(["clear"]).hits.map((h) => h.text)).toEqual(["after clear"]);
    index.track([]);
    expect(index.search(["clear"])).toEqual({ hits: [], firstMessages: {}, reading: 0 });
  });

  it("counts a session it can't read as read, with nothing in it", async () => {
    const { read } = fakeRecords();
    const index = new SessionTextIndex(read);
    index.track([
      { instanceId: "a", backend: "claude", sessionId: "broken" },
      { instanceId: "b", backend: "claude", sessionId: "throws" },
    ]);
    await index.refresh();
    expect(index.search(["x"])).toEqual({ hits: [], firstMessages: {}, reading: 0 });
  });

  it("runs one read at a time, and one more pass for a call made meanwhile", async () => {
    const { records, reads, read } = fakeRecords();
    records.set("sa", [you(1, "one")]);
    const index = new SessionTextIndex(read);
    index.track([{ instanceId: "a", backend: "claude", sessionId: "sa" }]);
    const first = index.refresh();
    const second = index.refresh();
    const third = index.refresh();
    expect(second).toBe(first);
    expect(third).toBe(first);
    await first;
    expect(reads).toEqual(["claude:sa@0", "claude:sa@1"]);
  });

  it("drops a read whose contact moved on while it ran", async () => {
    const { records, read } = fakeRecords();
    records.set("old", [you(1, "stale words")]);
    let release = () => {};
    const slow: ReadMessages = async (b, s, f) => {
      await new Promise<void>((r) => (release = r));
      return read(b, s, f);
    };
    const index = new SessionTextIndex(slow);
    index.track([{ instanceId: "a", backend: "claude", sessionId: "old" }]);
    const running = index.refresh();
    index.track([{ instanceId: "a", backend: "claude", sessionId: "new" }]);
    release();
    await Promise.resolve();
    release();
    await running;
    expect(index.search(["stale"]).hits).toEqual([]);
  });

  it("cuts a long message from the start of the line its match is on", async () => {
    const { records, read } = fakeRecords();
    // One line, the match 3000 characters in, in a message twice the cut.
    const line = "First the schema. " + "x".repeat(3000) + " the migration needs a lock ";
    const long = "Intro\n" + line + "y".repeat(HIT_TEXT_MAX * 2);
    records.set("sa", [agent(1, long)]);
    const index = new SessionTextIndex(read);
    index.track([{ instanceId: "a", backend: "claude", sessionId: "sa" }]);
    await index.refresh();
    const text = index.search(["migration"]).hits[0].text;
    expect(text.startsWith("First the schema.")).toBe(true);
    expect(text).toContain("migration");
  });

  it("cuts a long message around its match", async () => {
    const { records, read } = fakeRecords();
    const long = "a".repeat(HIT_TEXT_MAX * 2) + " needle " + "b".repeat(100);
    records.set("sa", [agent(1, long)]);
    const index = new SessionTextIndex(read);
    index.track([{ instanceId: "a", backend: "claude", sessionId: "sa" }]);
    await index.refresh();
    const text = index.search(["needle"]).hits[0].text;
    expect(text.length).toBeLessThanOrEqual(HIT_TEXT_MAX);
    expect(text).toContain("needle");
  });
});
