import { describe, expect, it } from "vitest";
import type { FolderEntry, FolderListing, Instance } from "../../shared/types";
import {
  boxIntent,
  browserTarget,
  closesDialog,
  submitsFromAlias,
  browserView,
  canGoIn,
  completePath,
  contactTag,
  contactsByFolder,
  crumbsOf,
  highlightIndex,
  isProject,
  joinPath,
  moveHighlight,
  nameSegments,
  parentFolder,
  pickAction,
  pinHighlight,
  pointerActs,
  questionKeyOf,
  questionMountFocus,
  questionTab,
  rowAction,
  runningAt,
  startThenRemember,
  typedFolder,
  type BoxKey,
} from "./folderBrowsing";
import { readQuery } from "./folderFilter";

const HOME = "/Users/someone";
const WORK = `${HOME}/code/work`;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 2, 9, 0);

const entry = (name: string, daysAgo: number, more: Partial<FolderEntry> = {}): FolderEntry => ({
  name,
  changedAt: NOW - daysAgo * DAY,
  isRepo: true,
  hasFolders: true,
  ...more,
});

const ADMIN = ["portal", "users", "roles", "reports", "audit"].map((n, i) =>
  entry(`acme-corp-admin-${n}`, i + 1)
);
const ENTRIES: FolderEntry[] = [
  ...ADMIN,
  entry("cost-reports", 0.5),
  entry("archive", 3, { isRepo: false }),
  entry("notes", 9, { isRepo: false, hasFolders: false }),
];
const listing = (entries = ENTRIES, path = WORK, display = "~/code/work"): FolderListing => ({
  kind: "ok",
  path,
  display,
  parent: parentFolder(path),
  entries,
});
const viewOf = (query: string, folder = WORK, entries = ENTRIES) => {
  const read = readQuery(query, folder, HOME);
  const display = read.folder === HOME ? "~" : read.folder.replace(HOME, "~");
  return browserView(listing(entries, read.folder, display), read);
};
const names = (v: ReturnType<typeof viewOf>) => v.rows.map((r) => r.name);

describe("paths", () => {
  it("joins and goes up, stopping at the root", () => {
    expect(joinPath("/", "Users")).toBe("/Users");
    expect(joinPath(WORK, "x")).toBe(`${WORK}/x`);
    expect(parentFolder(WORK)).toBe(`${HOME}/code`);
    expect(parentFolder("/Users")).toBe("/");
    expect(parentFolder("/")).toBeNull();
  });

  it("writes the path line from ~ inside the home folder", () => {
    expect(crumbsOf(WORK, HOME)).toEqual([
      { label: "~", path: HOME },
      { label: "code", path: `${HOME}/code` },
      { label: "work", path: WORK },
    ]);
    expect(crumbsOf(HOME, HOME)).toEqual([{ label: "~", path: HOME }]);
  });

  it("writes it from / outside the home folder, and for a home of /", () => {
    expect(crumbsOf("/Volumes/disk", HOME)).toEqual([
      { label: "/", path: "/" },
      { label: "Volumes", path: "/Volumes" },
      { label: "disk", path: "/Volumes/disk" },
    ]);
    expect(crumbsOf("/Users", HOME).map((c) => c.label)).toEqual(["/", "Users"]);
    // A sibling whose name starts like the home folder's is not in it.
    expect(crumbsOf(`${HOME}2/x`, HOME)[0].label).toBe("/");
    expect(crumbsOf("/", HOME)).toEqual([{ label: "/", path: "/" }]);
    expect(crumbsOf("/a", "/").map((c) => c.label)).toEqual(["/", "a"]);
  });
});

