import { describe, expect, it, vi } from "vitest";
import { EMPTY_FOLD, type FoldState, type GroupInput } from "../../shared/projectGroups";
import { createFoldKeeper } from "../hooks/useSidebarFold";
import { nextUnread } from "./contactHotkeys";
import {
  foldForSelect,
  jumpFrom,
  jumpUnlessOvertaken,
  leavesAtJumpStart,
  revealAgain,
  revealsOn,
  type JumpSteps,
  type PendingJump,
  type SelectionSeq,
  type SelectSource,
  focusStillWanted,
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

describe("leavesAtJumpStart", () => {
  const element = (...classes: string[]) =>
    ({ classList: { contains: (c: string) => classes.includes(c) } }) as unknown as Element;

  it("takes the focus from a terminal's input", () => {
    expect(leavesAtJumpStart(element("xterm-helper-textarea"))).toBe(true);
  });

  it("leaves a dialog's field, a button, or nothing focused alone", () => {
    expect(leavesAtJumpStart(element("note-dialog-text"))).toBe(false);
    expect(leavesAtJumpStart(element("notes-jump"))).toBe(false);
    expect(leavesAtJumpStart(null)).toBe(false);
  });
});

// a1 was shop's one running session; it exited, so shop is in Stopped projects now.
const exited = rows.map((r) => (r.id === "a1" ? { ...r, status: "stopped" as const } : r));
// docs: another project with a header, running.
const docs: GroupInput[] = [
  { id: "d1", cwd: "/w/docs", status: "running" },
  { id: "d2", cwd: "/w/docs", status: "running" },
];

describe("revealAgain", () => {
  // What the jump's first change saved: shop opened.
  const opened: FoldState = { ...shut, folded: [] };

  it("opens Stopped projects for a session whose project went there during the save", () => {
    expect(revealAgain(opened, opened, exited, "a1", "unread")).toEqual({
      ...opened,
      stoppedProjectsOpen: true,
    });
  });

  it("keeps a fold of another project made meanwhile, and still opens what hides it", () => {
    const now: FoldState = { ...opened, folded: ["/w/docs"] };
    expect(revealAgain(opened, now, [...exited, ...docs], "a1", "unread")).toEqual({
      ...now,
      stoppedProjectsOpen: true,
    });
  });

  it("leaves the session's project folded once the builder folded it since", () => {
    const now: FoldState = { ...opened, folded: ["/w/shop", "/w/docs"] };
    expect(revealAgain(opened, now, [...rows, ...docs], "a1", "unread")).toBe(now);
  });

  it("leaves Stopped projects closed once the builder closed it with the session inside", () => {
    const since: FoldState = { ...EMPTY_FOLD, stoppedProjectsOpen: true };
    const now: FoldState = { ...EMPTY_FOLD, stoppedProjectsOpen: false };
    expect(revealAgain(since, now, rows, "b1", "unread")).toBe(now);
  });

  it("gives the folds back as they are for a session that is gone", () => {
    expect(revealAgain(opened, shut, rows, "zz", "unread")).toBe(shut);
  });
});

describe("jumpFrom", () => {
  const pending: PendingJump = { id: "b", seq: 4 };
  const all = () => true;

  it("counts from a jump still saving its folds, while it is the latest selection", () => {
    expect(jumpFrom(pending, 4, "a", all)).toBe("b");
  });

  it("counts from the session shown once something newer was selected, or with no jump", () => {
    expect(jumpFrom(pending, 5, "x", all)).toBe("x");
    expect(jumpFrom(null, 4, "a", all)).toBe("a");
  });

  it("counts from the session shown when the pending jump's target was removed", () => {
    // D, A, B, C with A shown; a jump to B saves its folds, and B is removed.
    const order = ["D", "A", "C"];
    const unread = new Map([
      ["D", 1],
      ["B", 1],
      ["C", 1],
    ]);
    const from = jumpFrom({ id: "B", seq: 4 }, 4, "A", (id) => order.includes(id));
    expect(from).toBe("A");
    // So the next press goes on to C, not back to D at the top.
    expect(nextUnread(order, unread, from, 1)).toBe("C");
  });
});

describe("jumpUnlessOvertaken", () => {
  // The app's counter: bumped by every selection, plain clicks included.
  function counter() {
    let n = 0;
    const seq: SelectionSeq = { current: () => n, next: () => ++n };
    return { seq, click: () => seq.next() };
  }
  // A jump's steps, recording what it did. `changeFold` and the list are the test's.
  function steps(
    name: string,
    changeFold: JumpSteps["changeFold"],
    {
      items = () => rows,
      dialogOpen = () => false,
      pending = { current: null },
    }: {
      items?: () => readonly GroupInput[];
      dialogOpen?: () => boolean;
      pending?: { current: PendingJump | null };
    } = {}
  ) {
    const done: string[] = [];
    const jump: JumpSteps = {
      pending,
      leave: () => done.push("leave"),
      changeFold,
      items,
      select: () => done.push(`select ${name}`),
      dialogOpen,
      focus: () => done.push(`focus ${name}`),
    };
    return { jump, done };
  }
  // Folds with no queue: each change runs at once, and its save comes back when the
  // test answers it.
  function fakeFolds(start: FoldState = shut) {
    const state = { fold: start, asked: 0 };
    const saves: Array<(saved: boolean) => void> = [];
    const changeFold: JumpSteps["changeFold"] = (change) => {
      state.asked++;
      state.fold = change(state.fold);
      return new Promise<boolean>((resolve) => saves.push(resolve));
    };
    // Answers the n-th save (from 1) once it has been asked for.
    const answer = async (n: number, saved = true) => {
      await vi.waitFor(() => expect(saves.length).toBeGreaterThanOrEqual(n));
      saves[n - 1](saved);
    };
    return { state, changeFold, answer };
  }

  it("leaves the old terminal at once, then selects and focuses once saved", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    const { jump, done } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    // Keys typed while the folds save reach no terminal.
    expect(done).toEqual(["leave"]);
    await folds.answer(1);
    await folds.answer(2);
    expect(await jumping).toBe(true);
    expect(done).toEqual(["leave", "select a1", "focus a1"]);
  });

  it("drops a late jump when a row was clicked while its folds were saving", async () => {
    const { seq, click } = counter();
    const folds = fakeFolds();
    const { jump, done } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    click();
    await folds.answer(1);
    expect(await jumping).toBe(false);
    expect(folds.state.asked).toBe(1);
    expect(done).toEqual(["leave"]);
  });

  it("drops a jump overtaken during its second reveal too", async () => {
    const { seq, click } = counter();
    const folds = fakeFolds();
    const { jump, done } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    await folds.answer(1);
    await vi.waitFor(() => expect(folds.state.asked).toBe(2));
    click();
    await folds.answer(2);
    expect(await jumping).toBe(false);
    expect(done).toEqual(["leave"]);
  });

  it("lets the newer of two jumps win, whichever save comes back first", async () => {
    const { seq } = counter();
    const first = fakeFolds();
    const second = fakeFolds();
    const a = steps("a1", first.changeFold);
    const b = steps("b1", second.changeFold);
    const jumpA = jumpUnlessOvertaken(seq, "a1", "unread", a.jump);
    const jumpB = jumpUnlessOvertaken(seq, "b1", "unread", b.jump);
    await second.answer(1);
    await second.answer(2);
    expect(await jumpB).toBe(true);
    await first.answer(1);
    expect(await jumpA).toBe(false);
    expect(a.done).toEqual(["leave"]);
    expect(b.done).toEqual(["leave", "select b1", "focus b1"]);
  });

  it("selects but leaves the focus in a dialog open when the save comes back", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    let dialog = false;
    const { jump, done } = steps("a1", folds.changeFold, { dialogOpen: () => dialog });
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    // The builder opens the note editor while the folds are saving.
    dialog = true;
    await folds.answer(1);
    await folds.answer(2);
    expect(await jumping).toBe(true);
    expect(done).toEqual(["leave", "select a1"]);
  });

  it("focuses when the dialog it came from has closed by then (New's Go to it)", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    let dialog = true;
    const { jump, done } = steps("a1", folds.changeFold, { dialogOpen: () => dialog });
    const jumping = jumpUnlessOvertaken(seq, "a1", "go-to", jump);
    dialog = false;
    await folds.answer(1);
    await folds.answer(2);
    expect(await jumping).toBe(true);
    expect(done).toEqual(["leave", "select a1", "focus a1"]);
  });

  it("still selects when the save is refused, and tries no second save", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    const { jump, done } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    await folds.answer(1, false);
    expect(await jumping).toBe(true);
    expect(folds.state.asked).toBe(1);
    expect(done).toEqual(["leave", "select a1", "focus a1"]);
  });

  it("still selects when the second save is refused", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    const { jump, done } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    await folds.answer(1);
    await folds.answer(2, false);
    expect(await jumping).toBe(true);
    expect(done).toEqual(["leave", "select a1", "focus a1"]);
  });

  it("reveals no more than twice: a jump never loops", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    const { jump } = steps("a1", folds.changeFold);
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    await folds.answer(1);
    await folds.answer(2);
    expect(await jumping).toBe(true);
    expect(folds.state.asked).toBe(2);
  });

  it("marks itself pending while it saves, and clears the mark when done", async () => {
    const { seq } = counter();
    const folds = fakeFolds();
    const pending = { current: null as PendingJump | null };
    const { jump } = steps("a1", folds.changeFold, { pending });
    const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
    expect(pending.current).toEqual({ id: "a1", seq: 1 });
    await folds.answer(1);
    await folds.answer(2);
    await jumping;
    expect(pending.current).toBeNull();
  });

  it("leaves a newer jump's mark when an older one finishes", async () => {
    const { seq } = counter();
    const first = fakeFolds();
    const second = fakeFolds();
    const pending = { current: null as PendingJump | null };
    const a = steps("a1", first.changeFold, { pending });
    const b = steps("b1", second.changeFold, { pending });
    const jumpA = jumpUnlessOvertaken(seq, "a1", "unread", a.jump);
    void jumpUnlessOvertaken(seq, "b1", "unread", b.jump);
    await first.answer(1);
    expect(await jumpA).toBe(false);
    expect(pending.current).toEqual({ id: "b1", seq: 2 });
  });

  it("sends a second Option+Shift+Down during the first jump's save on to the next", () => {
    const { seq } = counter();
    const order = ["x", "b", "c"];
    const unread = new Map([
      ["b", 1],
      ["c", 1],
    ]);
    const pending = { current: null as PendingJump | null };
    // The first press, from x: to b, still saving.
    const listed = (id: string) => order.includes(id);
    const first = jumpFrom(pending.current, seq.current(), "x", listed);
    expect(nextUnread(order, unread, first, 1)).toBe("b");
    const toB = steps("b", fakeFolds().changeFold, { pending });
    void jumpUnlessOvertaken(seq, "b", "unread", toB.jump);
    // The second press, x still shown: from b, so to c.
    const from = jumpFrom(pending.current, seq.current(), "x", listed);
    expect(nextUnread(order, unread, from, 1)).toBe("c");
  });

  describe("with the folds and the list changing during the save", () => {
    // The folds as App keeps them (createFoldKeeper), each save held until the test
    // lets it through (or refuses it), and the session list as App's ref has it at
    // each moment.
    function app(start: FoldState, list: GroupInput[]) {
      const held: Array<{ resolve: (f: FoldState) => void; reject: (e: unknown) => void }> =
        [];
      const saved: FoldState[] = [];
      let drawn = start;
      const keeper = createFoldKeeper({
        load: () => Promise.resolve(start),
        save: (fold) => {
          saved.push(fold);
          return new Promise<FoldState>((resolve, reject) => held.push({ resolve, reject }));
        },
        onChange: (fold) => (drawn = fold),
        onError: () => {},
      });
      const state = { list };
      // Lets the n-th save (from 1) through once it has been asked for.
      const pass = async (n: number) => {
        await vi.waitFor(() => expect(held.length).toBeGreaterThanOrEqual(n));
        held[n - 1].resolve(saved[n - 1]);
      };
      const jump = (id: string) =>
        steps(id, (change) => keeper.update(change), { items: () => state.list });
      return { keeper, held, saved, state, pass, jump, drawn: () => drawn };
    }

    it("opens Stopped projects too when the project went there during the save", async () => {
      const { seq } = counter();
      const shop = app(shut, rows);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await vi.waitFor(() => expect(shop.held).toHaveLength(1));
      // Unfolding shop; meanwhile a1 exits, so shop goes to the closed section.
      shop.state.list = exited;
      await shop.pass(1);
      await vi.waitFor(() => expect(shop.held).toHaveLength(2));
      expect(done).toEqual(["leave"]);
      await shop.pass(2);
      expect(await jumping).toBe(true);
      expect(shop.saved).toEqual([
        { ...shut, folded: [] },
        { ...shut, folded: [], stoppedProjectsOpen: true },
      ]);
      expect(shop.drawn()).toEqual({ ...shut, folded: [], stoppedProjectsOpen: true });
      expect(done).toEqual(["leave", "select a1", "focus a1"]);
    });

    it("saves once when the session is still in sight after the save", async () => {
      const { seq } = counter();
      const shop = app(shut, rows);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await shop.pass(1);
      expect(await jumping).toBe(true);
      expect(shop.saved).toEqual([{ ...shut, folded: [] }]);
      expect(done).toEqual(["leave", "select a1", "focus a1"]);
    });

    it("reveals again on the current folds when another project folded meanwhile", async () => {
      const { seq } = counter();
      const shop = app(shut, [...rows, ...docs]);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await vi.waitFor(() => expect(shop.held).toHaveLength(1));
      // The builder folds docs; a1 exits.
      const foldDocs = shop.keeper.update((f) => ({
        ...f,
        folded: [...f.folded, "/w/docs"],
      }));
      shop.state.list = [...exited, ...docs];
      await shop.pass(1);
      await shop.pass(2);
      await foldDocs;
      await shop.pass(3);
      expect(await jumping).toBe(true);
      expect(shop.drawn()).toEqual({ ...shut, folded: ["/w/docs"], stoppedProjectsOpen: true });
      expect(done).toEqual(["leave", "select a1", "focus a1"]);
    });

    it("leaves the session's project folded when the builder folded it meanwhile", async () => {
      const { seq } = counter();
      const shop = app(shut, rows);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await vi.waitFor(() => expect(shop.held).toHaveLength(1));
      // "Fold all other projects" from another project's menu: shop folds again,
      // after the jump opened it.
      const foldOthers = shop.keeper.update((f) => ({ ...f, folded: ["/w/shop"] }));
      await shop.pass(1);
      await shop.pass(2);
      await foldOthers;
      expect(await jumping).toBe(true);
      expect(shop.saved).toEqual([{ ...shut, folded: [] }, shut]);
      expect(shop.drawn()).toEqual(shut);
      expect(done).toEqual(["leave", "select a1", "focus a1"]);
    });

    it("leaves Stopped projects closed when the builder closed it over the session", async () => {
      const { seq } = counter();
      const blog = app(shut, rows);
      const { jump, done } = blog.jump("b1");
      const jumping = jumpUnlessOvertaken(seq, "b1", "unread", jump);
      await vi.waitFor(() => expect(blog.held).toHaveLength(1));
      const close = blog.keeper.update((f) => ({ ...f, stoppedProjectsOpen: false }));
      await blog.pass(1);
      await blog.pass(2);
      await close;
      expect(await jumping).toBe(true);
      expect(blog.saved).toEqual([{ ...shut, stoppedProjectsOpen: true }, shut]);
      expect(done).toEqual(["leave", "select b1", "focus b1"]);
    });

    it("doesn't select a session removed while its folds were saving", async () => {
      const { seq } = counter();
      const shop = app(shut, rows);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await vi.waitFor(() => expect(shop.held).toHaveLength(1));
      // Removed from its menu while shop was being opened.
      shop.state.list = rows.filter((r) => r.id !== "a1");
      await shop.pass(1);
      expect(await jumping).toBe(false);
      expect(shop.saved).toEqual([{ ...shut, folded: [] }]);
      expect(done).toEqual(["leave"]);
    });

    it("still selects when main refuses the save", async () => {
      const { seq } = counter();
      const shop = app(shut, rows);
      const { jump, done } = shop.jump("a1");
      const jumping = jumpUnlessOvertaken(seq, "a1", "unread", jump);
      await vi.waitFor(() => expect(shop.held).toHaveLength(1));
      shop.held[0].reject(new Error("settings.json refused the write"));
      expect(await jumping).toBe(true);
      expect(shop.saved).toHaveLength(1);
      expect(shop.drawn()).toBe(shut);
      expect(done).toEqual(["leave", "select a1", "focus a1"]);
    });
  });
});

describe("focusStillWanted", () => {
  const body = { id: "body" } as unknown as Element;
  const asked = { id: "button" } as unknown as Element;
  const other = { id: "alias box" } as unknown as Element;

  it("goes ahead when the focus is where it was asked for, or nowhere", () => {
    expect(focusStillWanted(body, body, body, false)).toBe(true);
    expect(focusStillWanted(asked, asked, body, false)).toBe(true);
    expect(focusStillWanted(asked, body, body, false)).toBe(true);
    expect(focusStillWanted(asked, null, body, false)).toBe(true);
  });

  it("gives way to whatever took the focus meanwhile, as a reopened New's box", () => {
    expect(focusStillWanted(body, other, body, false)).toBe(false);
    expect(focusStillWanted(asked, other, body, false)).toBe(false);
  });

  it("gives way to an open dialog", () => {
    expect(focusStillWanted(body, body, body, true)).toBe(false);
  });
});
