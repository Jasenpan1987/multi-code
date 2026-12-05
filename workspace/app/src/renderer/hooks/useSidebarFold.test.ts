import { describe, expect, it, vi } from "vitest";
import { EMPTY_FOLD, type FoldState } from "../../shared/projectGroups";
import { createFoldKeeper, foldAtStart, loadStartFold, type FoldStore } from "./useSidebarFold";

const SAVED: FoldState = { folded: ["/w/a"], stoppedShown: [], stoppedProjectsOpen: true };

// A promise with its resolve and reject in hand, to decide when main answers.
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// A store whose save answers with what it was given, as main does for a clean state.
function store(overrides: Partial<FoldStore> = {}) {
  const drawn: FoldState[] = [];
  const errors: string[] = [];
  const s: FoldStore = {
    load: () => Promise.resolve(SAVED),
    save: vi.fn((fold: FoldState) => Promise.resolve(fold)),
    onChange: (fold) => drawn.push(fold),
    onError: (action) => errors.push(action),
    ...overrides,
  };
  return { s, drawn, errors };
}

const fold = (cwd: string) => (f: FoldState): FoldState => ({
  ...f,
  folded: [...f.folded, cwd],
});

describe("createFoldKeeper", () => {
  it("draws the saved state once it loads", async () => {
    const { s, drawn } = store();
    await createFoldKeeper(s).update((f) => f);
    expect(drawn).toEqual([SAVED]);
  });

  it("saves a change made on the saved state and draws main's answer", async () => {
    // Main drops what isn't a folder string; the sidebar draws what it kept.
    const answer: FoldState = { ...SAVED, folded: ["/w/a"] };
    const { s, drawn } = store({ save: vi.fn(() => Promise.resolve(answer)) });
    await createFoldKeeper(s).update(fold(""));
    expect(s.save).toHaveBeenCalledWith({ ...SAVED, folded: ["/w/a", ""] });
    expect(drawn.at(-1)).toBe(answer);
  });

  it("runs a change made before the load on the loaded state, not over it", async () => {
    const load = deferred<FoldState>();
    const { s, drawn } = store({ load: () => load.promise });
    const keeper = createFoldKeeper(s);
    const done = keeper.update(fold("/w/b"));
    expect(s.save).not.toHaveBeenCalled();
    load.resolve(SAVED);
    await done;
    expect(s.save).toHaveBeenCalledWith({ ...SAVED, folded: ["/w/a", "/w/b"] });
    expect(drawn.at(-1)?.folded).toEqual(["/w/a", "/w/b"]);
  });

  it("keeps both of two quick changes", async () => {
    const first = deferred<FoldState>();
    const save = vi
      .fn<(f: FoldState) => Promise<FoldState>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementation((f) => Promise.resolve(f));
    const { s, drawn } = store({ save });
    const keeper = createFoldKeeper(s);
    const one = keeper.update(fold("/w/b"));
    const two = keeper.update(fold("/w/c"));
    // The second waits for the first to come back.
    await Promise.resolve();
    first.resolve({ ...SAVED, folded: ["/w/a", "/w/b"] });
    await Promise.all([one, two]);
    expect(save).toHaveBeenLastCalledWith({ ...SAVED, folded: ["/w/a", "/w/b", "/w/c"] });
    expect(drawn.at(-1)?.folded).toEqual(["/w/a", "/w/b", "/w/c"]);
  });

  it("keeps the drawn state when main refuses a save, and goes on", async () => {
    const save = vi
      .fn<(f: FoldState) => Promise<FoldState>>()
      .mockImplementationOnce(() => Promise.reject(new TypeError("refused")))
      .mockImplementation((f) => Promise.resolve(f));
    const { s, drawn, errors } = store({ save });
    const keeper = createFoldKeeper(s);
    expect(await keeper.update(fold("/w/b"))).toBe(false);
    expect(drawn).toEqual([SAVED]);
    expect(errors).toEqual(["save"]);
    // The next change starts from what was saved, not from the refused one.
    expect(await keeper.update(fold("/w/c"))).toBe(true);
    expect(drawn.at(-1)?.folded).toEqual(["/w/a", "/w/c"]);
  });

  it("resolves to true for a change saved or with nothing to save", async () => {
    const { s } = store();
    const keeper = createFoldKeeper(s);
    expect(await keeper.update(fold("/w/b"))).toBe(true);
    expect(await keeper.update((f) => f)).toBe(true);
  });

  it("starts from no folds when the load fails", async () => {
    const { s, drawn, errors } = store({ load: () => Promise.reject(new Error("gone")) });
    await createFoldKeeper(s).update(fold("/w/b"));
    expect(errors).toEqual(["load"]);
    expect(s.save).toHaveBeenCalledWith({ ...EMPTY_FOLD, folded: ["/w/b"] });
    expect(drawn).toEqual([{ ...EMPTY_FOLD, folded: ["/w/b"] }]);
  });

  it("saves nothing for a change that changes nothing", async () => {
    const { s } = store();
    await createFoldKeeper(s).update((f) => f);
    expect(s.save).not.toHaveBeenCalled();
  });

  it("draws nothing more once stopped", async () => {
    const load = deferred<FoldState>();
    const { s, drawn } = store({ load: () => load.promise });
    const keeper = createFoldKeeper(s);
    keeper.stop();
    load.resolve(SAVED);
    await keeper.update(fold("/w/b"));
    expect(drawn).toEqual([]);
    expect(s.save).not.toHaveBeenCalled();
  });
});