describe("browserView", () => {
  it("with nothing typed: Use this folder, then every folder by recent change", () => {
    const v = viewOf("");
    expect(v.rows[0]).toMatchObject({ kind: "self", name: "work", path: WORK });
    expect(names(v).slice(1)).toEqual([
      "cost-reports",
      "acme-corp-admin-portal",
      "acme-corp-admin-users",
      "acme-corp-admin-roles",
      "archive",
      "acme-corp-admin-reports",
      "acme-corp-admin-audit",
      "notes",
    ]);
    expect(v.rows[1].path).toBe(`${WORK}/cost-reports`);
    expect(v.heading).toBe("8 folders · most recently changed first");
    expect(v.note).toBeNull();
    // The first folder, not Use this folder.
    expect(v.firstHighlight).toBe(1);
  });

  it("names the home folder Home and the root /", () => {
    expect(viewOf("", HOME).rows[0].name).toBe("Home");
    const root = browserView(listing([], "/", "/"), readQuery("", "/", HOME));
    expect(root.rows[0]).toMatchObject({ kind: "self", name: "/", path: "/" });
  });

  it("counts matches, with the grey prefix and marks from the filter", () => {
    const v = viewOf("rep");
    expect(names(v)).toEqual(["acme-corp-admin-reports", "cost-reports"]);
    expect(v.heading).toBe("2 matches");
    expect(v.rows[0].prefixLength).toBe("acme-corp-admin-".length);
    expect(v.rows[0].marks).toEqual([[16, 19]]);
    expect(v.firstHighlight).toBe(0);
    expect(viewOf("archive").heading).toBe("1 match");
  });

  it("says Letters in this order when nothing matches plainly", () => {
    const v = viewOf("admrls");
    expect(names(v)).toEqual(["acme-corp-admin-roles"]);
    expect(v.heading).toBe("Letters in this order");
    expect(v.firstHighlight).toBe(0);
  });

  it("says so when nothing matches, and when a folder has no folders", () => {
    const none = viewOf("zzz");
    expect(none.rows).toEqual([]);
    expect(none.heading).toBeNull();
    expect(none.note).toEqual({ kind: "no-match", display: "~/code/work", filter: "zzz" });
    expect(none.firstHighlight).toBe(-1);

    const empty = viewOf("", WORK, []);
    expect(empty.rows.map((r) => r.kind)).toEqual(["self"]);
    expect(empty.heading).toBeNull();
    expect(empty.note).toEqual({ kind: "no-folders" });
    expect(empty.firstHighlight).toBe(0);
  });

  it("shows a missing or unreadable folder with no rows", () => {
    const read = readQuery("~/nope/x", WORK, HOME);
    const missing = browserView({ kind: "missing", path: `${HOME}/nope`, display: "~/nope" }, read);
    expect(missing).toEqual({
      rows: [],
      heading: null,
      note: { kind: "missing", display: "~/nope" },
      firstHighlight: -1,
    });
    const locked = browserView(
      { kind: "unreadable", path: WORK, display: "~/code/work", parent: `${HOME}/code` },
      readQuery("", WORK, HOME)
    );
    expect(locked.rows).toEqual([]);
    expect(locked.note).toEqual({ kind: "unreadable" });
  });

  it("lists a typed path's folder, filtered by its last part", () => {
    const v = viewOf("~/code/work/rep", HOME);
    expect(v.rows[0].path).toBe(`${WORK}/acme-corp-admin-reports`);
    expect(names(v)).toEqual(["acme-corp-admin-reports", "cost-reports"]);
  });

  it("highlights nothing for a typed path whose last part names no row, so Enter never starts a near miss", () => {
    const entries = [entry("payments-api", 1), entry("api", 2)];
    // Pasted: /work/pay is not /work/payments-api.
    const partial = viewOf(`${WORK}/pay`, WORK, entries);
    expect(names(partial)).toEqual(["payments-api"]);
    expect(partial.firstHighlight).toBe(-1);
    expect(typedFolder(readQuery(`${WORK}/pay`, WORK, HOME))).toBe(`${WORK}/pay`);
    // ↓ still picks a match.
    expect(moveHighlight(partial.firstHighlight, partial.rows.length, 1)).toBe(0);
    // A path read from the current folder too.
    expect(viewOf("work/pay", `${HOME}/code`, entries).firstHighlight).toBe(-1);
    // The folder itself when there is one, however the ranking places it.
    const exact = viewOf(`${WORK}/pay`, WORK, [...entries, entry("pay", 30)]);
    expect(names(exact)).toEqual(["payments-api", "pay"]);
    expect(exact.firstHighlight).toBe(1);
    // A filter keeps the first match.
    expect(viewOf("pay", WORK, entries).firstHighlight).toBe(0);
  });

  it("highlights the folder named exactly as typed, wherever it ranks", () => {
    // Both rank as a word start; the newer one comes first.
    const entries = [entry("api", 20), entry("api-gateway", 1)];
    const v = viewOf("api", WORK, entries);
    expect(names(v)).toEqual(["api-gateway", "api"]);
    expect(v.firstHighlight).toBe(1);
    // A path pasted or browsed to, in any case.
    expect(viewOf(`${WORK}/API`, WORK, entries).firstHighlight).toBe(1);
  });

  it("highlights Use this folder for a typed path ending in /", () => {
    const v = viewOf("~/code/work/", HOME);
    expect(v.rows[0]).toMatchObject({ kind: "self", path: WORK });
    expect(v.firstHighlight).toBe(0);
    expect(viewOf("~", WORK).rows[0]).toMatchObject({ kind: "self", path: HOME });
  });

  it("highlights nothing for a typed path that matches only by letters in order", () => {
    const v = viewOf("~/code/work/admrls", HOME);
    expect(names(v)).toEqual(["acme-corp-admin-roles"]);
    expect(v.firstHighlight).toBe(-1);
    // So Create acts on the typed path, and refuses it as missing.
    expect(typedFolder(readQuery("~/code/work/admrls", HOME, HOME))).toBe(`${WORK}/admrls`);
  });
});

