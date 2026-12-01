import { describe, expect, it } from "vitest";
import { EMPTY_FOLD, type FoldState, type GroupInput } from "../../shared/projectGroups";
import {
  foldForSelect,
  jumpUnlessOvertaken,
  revealsOn,
  type SelectionSeq,
  type SelectSource,
} from "./sessionJump";

// shop has two sessions, one running; blog has one, stopped (in Stopped projects).
const rows: GroupInput[] = [
  { id: "a1", cwd: "/w/shop", status: "running" },
  { id: "a2", cwd: "/w/shop", status: "stopped" },
  { id: "b1", cwd: "/w/blog", status: "stopped" },
];
const shut: FoldState = { ...EMPTY_FOLD, folded: ["/w/shop"], stoppedProjectsOpen: false };

const REVEALING: SelectSource[] = [
  "unread",
  "notes",
  "startup-notes",
  "secretary",
  "go-to",
  "new",
];

describe("revealsOn", () => {
  it("leaves a row click and a digit alone: both pick a row in sight", () => {
    expect(revealsOn("row")).toBe(false);
    expect(revealsOn("digit")).toBe(false);
  });

  it("opens folds for every jump and for a new session", () => {
    for (const source of REVEALING) expect(revealsOn(source)).toBe(true);
  });
});

describe("foldForSelect", () => {
  it("opens a folded project for a jump to one of its sessions", () => {
    for (const source of REVEALING) {
      expect(foldForSelect(shut, rows, "a1", source)).toEqual({ ...shut, folded: [] });
    }
  });

  it("opens Stopped projects for a jump into it", () => {
    for (const source of REVEALING) {
      expect(foldForSelect(shut, rows, "b1", source)).toEqual({
        ...shut,
        stoppedProjectsOpen: true,
      });
    }
  });

  it("returns the same state for a row click or a digit, so nothing is saved", () => {
    expect(foldForSelect(shut, rows, "a1", "row")).toBe(shut);
    expect(foldForSelect(shut, rows, "b1", "digit")).toBe(shut);
  });

  it("returns the same state when nothing hides the session", () => {
    const open: FoldState = { ...EMPTY_FOLD, stoppedProjectsOpen: true };
    for (const source of REVEALING) {
      expect(foldForSelect(open, rows, "a1", source)).toBe(open);
      expect(foldForSelect(open, rows, "b1", source)).toBe(open);
    }
    // A stopped session behind "N stopped" is drawn once selected: nothing to open.
    expect(foldForSelect(EMPTY_FOLD, rows, "a2", "unread")).toBe(EMPTY_FOLD);
  });

  it("opens the project of a new session that isn't in the list yet", () => {
    const added: GroupInput = { id: "a3", cwd: "/w/shop", status: "running" };
    expect(foldForSelect(shut, [...rows, added], "a3", "new")).toEqual({ ...shut, folded: [] });
  });
});

describe("jumpUnlessOvertaken", () => {
  // The app's counter: bumped by every selection, plain clicks included.
  function counter() {
    let n = 0;
    const seq: SelectionSeq = { current: () => n, next: () => ++n };
    return { seq, click: () => seq.next() };
  }
  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  }

  it("selects once the folds are saved", async () => {
    const { seq } = counter();
    const selected: string[] = [];
    expect(await jumpUnlessOvertaken(seq, async () => {}, () => selected.push("a"))).toBe(true);
    expect(selected).toEqual(["a"]);
  });

  it("drops a late jump when a row was clicked while its folds were saving", async () => {
    const { seq, click } = counter();
    const save = deferred();
    const selected: string[] = [];
    const jump = jumpUnlessOvertaken(seq, () => save.promise, () => selected.push("a"));
    click();
    save.resolve();
    expect(await jump).toBe(false);
    expect(selected).toEqual([]);
  });

  it("lets the newer of two jumps win, whichever save comes back first", async () => {
    const { seq } = counter();
    const first = deferred();
    const second = deferred();
    const selected: string[] = [];
    const a = jumpUnlessOvertaken(seq, () => first.promise, () => selected.push("a"));
    const b = jumpUnlessOvertaken(seq, () => second.promise, () => selected.push("b"));
    second.resolve();
    expect(await b).toBe(true);
    first.resolve();
    expect(await a).toBe(false);
    expect(selected).toEqual(["b"]);
  });

  it("still selects when nothing else happened, however long the save took", async () => {
    const { seq } = counter();
    const save = deferred();
    const selected: string[] = [];
    const jump = jumpUnlessOvertaken(seq, () => save.promise, () => selected.push("a"));
    await Promise.resolve();
    save.resolve();
    expect(await jump).toBe(true);
    expect(selected).toEqual(["a"]);
  });
});
