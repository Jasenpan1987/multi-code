// What was said in each session of the sidebar, for the search box's "Said in a
// session" (docs/specs/session-search/prd.md, Story 4). In memory only: no copy of a
// conversation is ever written (G-1403). Each session's record is read once from the
// start, then only what is new, through its backend (`readMessagesFrom`).

import type { BackendName, MessagesRead, SessionMessage } from "./backends/types";

/** A session the index keeps: the contact's current one. */
export interface TrackedSession {
  instanceId: string;
  backend: BackendName;
  sessionId: string;
}

/** How the index reads a session, from a point on (a backend's readMessagesFrom). */
export type ReadMessages = (
  backend: BackendName,
  sessionId: string,
  from: number
) => Promise<MessagesRead | null>;

/** The newest message of one session that every typed word is in. */
export interface SaidHit {
  instanceId: string;
  who: SessionMessage["who"];
  text: string;
  at?: number;
  /** How many other messages of the session match too. */
  more: number;
}

export interface SaidAnswer {
  hits: SaidHit[];
  /** Each session's first prompt, by contact, once its record has been read. */
  firstMessages: Record<string, string>;
  /** Sessions whose record hasn't been read yet. */
  reading: number;
}

// The longest message text an answer carries: the box shows a line of it, and the
// quote bar a few. A reply can run to pages.
export const HIT_TEXT_MAX = 4000;
// How much of a cut message comes before its match.
const HIT_TEXT_LEAD = 400;
// The first message is shown as one line.
const FIRST_MESSAGE_MAX = 500;

interface Held {
  backend: BackendName;
  sessionId: string;
  messages: (SessionMessage & { lower: string })[];
  // Where the next read starts.
  next: number;
  // Read at least once, readable or not: nothing more to wait for.
  read: boolean;
}

export class SessionTextIndex {
  private held = new Map<string, Held>();
  private running: Promise<void> | null = null;
  private again = false;

  constructor(private readonly read: ReadMessages) {}

  /**
   * The sessions to keep, one per contact. A contact on another session than before
   * (`/clear`, a fork, another backend) starts again from nothing; a contact no
   * longer listed is dropped with what was read of it.
   */
  track(sessions: readonly TrackedSession[]): void {
    const listed = new Set<string>();
    for (const s of sessions) {
      listed.add(s.instanceId);
      const held = this.held.get(s.instanceId);
      if (held && held.backend === s.backend && held.sessionId === s.sessionId) continue;
      this.held.set(s.instanceId, {
        backend: s.backend,
        sessionId: s.sessionId,
        messages: [],
        next: 0,
        read: false,
      });
    }
    for (const id of this.held.keys()) if (!listed.has(id)) this.held.delete(id);
  }

  /**
   * Reads what is new in every session, one at a time. A call while a read runs
   * waits for it, and one more pass then picks up what changed meanwhile.
   */
  refresh(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.pass();
      } while (this.again);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async pass(): Promise<void> {
    // The sessions as they are now: one tracked while this pass runs waits for the next.
    for (const [id, held] of Array.from(this.held)) {
      let result: MessagesRead | null;
      try {
        result = await this.read(held.backend, held.sessionId, held.next);
      } catch {
        result = null;
      }
      // Tracked anew meanwhile (another session, removed): this read is of no use.
      if (this.held.get(id) !== held) continue;
      if (result) {
        const kept = held.messages.filter((m) => m.pos < result.from);
        const added = result.messages.map((m) => ({ ...m, lower: m.text.toLowerCase() }));
        held.messages = [...kept, ...added];
        held.next = result.next;
      }
      held.read = true;
    }
  }

  /**
   * The sessions with a message every word is in (lower case, as typed): for each,
   * its newest such message and how many others match. In tracking order; the box
   * orders them itself.
   */
  search(words: readonly string[]): SaidAnswer {
    const hits: SaidHit[] = [];
    const firstMessages: Record<string, string> = {};
    let reading = 0;
    for (const [instanceId, held] of this.held) {
      if (!held.read) reading++;
      const first = held.messages.find((m) => m.who === "you");
      if (first) firstMessages[instanceId] = first.text.slice(0, FIRST_MESSAGE_MAX);
      if (words.length === 0) continue;
      let newest: (typeof held.messages)[number] | undefined;
      let count = 0;
      for (let i = held.messages.length - 1; i >= 0; i--) {
        const m = held.messages[i];
        if (!words.every((w) => m.lower.includes(w))) continue;
        count++;
        newest ??= m;
      }
      if (newest) {
        hits.push({
          instanceId,
          who: newest.who,
          text: around(newest.text, newest.lower, words),
          at: newest.at,
          more: count - 1,
        });
      }
    }
    return { hits, firstMessages, reading };
  }
}

// A long message cut to HIT_TEXT_MAX with its first match inside, from a little
// before it. Lower-casing that changes the length leaves the start as it is.
function around(text: string, lower: string, words: readonly string[]): string {
  if (text.length <= HIT_TEXT_MAX) return text;
  const at = lower.length === text.length ? Math.min(...words.map((w) => lower.indexOf(w))) : 0;
  const start = Math.max(0, Math.min(at - HIT_TEXT_LEAD, text.length - HIT_TEXT_MAX));
  return text.slice(start, start + HIT_TEXT_MAX);
}