describe("what Create acts on", () => {
  // node_modules is never listed; its backup is.
  const entries = [entry("node_modules-backup", 1), entry("app", 2)];
  const at = (query: string) => {
    const read = readQuery(query, WORK, HOME);
    return { read, view: browserView(listing(entries, read.folder, "~/code/work"), read) };
  };

  it("is the typed path for a folder the list leaves out, not the match beside it", () => {
    const { read, view } = at(`${WORK}/node_modules`);
    expect(view.rows.map((r) => r.name)).toEqual(["node_modules-backup"]);
    expect(view.firstHighlight).toBe(-1);
    expect(browserTarget(view.rows[view.firstHighlight], null, `${WORK}/node_modules`, read)).toBe(
      `${WORK}/node_modules`
    );
  });

  it("is the highlighted row, else nothing for a filter", () => {
    let { read, view } = at(`${WORK}/APP`);
    expect(browserTarget(view.rows[view.firstHighlight], null, `${WORK}/APP`, read)).toBe(`${WORK}/app`);
    ({ read, view } = at("zzz"));
    expect(browserTarget(view.rows[view.firstHighlight], null, "zzz", read)).toBeNull();
    expect(browserTarget(undefined, null, "", null)).toBeNull();
  });

  it("is a Browse… pick as picked, row or no row, until the box is edited", () => {
    // Hidden, so no row, and ending in a space, which reading the box trims.
    const pick = `${WORK}/.drafts `;
    const { read, view } = at(pick);
    expect(read.filter).toBe(".drafts");
    expect(view.firstHighlight).toBe(-1);
    expect(browserTarget(undefined, pick, pick, read)).toBe(pick);
    // Edited: the box's text again.
    const edited = `${WORK}/.drafts`;
    expect(browserTarget(undefined, pick, edited, readQuery(edited, WORK, HOME))).toBe(edited);
    // A row the builder moved to wins.
    const moved = browserView(listing(entries, WORK, "~/code/work"), readQuery("", WORK, HOME)).rows[1];
    expect(browserTarget(moved, pick, pick, read)).toBe(moved.path);
  });
});