describe("foldAtStart", () => {
  const shut: FoldState = { folded: ["/w/a"], stoppedShown: [], stoppedProjectsOpen: false };

  it("opens Stopped projects when the sidebar starts with no session running", () => {
    const stopped = [{ status: "stopped" as const }, { status: "stopped" as const }];
    expect(foldAtStart(shut, stopped)).toEqual({ ...shut, stoppedProjectsOpen: true });
    expect(foldAtStart(shut, [])).toEqual({ ...shut, stoppedProjectsOpen: true });
  });

  it("keeps the folds as saved while a session runs, as after reloading the window", () => {
    const some = [{ status: "stopped" as const }, { status: "running" as const }];
    expect(foldAtStart(shut, some)).toBe(shut);
  });

  it("keeps an open section as it is", () => {
    const open = { ...shut, stoppedProjectsOpen: true };
    expect(foldAtStart(open, [{ status: "stopped" as const }])).toBe(open);
  });
});

describe("loadStartFold", () => {
  const shut: FoldState = { folded: [], stoppedShown: [], stoppedProjectsOpen: false };

  it("reads the list after the restore at launch, so restored sessions keep the section shut", async () => {
    // Main answers loadContacts once its restore is done, whoever asks first; the
    // list before it has every session stopped.
    const restore = deferred<{ status: "running" | "stopped" }[]>();
    const api = {
      getSidebarFold: () => Promise.resolve(shut),
      loadContacts: vi.fn(() => restore.promise),
    };
    const loading = loadStartFold(api);
    restore.resolve([{ status: "running" }, { status: "stopped" }]);

    expect(await loading).toBe(shut);
    expect(api.loadContacts).toHaveBeenCalledOnce();
  });

  it("opens it when nothing runs after the restore", async () => {
    const api = {
      getSidebarFold: () => Promise.resolve(shut),
      loadContacts: () => Promise.resolve([{ status: "stopped" as const }]),
    };
    expect(await loadStartFold(api)).toEqual({ ...shut, stoppedProjectsOpen: true });
  });

  it("leaves the saved folds as they are when the list can't be read", async () => {
    const api = {
      getSidebarFold: () => Promise.resolve(shut),
      loadContacts: () => Promise.reject(new Error("no")),
    };
    expect(await loadStartFold(api)).toBe(shut);
  });
});
