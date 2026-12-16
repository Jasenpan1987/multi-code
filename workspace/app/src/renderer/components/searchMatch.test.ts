import { describe, expect, it } from "vitest";
import {
  emptyList,
  highlightRanges,
  matchScore,
  matchSessions,
  searchItems,
  readingLabel,
  saidBy,
  saidNeedle,
  saidRows,
  searchChord,
  searchWords,
  shownText,
  snippet,
  type SearchSource,
} from "./searchMatch";

// Sessions like the mock's (.omt/probes/session-search/session-search.html).
const SESSIONS: SearchSource[] = [
  { id: "s1", cwd: "/p/web-portal", alias: "login bug", name: "login bug", lastSelectedAt: 50 },
  { id: "s2", cwd: "/p/web-portal", alias: "导出 CSV", name: "导出 CSV", lastSelectedAt: 90 },
  {
    id: "s6",
    cwd: "/p/billing-api",
    alias: "退款流程",
    name: "退款流程",
    note: { text: "等财务确认税率再继续" },
    firstMessage: "退款要走审批",
  },
  {
    id: "s7",
    cwd: "/p/docs-site",
    alias: "theme",
    name: "theme",
    firstMessage: "Add a dark mode toggle",
    lastSelectedAt: 70,
  },
  {
    id: "s8",
    cwd: "/p/receipt-scanner-wt/ocr-spike",
    projectCwd: "/p/receipt-scanner",
    alias: "invoices",
    name: "invoices",
  },
  { id: "s9", cwd: "/p/kart-game", name: "kart-game", firstMessage: "Tune the drift physics" },
  { id: "s10", cwd: "/p/old-landing", name: "old-landing" },
];

const items = (unread: Record<string, number> = {}, firsts: Record<string, string> = {}) =>
  searchItems(SESSIONS, new Map(Object.entries(unread)), new Map(Object.entries(firsts)));

const ids = (list: { id: string }[]) => list.map((i) => i.id);
const found = (query: string, list = items()) =>
  matchSessions(searchWords(query), list).map((m) => m.item.id);

describe("searchItems", () => {
  it("names each session as its sidebar row does", () => {
    const byId = new Map(items().map((i) => [i.id, i]));
    expect(byId.get("s1")?.name).toBe("login bug");
    // Named after its folder: the row reads its first message, a stand-in.
    expect(byId.get("s9")).toMatchObject({
      name: "Tune the drift physics",
      placeholder: true,
      firstMessage: undefined,
    });
    expect(byId.get("s10")).toMatchObject({ name: "New session", placeholder: true });
  });

  it("gives the project as its header names it, a worktree's main folder", () => {
    const s8 = items().find((i) => i.id === "s8");
    expect(s8).toMatchObject({
      project: "receipt-scanner",
      projectCwd: "/p/receipt-scanner",
      worktree: "ocr-spike",
    });
    expect(items().find((i) => i.id === "s1")?.worktree).toBeUndefined();
  });

  it("takes main's first message for a renamed row that has none of its own", () => {
    expect(items({}, { s1: "Users get logged out\nafter 5 minutes" })[0].firstMessage).toBe(
      "Users get logged out"
    );
    // The instance's own wins.
    expect(items({}, { s7: "other" }).find((i) => i.id === "s7")?.firstMessage).toBe(
      "Add a dark mode toggle"
    );
  });
});

describe("emptyList", () => {
  it("lists the waiting sessions, then the rest by last selected, the one on screen last", () => {
    const list = emptyList(items({ s6: 1, s1: 2 }), "s2");
    expect(ids(list.waiting)).toEqual(["s1", "s6"]);
    expect(ids(list.recent)).toEqual(["s7", "s8", "s9", "s10", "s2"]);
  });

  it("never lists the session on screen as waiting", () => {
    const list = emptyList(items({ s2: 3 }), "s2");
    expect(list.waiting).toEqual([]);
    expect(ids(list.recent).at(-1)).toBe("s2");
  });

  it("keeps never-selected sessions in the list's order", () => {
    expect(ids(emptyList(items(), null).recent)).toEqual(["s2", "s7", "s1", "s6", "s8", "s9", "s10"]);
  });
});

describe("matchScore", () => {
  it("is 3 at the start, 2 at a word's start, 1 inside a word, 0 not at all", () => {
    expect(matchScore("invoices", "inv")).toBe(3);
    expect(matchScore("web-portal", "portal")).toBe(2);
    expect(matchScore("login bug", "bug")).toBe(2);
    expect(matchScore("invoices", "voice")).toBe(1);
    expect(matchScore("invoices", "x")).toBe(0);
  });

  it("finds a later word start after an inside match", () => {
    expect(matchScore("reportal portal", "portal")).toBe(2);
  });
});