describe("a start being checked", () => {
  it("keeps the folder highlighted as it was asked for when a fresh listing comes in", () => {
    const before = [entry("api", 1), entry("web", 5)];
    const asked = browserView(listing(before), readQuery("", WORK, HOME));
    // The view's first highlight: the newest folder.
    const row = asked.rows[highlightIndex(asked, null)];
    expect(row.name).toBe("api");
    const pinned = pinHighlight(null, row);
    // Read again meanwhile: a newer folder, which would be the first highlight now.
    const fresh = browserView(listing([entry("new-one", 0), ...before]), readQuery("", WORK, HOME));
    expect(fresh.rows[highlightIndex(fresh, null)].name).toBe("new-one");
    expect(fresh.rows[highlightIndex(fresh, pinned)].name).toBe("api");
    // A folder the builder moved to stays as it is.
    expect(pinHighlight(`${WORK}/web`, row)).toBe(`${WORK}/web`);
  });

  it("keeps nothing highlighted for a typed path, even when its folder appears meanwhile", () => {
    const read = readQuery(`${WORK}/pay`, WORK, HOME);
    const asked = browserView(listing([entry("payments-api", 1)]), read);
    expect(highlightIndex(asked, null)).toBe(-1);
    const pinned = pinHighlight(null, undefined);
    const fresh = browserView(listing([entry("payments-api", 1), entry("pay", 0)]), read);
    expect(fresh.rows[highlightIndex(fresh, null)].name).toBe("pay");
    expect(highlightIndex(fresh, pinned)).toBe(-1);
    expect(browserTarget(fresh.rows[highlightIndex(fresh, pinned)], null, `${WORK}/pay`, read)).toBe(`${WORK}/pay`);
    expect(highlightIndex(null, pinned)).toBe(-1);
  });

  it("saves no pick when the contact was made but its session didn't start", async () => {
    const saved: string[] = [];
    // A refused start (an old OpenCode, a missing CLI or folder) resolves with a
    // stopped contact: false here.
    await startThenRemember(
      () => Promise.resolve(false),
      () => saved.push("not this")
    );
    await startThenRemember(
      () => Promise.resolve(true),
      () => saved.push("picked")
    );
    expect(saved).toEqual(["picked"]);
  });

  it("saves the pick only once the session has started", async () => {
    const saved: string[] = [];
    await startThenRemember(
      () => Promise.resolve(),
      () => saved.push("picked")
    );
    expect(saved).toEqual(["picked"]);
    await expect(
      startThenRemember(
        () => Promise.reject(new Error("spawn failed")),
        () => saved.push("not this")
      )
    ).rejects.toThrow("spawn failed");
    await expect(
      startThenRemember(
        () => {
          throw new Error("refused");
        },
        () => saved.push("nor this")
      )
    ).rejects.toThrow("refused");
    expect(saved).toEqual(["picked"]);
  });
});

describe("moving", () => {
  it("moves the highlight within the rows", () => {
    expect(moveHighlight(1, 5, 1)).toBe(2);
    expect(moveHighlight(4, 5, 1)).toBe(4);
    expect(moveHighlight(0, 5, -1)).toBe(0);
    expect(moveHighlight(-1, 5, 1)).toBe(0);
    expect(moveHighlight(-1, 5, -1)).toBe(0);
    expect(moveHighlight(-1, 0, 1)).toBe(-1);
  });

  it("names the folder a typed path is", () => {
    expect(typedFolder(readQuery("~/code/work/", WORK, HOME))).toBe(WORK);
    expect(typedFolder(readQuery("~/code/work/my project", WORK, HOME))).toBe(`${WORK}/my project`);
    expect(typedFolder(readQuery("/", WORK, HOME))).toBe("/");
  });

  it("completes a typed path with a folder and a /", () => {
    expect(completePath("~/code/st", "study")).toBe("~/code/study/");
    expect(completePath("packages/w", "web")).toBe("packages/web/");
    expect(completePath("/Vol", "Volumes")).toBe("/Volumes/");
    expect(completePath("~", "code")).toBe("~/code/");
    expect(completePath("  ~/co ", "code")).toBe("~/code/");
  });

  it("starts on a project or Use this folder, and goes into any other folder", () => {
    const v = viewOf("");
    const row = (name: string) => v.rows.find((r) => r.name === name)!;
    expect(canGoIn(row("archive"))).toBe(true);
    expect(canGoIn(row("notes"))).toBe(false);
    expect(canGoIn(v.rows[0])).toBe(false);
    expect(canGoIn(undefined)).toBe(false);
    // A plain folder with folders in it.
    expect(rowAction(row("archive"))).toBe("in");
    // A repo, folders inside or not; a folder with none.
    expect(rowAction(row("cost-reports"))).toBe("start");
    expect(rowAction(row("notes"))).toBe("start");
    expect(rowAction(v.rows[0])).toBe("start");
    // A macOS-protected folder, listed unread, opens.
    const protectedView = viewOf("", HOME, [entry("Documents", 1, { isRepo: false, hasFolders: true })]);
    expect(rowAction(protectedView.rows[1])).toBe("in");
  });

  it("knows a project: a repo, or a folder with no folders", () => {
    expect(isProject(entry("repo", 1))).toBe(true);
    expect(isProject(entry("leaf", 1, { isRepo: false, hasFolders: false }))).toBe(true);
    expect(isProject(entry("archive", 1, { isRepo: false }))).toBe(false);
    // How folder-list reports a macOS-protected folder it didn't read.
    expect(isProject(entry("Documents", 1, { isRepo: false, hasFolders: true }))).toBe(false);
  });
});

describe("nameSegments", () => {
  it("cuts at the grey prefix and the marks", () => {
    expect(nameSegments("acme-corp-admin-reports", [[16, 19]], 16)).toEqual([
      { text: "acme-corp-admin-", grey: true, mark: false },
      { text: "rep", grey: false, mark: true },
      { text: "orts", grey: false, mark: false },
    ]);
  });

  it("splits a mark that starts in the prefix", () => {
    expect(nameSegments("ab-cd", [[1, 4]], 3)).toEqual([
      { text: "a", grey: true, mark: false },
      { text: "b-", grey: true, mark: true },
      { text: "c", grey: false, mark: true },
      { text: "d", grey: false, mark: false },
    ]);
  });

  it("gives the whole name when there is nothing to show", () => {
    expect(nameSegments("notes", [], 0)).toEqual([{ text: "notes", grey: false, mark: false }]);
    expect(nameSegments("notes", [[0, 5]], 0)).toEqual([{ text: "notes", grey: false, mark: true }]);
  });
});

describe("contactTag", () => {
  const contact = (id: string, cwd: string, more: Partial<Instance>): Instance => ({
    id,
    cwd,
    name: id,
    status: "stopped",
    startedAt: 0,
    backend: "claude",
    ...more,
  });
  const ROLES = `${WORK}/acme-corp-admin-roles`;
  const byFolder = contactsByFolder([
    contact("roles fix", ROLES, { status: "running" }),
    contact("roles notes", `${ROLES}/`, { backend: "opencode" }),
    contact("elsewhere", `${WORK}/other`, {}),
  ]);

  it("says running when a session with the chosen backend runs there", () => {
    expect(contactTag(byFolder, ROLES, "claude")).toEqual({
      text: "● running",
      running: true,
      title: "roles fix: Claude Code, running\nroles notes: OpenCode, stopped",
    });
  });

  it("else counts the contacts there", () => {
    expect(contactTag(byFolder, ROLES, "opencode")).toMatchObject({ text: "2 in Multi-Code", running: false });
    expect(contactTag(byFolder, `${WORK}/other`, "claude")).toMatchObject({
      text: "1 in Multi-Code",
      title: "elsewhere: Claude Code, stopped",
    });
  });

  it("is only for the exact folder", () => {
    expect(contactTag(byFolder, WORK, "claude")).toBeNull();
    expect(contactTag(byFolder, `${ROLES}/src`, "claude")).toBeNull();
  });
});