describe("matchSessions", () => {
  it("finds by name, project, worktree, note and first message", () => {
    expect(found("inv")).toEqual(["s8"]);
    expect(found("web")).toEqual(["s2", "s1"]);
    expect(found("ocr")).toEqual(["s8"]);
    expect(found("税")).toEqual(["s6"]);
    expect(found("dark")).toEqual(["s7"]);
  });

  it("ignores case", () => {
    expect(found("CSV")).toEqual(["s2"]);
    expect(found("csv")).toEqual(["s2"]);
  });

  it("needs every word, each in any field", () => {
    expect(found("web login")).toEqual(["s1"]);
    expect(found("web dark")).toEqual([]);
  });

  it("says which field to show when it isn't the name or the project", () => {
    const at = (q: string) => matchSessions(searchWords(q), items())[0];
    expect(at("税").shown).toBe("note");
    expect(shownText(at("税"))).toBe("等财务确认税率再继续");
    expect(at("dark").shown).toBe("first message");
    expect(at("ocr").shown).toBe("worktree");
    expect(shownText(at("ocr"))).toBe("⑂ ocr-spike");
    expect(at("inv").shown).toBeNull();
    expect(at("billing").shown).toBeNull();
  });

  it("puts a match at the start before one inside, then the most recently selected", () => {
    // "the" starts s7's name; inside s9's first message; s7 first.
    expect(found("the")).toEqual(["s7", "s9"]);
    // Equal scores: s2 was selected after s1.
    expect(found("portal")).toEqual(["s2", "s1"]);
  });

  it("doesn't match the New session stand-in", () => {
    expect(found("new")).toEqual([]);
  });

  it("matches nothing for a blank box", () => {
    expect(matchSessions([], items())).toEqual([]);
  });
});

describe("highlightRanges", () => {
  it("covers each word, case ignored, overlaps merged", () => {
    expect(highlightRanges("Web portal", ["web"])).toEqual([[0, 3]]);
    expect(highlightRanges("login bug", ["log", "gin"])).toEqual([[0, 5]]);
    expect(highlightRanges("a-a-a", ["a"])).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(highlightRanges("等财务确认税率", ["税率"])).toEqual([[5, 7]]);
  });

  it("marks nothing when lower case changes the length", () => {
    expect(highlightRanges("İstanbul", ["stan"])).toEqual([]);
  });
});

describe("snippet", () => {
  it("keeps the start when the match is near it", () => {
    expect(snippet("The RLS policy on profiles", ["rls"])).toBe("The RLS policy on profiles");
  });

  it("starts at a word a little before a far match", () => {
    const text =
      "The refresh token is never sent because the cookie is SameSite Strict and redis drops it";
    const cut = snippet(text, ["redis"]);
    expect(cut.startsWith("…")).toBe(true);
    expect(cut).toContain("redis drops it");
    expect(cut.slice(1, 2)).not.toBe(" ");
    // Starts on a word, not inside one.
    expect(text).toContain(` ${cut.slice(1).split(" ")[0]} `);
  });

  it("cuts Chinese with no spaces a little before the match", () => {
    const text = "这是一段很长的中文说明没有任何空格一直写下去写了很多很多字然后又写了一些才提到侧边栏的问题";
    const cut = snippet(text, ["侧边栏"]);
    expect(cut.startsWith("…")).toBe(true);
    expect(cut).toContain("侧边栏的问题");
  });

  it("puts the text on one line", () => {
    expect(snippet("first line\n\n  second", ["second"])).toBe("first line second");
  });
});

describe("searchChord", () => {
  const key = (over: Partial<KeyboardEvent> = {}) => ({
    code: "KeyF",
    metaKey: true,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...over,
  });

  it("opens with ⌘F, and closes with it while open", () => {
    expect(searchChord(key(), false, false)).toBe("open");
    expect(searchChord(key(), true, false)).toBe("close");
  });

  it("does nothing over another dialog", () => {
    expect(searchChord(key(), false, true)).toBe("none");
  });

  it("takes ⌘F alone, by the physical key, once per press", () => {
    expect(searchChord(key({ shiftKey: true }), false, false)).toBe("none");
    expect(searchChord(key({ ctrlKey: true }), false, false)).toBe("none");
    expect(searchChord(key({ altKey: true }), false, false)).toBe("none");
    expect(searchChord(key({ metaKey: false }), false, false)).toBe("none");
    expect(searchChord(key({ code: "KeyG" }), false, false)).toBe("none");
    expect(searchChord(key({ repeat: true }), true, false)).toBe("none");
  });
});

describe("saidRows", () => {
  const hit = (instanceId: string) => ({ instanceId, who: "agent" as const, text: "redis", more: 0 });

  it("lists main's sessions most recently selected first, not those listed above", () => {
    const rows = saidRows([hit("s1"), hit("s2"), hit("s7"), hit("gone")], items(), new Set(["s7"]));
    expect(rows.map((r) => r.item.id)).toEqual(["s2", "s1"]);
    expect(rows[0].hit.instanceId).toBe("s2");
  });
});

describe("saidBy and readingLabel", () => {
  it("names who said it", () => {
    expect(saidBy("you", "claude")).toBe("You");
    expect(saidBy("agent", "claude")).toBe("Claude");
    expect(saidBy("agent", "opencode")).toBe("OpenCode");
  });

  it("counts the sessions still being read", () => {
    expect(readingLabel(1)).toBe("Reading 1 session…");
    expect(readingLabel(12)).toBe("Reading 12 sessions…");
  });
});

describe("saidNeedle", () => {
  it("is the start of the line the match is on, as the terminal's rows read", () => {
    const text = "Summary of the change.\n\n- The **refresh token** is never sent: SameSite=Strict.\n- Fixed.";
    expect(saidNeedle(text, ["samesite"])).toBe("therefreshtokeni");
    expect(saidNeedle(text, ["summary"])).toBe("summaryofthechan");
  });

  it("reads on to the next line when the match's line is too short", () => {
    expect(saidNeedle("ok\nyes\nThe redis cache is fine", ["yes"])).toBe("therediscacheisf");
  });

  it("is null when no line is long enough", () => {
    expect(saidNeedle("ok", ["ok"])).toBeNull();
  });
});