describe("picking a folder where a session runs", () => {
  const contact = (id: string, cwd: string, more: Partial<Instance>): Instance => ({
    id,
    cwd,
    name: id,
    status: "running",
    startedAt: 0,
    backend: "claude",
    ...more,
  });
  const ROLES = `${WORK}/roles`;
  const byFolder = contactsByFolder([
    contact("stopped one", ROLES, { status: "stopped" }),
    contact("oc", ROLES, { backend: "opencode" }),
    contact("cc", `${ROLES}/`, {}),
    contact("cc two", ROLES, {}),
  ]);

  it("finds the first running session with the chosen backend", () => {
    expect(runningAt(byFolder, ROLES, "claude")?.id).toBe("cc");
    expect(runningAt(byFolder, ROLES, "opencode")?.id).toBe("oc");
    expect(runningAt(byFolder, `${WORK}/other`, "claude")).toBeNull();
    const stoppedOnly = contactsByFolder([contact("s", ROLES, { status: "stopped" })]);
    expect(runningAt(stoppedOnly, ROLES, "claude")).toBeNull();
  });

  it("asks first, and a second pick goes to it: two Enters never start twice", () => {
    const running = runningAt(byFolder, ROLES, "claude");
    expect(pickAction(ROLES, running, null, null)).toBe("ask");
    expect(pickAction(ROLES, running, ROLES, null)).toBe("go-to");
    expect(pickAction(ROLES, running, ROLES, null)).toBe("go-to");
  });

  it("starts after Start another, and where nothing runs", () => {
    const running = runningAt(byFolder, ROLES, "claude");
    expect(pickAction(ROLES, running, null, ROLES)).toBe("start");
    expect(pickAction(ROLES, running, ROLES, ROLES)).toBe("start");
    expect(pickAction(`${WORK}/other`, null, null, null)).toBe("start");
    // The question for another folder doesn't make this one go to it.
    expect(pickAction(ROLES, running, `${WORK}/other`, null)).toBe("ask");
    expect(pickAction(`${WORK}/other`, null, ROLES, ROLES)).toBe("start");
  });
});

describe("boxIntent", () => {
  const key = (k: string, more: Partial<BoxKey> = {}): BoxKey => ({
    key: k,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    isComposing: false,
    keyCode: 0,
    repeat: false,
    ...more,
  });
  const empty = { value: "", caretAtEnd: true };
  const typed = { value: "port", caretAtEnd: true };
  const mid = { value: "port", caretAtEnd: false };

  it("moves with ↑ and ↓, and Enter acts", () => {
    expect(boxIntent(key("ArrowDown"), typed, false, true)).toBe("next");
    expect(boxIntent(key("ArrowUp"), typed, false, true)).toBe("previous");
    expect(boxIntent(key("Enter"), typed, false, true)).toBe("enter");
  });

  it("goes in with → at the end, or Tab", () => {
    expect(boxIntent(key("ArrowRight"), typed, true, true)).toBe("in");
    expect(boxIntent(key("ArrowRight"), mid, true, true)).toBeNull();
    expect(boxIntent(key("ArrowRight"), typed, false, true)).toBeNull();
    expect(boxIntent(key("Tab"), typed, true, true)).toBe("in");
    // Nothing to go into: the focus moves on (Browse…, Alias), as Shift+Tab's does.
    expect(boxIntent(key("Tab"), typed, false, true)).toBeNull();
    expect(boxIntent(key("Tab"), empty, false, true)).toBeNull();
    expect(boxIntent(key("Tab", { shiftKey: true }), typed, true, true)).toBeNull();
  });

  it("goes up with ← or ⌫ only in an empty box, and not past the root", () => {
    expect(boxIntent(key("ArrowLeft"), empty, false, true)).toBe("up");
    expect(boxIntent(key("Backspace"), empty, false, true)).toBe("up");
    expect(boxIntent(key("ArrowLeft"), typed, false, true)).toBeNull();
    expect(boxIntent(key("Backspace"), typed, false, true)).toBeNull();
    expect(boxIntent(key("Backspace"), empty, false, false)).toBe("none");
  });

  it("leaves every key alone while an input method composes", () => {
    for (const k of ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Backspace", "Tab", "Enter"]) {
      expect(boxIntent(key(k, { isComposing: true }), empty, true, true)).toBeNull();
      expect(boxIntent(key(k, { keyCode: 229 }), empty, true, true)).toBeNull();
    }
  });

  it("picks only with a fresh Enter: a held one's repeats do nothing", () => {
    expect(boxIntent(key("Enter"), typed, false, true)).toBe("enter");
    expect(boxIntent(key("Enter", { repeat: true }), typed, false, true)).toBe("none");
    expect(boxIntent(key("Enter", { repeat: true }), typed, false, true, true)).toBe("none");
    // Held arrows still move.
    expect(boxIntent(key("ArrowDown", { repeat: true }), typed, false, true)).toBe("next");
  });

  it("sends Tab and Shift+Tab to the question's buttons while it shows", () => {
    expect(boxIntent(key("Tab"), typed, true, true, true)).toBe("question");
    expect(boxIntent(key("Tab", { shiftKey: true }), typed, true, true, true)).toBe("question-last");
    // Without the question, Tab still goes in and Shift+Tab is the box's.
    expect(boxIntent(key("Tab"), typed, true, true, false)).toBe("in");
    expect(boxIntent(key("Tab", { shiftKey: true }), typed, true, true, false)).toBeNull();
    expect(boxIntent(key("Tab", { isComposing: true }), typed, true, true, true)).toBeNull();
  });

  it("keys the question by what it asks, so Go to it takes the focus once as it appears", () => {
    const asked = { path: `${WORK}/roles`, backendLabel: "Claude Code", name: "roles fix" };
    // A new object on each render: the same question.
    expect(questionKeyOf({ ...asked })).toBe(questionKeyOf(asked));
    expect(questionKeyOf({ ...asked, path: `${WORK}/users` })).not.toBe(questionKeyOf(asked));
    expect(questionKeyOf({ ...asked, backendLabel: "OpenCode" })).not.toBe(questionKeyOf(asked));
    expect(questionKeyOf(null)).toBeNull();
  });

  it("gives Go to it the focus as the question appears, and whichever button held it when drawn anew", () => {
    const a = questionKeyOf({ path: `${WORK}/roles`, backendLabel: "Claude Code", name: "roles fix" });
    const b = questionKeyOf({ path: `${WORK}/users`, backendLabel: "Claude Code", name: "users" });
    const none = { key: null, held: null };
    // The question appears: Go to it takes the focus, Start another doesn't,
    // whichever mounts first.
    const goToFirst = questionMountFocus(none, a, "go-to");
    expect(goToFirst).toEqual({ focus: true, next: { key: a, held: "go-to" } });
    expect(questionMountFocus(goToFirst.next, a, "another").focus).toBe(false);
    const anotherFirst = questionMountFocus(none, a, "another");
    expect(anotherFirst).toEqual({ focus: false, next: { key: a, held: "go-to" } });
    expect(questionMountFocus(anotherFirst.next, a, "go-to").focus).toBe(true);
    // The listing comes in and the question moves under its row: drawn anew, the
    // button that held the focus takes it back.
    expect(questionMountFocus({ key: a, held: "go-to" }, a, "go-to").focus).toBe(true);
    expect(questionMountFocus({ key: a, held: "another" }, a, "another").focus).toBe(true);
    expect(questionMountFocus({ key: a, held: "another" }, a, "go-to").focus).toBe(false);
    // The builder had moved the focus elsewhere (the box): drawn anew, neither takes it.
    expect(questionMountFocus({ key: a, held: null }, a, "go-to").focus).toBe(false);
    expect(questionMountFocus({ key: a, held: null }, a, "another").focus).toBe(false);
    // Another question gives Go to it the focus again.
    expect(questionMountFocus({ key: a, held: null }, b, "go-to")).toEqual({
      focus: true,
      next: { key: b, held: "go-to" },
    });
    expect(questionMountFocus(goToFirst.next, null, "go-to")).toEqual({ focus: false, next: goToFirst.next });
  });

  it("lets the pointer act only with no start checked: a move only when real and with no question", () => {
    expect(pointerActs("move", { moved: true, starting: false, asking: false })).toBe(true);
    // The list scrolled under a still pointer.
    expect(pointerActs("move", { moved: false, starting: false, asking: false })).toBe(false);
    expect(pointerActs("move", { moved: true, starting: false, asking: true })).toBe(false);
    expect(pointerActs("click", { starting: false, asking: false })).toBe(true);
    // A click while the question shows still acts (another row, or Go to it again).
    expect(pointerActs("click", { starting: false, asking: true })).toBe(true);
    // A start already asked for stays with its folder: neither a move nor a click.
    expect(pointerActs("move", { moved: true, starting: true, asking: false })).toBe(false);
    expect(pointerActs("click", { starting: true, asking: false })).toBe(false);
  });

  it("does nothing with the browser's keys while a start is checked; Tab moves on, typing edits", () => {
    for (const k of ["ArrowDown", "ArrowUp", "Enter"]) {
      expect(boxIntent(key(k), typed, true, true, false, true)).toBe("none");
    }
    expect(boxIntent(key("ArrowRight"), typed, true, true, false, true)).toBe("none");
    expect(boxIntent(key("ArrowLeft"), empty, false, true, false, true)).toBe("none");
    expect(boxIntent(key("Tab"), typed, true, true, false, true)).toBeNull();
    expect(boxIntent(key("Tab"), typed, true, true, true, true)).toBeNull();
    // The box's own editing.
    expect(boxIntent(key("Backspace"), typed, false, true, false, true)).toBeNull();
    expect(boxIntent(key("a"), typed, false, true, false, true)).toBeNull();
    // Not starting: as ever.
    expect(boxIntent(key("ArrowDown"), typed, true, true, false, false)).toBe("next");
  });

  it("goes round Go to it, Start another and the box", () => {
    expect(questionTab("go-to", false)).toBe("another");
    expect(questionTab("another", false)).toBe("box");
    expect(questionTab("another", true)).toBe("go-to");
    expect(questionTab("go-to", true)).toBe("box");
  });

  it("closes the dialog with Esc wherever the focus is, but not an Esc an input method or a diff window takes", () => {
    expect(closesDialog(key("Escape"), false)).toBe(true);
    expect(closesDialog(key("Escape", { repeat: true }), false)).toBe(true);
    expect(closesDialog(key("Escape", { isComposing: true }), false)).toBe(false);
    expect(closesDialog(key("Escape", { keyCode: 229 }), false)).toBe(false);
    // The diff window above the dialog closes with its own Esc.
    expect(closesDialog(key("Escape"), true)).toBe(false);
    expect(closesDialog(key("Enter"), false)).toBe(false);
  });

  it("leaves shortcuts with Cmd, Ctrl or Option alone", () => {
    expect(boxIntent(key("ArrowLeft", { metaKey: true }), empty, false, true)).toBeNull();
    expect(boxIntent(key("Backspace", { altKey: true }), empty, false, true)).toBeNull();
    expect(boxIntent(key("ArrowDown", { ctrlKey: true }), typed, false, true)).toBeNull();
    expect(boxIntent(key("a"), typed, false, true)).toBeNull();
  });
});

describe("submitsFromAlias", () => {
  const press = (k: string, more: Partial<BoxKey> = {}): BoxKey => ({
    key: k,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    isComposing: false,
    keyCode: 0,
    repeat: false,
    ...more,
  });

  it("takes a fresh, plain Enter as Create", () => {
    expect(submitsFromAlias(press("Enter"))).toBe(true);
  });

  it("leaves a held Enter, an input method's Enter and other keys alone", () => {
    expect(submitsFromAlias(press("Enter", { repeat: true }))).toBe(false);
    expect(submitsFromAlias(press("Enter", { isComposing: true }))).toBe(false);
    expect(submitsFromAlias(press("Enter", { keyCode: 229 }))).toBe(false);
    expect(submitsFromAlias(press("Enter", { shiftKey: true }))).toBe(false);
    expect(submitsFromAlias(press("Enter", { metaKey: true }))).toBe(false);
    expect(submitsFromAlias(press("a"))).toBe(false);
  });
});
