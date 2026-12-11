// Grouping the contact list by project, and moving a project as a block.
//
// The fixture has the builder's shape (2026-12-01): 35 sessions in 23 folders, 15 of
// them with one session, 12 sessions running. Neutral names, as in the mock
// (.omt/probes/t3-ideas/group-by-project.html), and the mock's mixed stored order: a list
// grows by + New and Duplicate over weeks, so a project's contacts are scattered.

import { describe, expect, it } from "vitest";
import { aliveFirst } from "./reorder";
import {
  EMPTY_FOLD,
  moveInProject,
  moveProjectInOrder,
  newContactIndex,
  orderAfterRemove,
  projectGroups,
  projectName,
  projectOf,
  revealSession,
  type FoldState,
  type GroupInput,
  type ProjectGroup,
} from "./projectGroups";

type Row = GroupInput;

// [folder, running, working]; the index is the id: s0, s1, …
const RAW: [string, boolean, boolean?][] = [
  ["shop", true, true], // s0
  ["shop", true], // s1
  ["shop", false], // s2
  ["shop", false], // s3
  ["admin-portal", true], // s4
  ["admin-portal", true], // s5
  ["admin-portal", false], // s6
  ["admin-portal", false], // s7
  ["billing-api", true], // s8
  ["billing-api", false], // s9
  ["docs-site", true], // s10
  ["docs-site", false], // s11
  ["mobile-app", true, true], // s12
  ["mobile-app", false], // s13
  ["auth-service", false], // s14
  ["auth-service", false], // s15
  ["payments", true], // s16
  ["payments", false], // s17
  ["notes-app", true, true], // s18
  ["notes-app", false], // s19
  ["design-system", true], // s20
  ["infra-terraform", false], // s21
  ["analytics", false], // s22
  ["notifications", false], // s23
  ["search-service", false], // s24
  ["onboarding", true], // s25
  ["reports", false], // s26
  ["crm-sync", false], // s27
  ["ml-experiments", false], // s28
  ["blog", false], // s29
  ["cli-tools", true], // s30
  ["status-page", false], // s31
  ["dotfiles", false], // s32
  ["study-rust", false], // s33
  ["data-pipeline", false], // s34
];
const STORED_ORDER = [
  0, 8, 12, 4, 18, 25, 10, 1, 16, 20, 30, 5, 2, 14, 21, 9, 6, 13, 22, 26, 11, 3, 15, 27,
  17, 7, 19, 23, 28, 24, 29, 31, 33, 32, 34,
];
const ROWS: Row[] = RAW.map(([folder, running, working], i) => ({
  id: `s${i}`,
  cwd: `/x/code/${folder}`,
  status: running ? "running" : "stopped",
  ...(working ? { working: true } : {}),
}));
const STORED: Row[] = STORED_ORDER.map((i) => ROWS[i]);
const UNREAD: ReadonlyMap<string, number> = new Map([
  ["s1", 1],
  ["s8", 2],
  ["s25", 1],
]);

const RUNNING_PROJECTS = [
  "shop",
  "billing-api",
  "mobile-app",
  "admin-portal",
  "notes-app",
  "onboarding",
  "docs-site",
  "payments",
  "design-system",
  "cli-tools",
];
const STOPPED_PROJECTS = [
  "auth-service",
  "infra-terraform",
  "analytics",
  "reports",
  "crm-sync",
  "notifications",
  "ml-experiments",
  "search-service",
  "blog",
  "status-page",
  "study-rust",
  "dotfiles",
  "data-pipeline",
];
// Every session, as drawn with everything unfolded.
const LIST_ORDER = [
  "s0", "s1", "s2", "s3", // shop
  "s8", "s9", // billing-api
  "s12", "s13", // mobile-app
  "s4", "s5", "s6", "s7", // admin-portal
  "s18", "s19", // notes-app
  "s25", // onboarding
  "s10", "s11", // docs-site
  "s16", "s17", // payments
  "s20", // design-system
  "s30", // cli-tools
  "s14", "s15", // auth-service
  "s21", "s22", "s26", "s27", "s23", "s28", "s24", "s29", "s31", "s33", "s32", "s34",
];

const group = (
  items: Row[] = STORED,
  fold: FoldState = EMPTY_FOLD,
  selectedId: string | null = null
) => projectGroups(items, UNREAD, fold, selectedId);
const fold = (part: Partial<FoldState>): FoldState => ({ ...EMPTY_FOLD, ...part });
const names = (groups: ProjectGroup<Row>[]) => groups.map((g) => g.name);
const ids = (rows: Row[]) => rows.map((r) => r.id);
const project = (groups: ProjectGroup<Row>[], name: string) => {
  const found = groups.find((g) => g.name === name);
  if (!found) throw new Error(`no project ${name}`);
  return found;
};
const withStatus = (items: Row[], id: string, status: Row["status"]): Row[] =>
  items.map((r) => (r.id === id ? { ...r, status } : r));

describe("projectGroups — the builder's shape", () => {
  it("the fixture has 35 sessions in 23 folders, 15 alone, 8 with 2 to 4, 12 running", () => {
    const sizes = new Map<string, number>();
    for (const r of STORED) sizes.set(r.cwd, (sizes.get(r.cwd) ?? 0) + 1);
    expect(STORED).toHaveLength(35);
    expect(sizes.size).toBe(23);
    expect([...sizes.values()].filter((n) => n === 1)).toHaveLength(15);
    expect([...sizes.values()].filter((n) => n >= 2 && n <= 4)).toHaveLength(8);
    expect(STORED.filter((r) => r.status === "running")).toHaveLength(12);
  });

  it("puts projects with a running session first, then Stopped projects, each at its first contact's place", () => {
    const list = group();
    expect(names(list.running)).toEqual(RUNNING_PROJECTS);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
  });

  it("inside a project puts running sessions first, then stopped, each in stored order", () => {
    const list = group();
    // shop's stored order is s0, s1, s2, s3; admin-portal's s4, s5, s6, s7, both
    // scattered through the list.
    expect(ids(project(list.running, "shop").sessions)).toEqual(["s0", "s1", "s2", "s3"]);
    expect(ids(project(list.running, "admin-portal").sessions)).toEqual([
      "s4",
      "s5",
      "s6",
      "s7",
    ]);
    // A stopped session stored before a running one still comes after it.
    const items = withStatus(withStatus(STORED, "s0", "stopped"), "s3", "running");
    expect(ids(project(group(items).running, "shop").sessions)).toEqual([
      "s1",
      "s3",
      "s0",
      "s2",
    ]);
  });

  // PRD v1.7: a project with one session is a project like any other, header and all.
  it("draws a one-session project as any other, its row under its header", () => {
    const list = group(STORED, fold({ stoppedProjectsOpen: true }));
    const alone = [...list.running, ...list.stopped].filter((g) => g.sessions.length === 1);
    expect(alone).toHaveLength(15);
    for (const g of alone) {
      expect(g.shown).toEqual(g.sessions);
      expect(g.folded).toBe(false);
      expect(g.hiddenStopped).toBe(0);
    }
    expect(names(alone.filter((g) => list.running.includes(g)))).toEqual([
      "onboarding",
      "design-system",
      "cli-tools",
    ]);
  });

  it("folds a running project's stopped sessions into '▸ N stopped'", () => {
    const list = group();
    const lines = list.running.map((g) => [g.name, ids(g.shown), g.hiddenStopped]);
    expect(lines).toEqual([
      ["shop", ["s0", "s1"], 2],
      ["billing-api", ["s8"], 1],
      ["mobile-app", ["s12"], 1],
      ["admin-portal", ["s4", "s5"], 2],
      ["notes-app", ["s18"], 1],
      ["onboarding", ["s25"], 0],
      ["docs-site", ["s10"], 1],
      ["payments", ["s16"], 1],
      ["design-system", ["s20"], 0],
      ["cli-tools", ["s30"], 0],
    ]);
    expect(list.running.every((g) => !g.stoppedOpen)).toBe(true);
  });

  it("folds Stopped projects by default, so only the 12 running sessions are drawn", () => {
    const list = group();
    expect(list.stoppedProjectsOpen).toBe(false);
    expect(list.stopped.every((g) => g.shown.length === 0)).toBe(true);
    expect(list.visibleRows).toEqual([
      "s0",
      "s1",
      "s8",
      "s12",
      "s4",
      "s5",
      "s18",
      "s25",
      "s10",
      "s16",
      "s20",
      "s30",
    ]);
  });

  it("totals each project's unread alerts and whether a running session works", () => {
    const list = group();
    expect(project(list.running, "shop")).toMatchObject({ unread: 1, working: true });
    expect(project(list.running, "billing-api")).toMatchObject({ unread: 2, working: false });
    expect(project(list.running, "onboarding")).toMatchObject({ unread: 1, working: false });
    expect(project(list.stopped, "auth-service")).toMatchObject({ unread: 0, working: false });
  });

  it("counts only a running session as working", () => {
    const items: Row[] = [
      { id: "a", cwd: "/x/p", status: "stopped", working: true },
      { id: "b", cwd: "/x/p", status: "running" },
    ];
    expect(group(items).running[0].working).toBe(false);
  });

  it("lists every session once in listOrder, in the order drawn unfolded", () => {
    const list = group();
    expect(list.listOrder).toEqual(LIST_ORDER);
    expect(new Set(list.listOrder).size).toBe(35);
  });
});

describe("projectGroups — a project's name and identity", () => {
  it("names a project by the folder's last part", () => {
    expect(projectName("/x/code/shop")).toBe("shop");
    expect(projectName("/x/code/shop/")).toBe("shop");
    expect(projectName("/")).toBe("/");
  });

  it("groups by the exact path: same last part, different folders, two projects", () => {
    const items: Row[] = [
      { id: "a", cwd: "/x/work/api", status: "running" },
      { id: "b", cwd: "/x/study/api", status: "running" },
      { id: "c", cwd: "/x/work/api", status: "running" },
    ];
    const list = group(items);
    expect(list.running.map((g) => [g.cwd, g.name, ids(g.sessions)])).toEqual([
      ["/x/work/api", "api", ["a", "c"]],
      ["/x/study/api", "api", ["b"]],
    ]);
  });
});

// Starting and stopping changes only statuses, never the stored list.
describe("projectGroups — a session starts or stops", () => {
  it("moves a project whose last session stops to Stopped projects, at its place", () => {
    const items = withStatus(STORED, "s8", "stopped");
    const list = group(items);
    expect(names(list.running)).toEqual(RUNNING_PROJECTS.filter((n) => n !== "billing-api"));
    // billing-api's first contact (s8) is second in the stored list, before every
    // other stopped project's.
    expect(names(list.stopped)).toEqual(["billing-api", ...STOPPED_PROJECTS]);
    expect(ids(items)).toEqual(ids(STORED));
  });

  it("puts it back in its place when any of its sessions starts again", () => {
    // s9, not the s8 that stopped: the place is the project's, not the session's.
    const items = withStatus(withStatus(STORED, "s8", "stopped"), "s9", "running");
    const list = group(items);
    expect(names(list.running)).toEqual(RUNNING_PROJECTS);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
    expect(ids(project(list.running, "billing-api").sessions)).toEqual(["s9", "s8"]);
    expect(ids(items)).toEqual(ids(STORED));
  });

  it("brings a stopped project back to its place among the running ones", () => {
    const list = group(withStatus(STORED, "s15", "running"));
    // auth-service's first contact, s14, sits after cli-tools' s30 in the stored list.
    expect(names(list.running)).toEqual([...RUNNING_PROJECTS, "auth-service"]);
    expect(ids(project(list.running, "auth-service").shown)).toEqual(["s15"]);
    expect(project(list.running, "auth-service").hiddenStopped).toBe(1);
  });

  it("leaves the input untouched", () => {
    const before = JSON.stringify(STORED);
    const f = fold({ folded: ["/x/code/shop"] });
    group(STORED, f, "s2");
    expect(JSON.stringify(STORED)).toBe(before);
    expect(f).toEqual(fold({ folded: ["/x/code/shop"] }));
  });
});

describe("projectGroups — folding", () => {
  it("hides a folded project's rows and its '▸ N stopped' line, and keeps its totals", () => {
    const list = group(STORED, fold({ folded: ["/x/code/shop"] }));
    const shop = project(list.running, "shop");
    expect(shop).toMatchObject({ folded: true, hiddenStopped: 0, unread: 1, working: true });
    expect(shop.shown).toEqual([]);
    expect(shop.sessions).toHaveLength(4);
    expect(list.visibleRows.slice(0, 2)).toEqual(["s8", "s12"]);
  });

  it("never unfolds a project for an alert", () => {
    const unread = new Map([...UNREAD, ["s0", 3]]);
    const list = projectGroups(STORED, unread, fold({ folded: ["/x/code/shop"] }), null);
    const shop = project(list.running, "shop");
    expect(shop.folded).toBe(true);
    expect(shop.shown).toEqual([]);
    expect(shop.unread).toBe(4);
  });

  it("shows a project's stopped rows when its '▸ N stopped' is opened", () => {
    const list = group(STORED, fold({ stoppedShown: ["/x/code/shop"] }));
    const shop = project(list.running, "shop");
    expect(ids(shop.shown)).toEqual(["s0", "s1", "s2", "s3"]);
    expect(shop).toMatchObject({ stoppedOpen: true, hiddenStopped: 0 });
  });

  it("draws no open '▾ N stopped' for a project with nothing stopped", () => {
    const items: Row[] = [
      { id: "a", cwd: "/x/p", status: "running" },
      { id: "b", cwd: "/x/p", status: "running" },
    ];
    const g = group(items, fold({ stoppedShown: ["/x/p"] })).running[0];
    expect(g).toMatchObject({ stoppedOpen: false, hiddenStopped: 0 });
    expect(ids(g.shown)).toEqual(["a", "b"]);
  });

  it("shows every session of a stopped project, with no '▸ N stopped', once the section is open", () => {
    const list = group(STORED, fold({ stoppedProjectsOpen: true }));
    expect(list.stoppedProjectsOpen).toBe(true);
    for (const g of list.stopped) {
      expect(g.shown).toEqual(g.sessions);
      expect(g).toMatchObject({ hiddenStopped: 0, stoppedOpen: false });
    }
    expect(ids(project(list.stopped, "auth-service").shown)).toEqual(["s14", "s15"]);
  });

  it("hides a folded project inside the open Stopped projects", () => {
    const list = group(
      STORED,
      fold({ stoppedProjectsOpen: true, folded: ["/x/code/auth-service"] })
    );
    expect(project(list.stopped, "auth-service")).toMatchObject({ folded: true, shown: [] });
    expect(list.visibleRows).not.toContain("s14");
    expect(list.visibleRows).toContain("s21");
  });

  it("folds a one-session project as any other", () => {
    const list = group(
      STORED,
      fold({ folded: ["/x/code/onboarding"], stoppedShown: ["/x/code/onboarding"] })
    );
    expect(project(list.running, "onboarding")).toMatchObject({
      folded: true,
      shown: [],
      stoppedOpen: false,
    });
    expect(list.visibleRows).not.toContain("s25");
  });

  it("keeps listOrder the same whatever is folded", () => {
    const everything = fold({
      folded: RAW.map(([folder]) => `/x/code/${folder}`),
      stoppedShown: ["/x/code/shop"],
    });
    expect(group(STORED, everything).listOrder).toEqual(LIST_ORDER);
    expect(group(STORED, everything).visibleRows).toEqual([]);
  });

  it("gives the drawn rows top to bottom in visibleRows", () => {
    const list = group(
      STORED,
      fold({
        folded: ["/x/code/shop", "/x/code/auth-service"],
        stoppedShown: ["/x/code/billing-api"],
        stoppedProjectsOpen: true,
      })
    );
    expect(list.visibleRows).toEqual([
      // shop folded; billing-api's stopped rows opened
      "s8", "s9", "s12", "s4", "s5", "s18", "s25", "s10", "s16", "s20", "s30",
      // Stopped projects, auth-service folded
      "s21", "s22", "s26", "s27", "s23", "s28", "s24", "s29", "s31", "s33", "s32", "s34",
    ]);
    // What Cmd+1…9 reach.
    expect(list.visibleRows.slice(0, 9)).toEqual([
      "s8",
      "s9",
      "s12",
      "s4",
      "s5",
      "s18",
      "s25",
      "s10",
      "s16",
    ]);
  });
});

// The builder's folds win over the selected session (supervisor review, 2026-12-02): a
// click on the header that holds it must fold, not look broken. The result says what
// holds it instead, and revealSession opens it for a jump.
describe("projectGroups — the selected session under a fold", () => {
  const holders = (list: ReturnType<typeof group>) =>
    [...list.running, ...list.stopped].filter((g) => g.holdsSelected).map((g) => g.name);

  it("shows a selected stopped session under its project's running ones, the rest still folded", () => {
    const list = group(STORED, EMPTY_FOLD, "s3");
    const shop = project(list.running, "shop");
    expect(ids(shop.shown)).toEqual(["s0", "s1", "s3"]);
    expect(shop).toMatchObject({ hiddenStopped: 1, stoppedOpen: false, holdsSelected: false });
    expect(list.visibleRows.slice(0, 4)).toEqual(["s0", "s1", "s3", "s8"]);
  });

  it("draws no '▸ N stopped' when the selected one is the only stopped session", () => {
    const g = project(group(STORED, EMPTY_FOLD, "s9").running, "billing-api");
    expect(ids(g.shown)).toEqual(["s8", "s9"]);
    expect(g.hiddenStopped).toBe(0);
  });

  it("keeps a folded project folded with the selected session inside, and says it holds it", () => {
    const list = group(STORED, fold({ folded: ["/x/code/admin-portal"] }), "s4");
    const admin = project(list.running, "admin-portal");
    expect(admin).toMatchObject({ folded: true, shown: [], holdsSelected: true });
    expect(list.visibleRows).not.toContain("s4");
    expect(holders(list)).toEqual(["admin-portal"]);
  });

  it("keeps it folded for a selected stopped session too, with no '▸ N stopped'", () => {
    const list = group(STORED, fold({ folded: ["/x/code/admin-portal"] }), "s6");
    expect(project(list.running, "admin-portal")).toMatchObject({
      folded: true,
      shown: [],
      hiddenStopped: 0,
      holdsSelected: true,
    });
  });

  it("keeps Stopped projects closed with the selected session in it, and says so", () => {
    const list = group(STORED, EMPTY_FOLD, "s14");
    expect(list).toMatchObject({ stoppedProjectsOpen: false, stoppedHoldsSelected: true });
    expect(project(list.stopped, "auth-service")).toMatchObject({
      folded: false,
      shown: [],
      holdsSelected: true,
    });
    expect(list.visibleRows).not.toContain("s14");
  });

  it("marks the folded project, not the label, once Stopped projects is open", () => {
    const list = group(
      STORED,
      fold({ stoppedProjectsOpen: true, folded: ["/x/code/auth-service"] }),
      "s15"
    );
    expect(list.stoppedHoldsSelected).toBe(false);
    expect(holders(list)).toEqual(["auth-service"]);
  });

  it("reports nothing while the selected session is drawn", () => {
    for (const [f, id] of [
      [EMPTY_FOLD, "s0"],
      [EMPTY_FOLD, "s25"],
      [fold({ stoppedShown: ["/x/code/shop"] }), "s2"],
      [fold({ stoppedProjectsOpen: true }), "s14"],
      [fold({ folded: ["/x/code/shop"] }), "s4"],
    ] as const) {
      const list = group(STORED, f, id);
      expect(list.visibleRows).toContain(id);
      expect(holders(list)).toEqual([]);
      expect(list.stoppedHoldsSelected).toBe(false);
    }
  });

  it("reports nothing for an unknown or no selection", () => {
    const f = fold({ folded: ["/x/code/shop"] });
    for (const id of ["gone", null]) {
      const list = group(STORED, f, id);
      expect(list.visibleRows).toEqual(group(STORED, f, null).visibleRows);
      expect(holders(list)).toEqual([]);
      expect(list.stoppedHoldsSelected).toBe(false);
    }
  });
});

describe("revealSession", () => {
  it("unfolds the session's project, and only that", () => {
    const f = fold({
      folded: ["/x/code/shop", "/x/code/admin-portal"],
      stoppedShown: ["/x/code/billing-api"],
    });
    const next = revealSession(f, STORED, "s4");
    expect(next).toEqual({
      folded: ["/x/code/shop"],
      stoppedShown: ["/x/code/billing-api"],
      stoppedProjectsOpen: false,
    });
    expect(f.folded).toEqual(["/x/code/shop", "/x/code/admin-portal"]);
    expect(group(STORED, next, "s4").visibleRows).toContain("s4");
  });

  it("opens Stopped projects for a session in a project with nothing running", () => {
    const next = revealSession(EMPTY_FOLD, STORED, "s14");
    expect(next).toEqual(fold({ stoppedProjectsOpen: true }));
    expect(next.folded).toBe(EMPTY_FOLD.folded);
    expect(EMPTY_FOLD.stoppedProjectsOpen).toBe(false);
  });

  it("unfolds a folded one-session project", () => {
    const next = revealSession(fold({ folded: ["/x/code/onboarding"] }), STORED, "s25");
    expect(next.folded).toEqual([]);
    expect(group(STORED, next, "s25").visibleRows).toContain("s25");
  });

  it("opens both for a folded project in the closed Stopped projects", () => {
    const next = revealSession(fold({ folded: ["/x/code/auth-service"] }), STORED, "s15");
    expect(next).toEqual(fold({ stoppedProjectsOpen: true }));
  });

  it("opens the folded project a new session lands in", () => {
    const f = fold({ folded: ["/x/code/admin-portal"] });
    const at = newContactIndex(
      STORED.map((r) => r.id),
      (id) => STORED.find((r) => r.id === id)?.cwd,
      "/x/code/admin-portal"
    );
    const items = [...STORED];
    items.splice(at, 0, { id: "n1", cwd: "/x/code/admin-portal", status: "running" });
    const next = revealSession(f, items, "n1");
    expect(next.folded).toEqual([]);
    expect(group(items, next, "n1").visibleRows).toContain("n1");
  });

  // Identity, as moveInOrder: the caller skips saving when nothing opened.
  it("returns the same fold state when nothing hides the session", () => {
    const f = fold({ folded: ["/x/code/shop", "/x/code/onboarding"] });
    // Drawn as it is.
    expect(revealSession(f, STORED, "s8")).toBe(f);
    // Behind "▸ N stopped", which projectGroups draws for the selected one.
    expect(revealSession(EMPTY_FOLD, STORED, "s3")).toBe(EMPTY_FOLD);
    // Stopped projects already open.
    const open = fold({ stoppedProjectsOpen: true });
    expect(revealSession(open, STORED, "s14")).toBe(open);
  });

  it("returns the same fold state for an unknown session", () => {
    const f = fold({ folded: ["/x/code/shop"] });
    expect(revealSession(f, STORED, "gone")).toBe(f);
  });

  it("brings every session into sight with everything folded", () => {
    const everything = fold({ folded: RAW.map(([folder]) => `/x/code/${folder}`) });
    for (const r of STORED) {
      const list = group(STORED, revealSession(everything, STORED, r.id), r.id);
      expect(list.visibleRows).toContain(r.id);
      expect([...list.running, ...list.stopped].some((g) => g.holdsSelected)).toBe(false);
      expect(list.stoppedHoldsSelected).toBe(false);
    }
  });
});

// Ids name their project by their letters: a1 and a2 are in project "a". An id with no
// letters ("_1") belongs to no project, as a contact the caller can't place.
const cwdOf = (id: string) => /^[a-z]+/.exec(id)?.[0];
const orderOf = (list: string[]) => [
  ...new Set(list.map(cwdOf).filter((c): c is string => c !== undefined)),
];

describe("moveProjectInOrder — contiguous projects", () => {
  const list = ["a1", "a2", "b1", "b2", "c1"];

  it("moves a project down, keeping its inner order", () => {
    expect(moveProjectInOrder(list, cwdOf, "a", "b", false)).toEqual([
      "b1",
      "b2",
      "a1",
      "a2",
      "c1",
    ]);
    expect(moveProjectInOrder(list, cwdOf, "a", "c", false)).toEqual([
      "b1",
      "b2",
      "c1",
      "a1",
      "a2",
    ]);
    expect(moveProjectInOrder(list, cwdOf, "a", "c", true)).toEqual([
      "b1",
      "b2",
      "a1",
      "a2",
      "c1",
    ]);
  });

  it("moves a project up", () => {
    expect(moveProjectInOrder(list, cwdOf, "c", "a", true)).toEqual([
      "c1",
      "a1",
      "a2",
      "b1",
      "b2",
    ]);
    expect(moveProjectInOrder(list, cwdOf, "c", "a", false)).toEqual([
      "a1",
      "a2",
      "c1",
      "b1",
      "b2",
    ]);
    expect(moveProjectInOrder(list, cwdOf, "b", "a", true)).toEqual([
      "b1",
      "b2",
      "a1",
      "a2",
      "c1",
    ]);
  });
});

// Identity, not just equality, as moveInOrder: the caller skips the write and the
// broadcast when nothing moved.
describe("moveProjectInOrder — no-ops return the same array", () => {
  const list = ["a1", "a2", "b1", "b2", "c1"];

  it("dropping on itself", () => {
    expect(moveProjectInOrder(list, cwdOf, "b", "b", true)).toBe(list);
  });

  it("dropping just above the project below", () => {
    expect(moveProjectInOrder(list, cwdOf, "a", "b", true)).toBe(list);
    expect(moveProjectInOrder(list, cwdOf, "b", "c", true)).toBe(list);
  });

  it("dropping just below the project above", () => {
    expect(moveProjectInOrder(list, cwdOf, "b", "a", false)).toBe(list);
    expect(moveProjectInOrder(list, cwdOf, "c", "b", false)).toBe(list);
  });

  it("an unknown dragged project or target", () => {
    expect(moveProjectInOrder(list, cwdOf, "q", "a", true)).toBe(list);
    expect(moveProjectInOrder(list, cwdOf, "a", "q", true)).toBe(list);
  });

  it("dropping a scattered project in place, which doesn't gather it", () => {
    const scattered = ["a1", "b1", "a2", "c1", "a3"];
    expect(moveProjectInOrder(scattered, cwdOf, "a", "b", true)).toBe(scattered);
    expect(moveProjectInOrder(scattered, cwdOf, "b", "a", false)).toBe(scattered);
  });
});

describe("moveProjectInOrder — scattered projects", () => {
  it("gathers a scattered dragged project into one block, in its own order", () => {
    const list = ["a1", "b1", "a2", "c1", "a3"];
    expect(moveProjectInOrder(list, cwdOf, "a", "c", false)).toEqual([
      "b1",
      "c1",
      "a1",
      "a2",
      "a3",
    ]);
    expect(moveProjectInOrder(list, cwdOf, "a", "b", false)).toEqual([
      "b1",
      "a1",
      "a2",
      "a3",
      "c1",
    ]);
  });

  it("drops before a scattered target's first contact, its place", () => {
    const list = ["t1", "y1", "t2", "z1"];
    expect(moveProjectInOrder(list, cwdOf, "z", "t", true)).toEqual(["z1", "t1", "y1", "t2"]);
  });

  it("drops after a scattered target right after it in project order, not past its last contact", () => {
    // y's place lies between t's two contacts. After t2, z would still show below y.
    const list = ["t1", "y1", "t2", "z1"];
    expect(moveProjectInOrder(list, cwdOf, "z", "t", false)).toEqual(["t1", "z1", "y1", "t2"]);
    expect(orderOf(moveProjectInOrder(list, cwdOf, "z", "t", false))).toEqual(["t", "z", "y"]);
    // y already follows t.
    expect(moveProjectInOrder(list, cwdOf, "y", "t", false)).toBe(list);
  });

  it("leaves contacts that belong to no project in their order", () => {
    const list = ["_1", "a1", "b1", "_2", "a2"];
    expect(moveProjectInOrder(list, cwdOf, "a", "b", false)).toEqual([
      "_1",
      "b1",
      "_2",
      "a1",
      "a2",
    ]);
  });

  it("never loses an id, keeps every order but the dragged project's place, and lands it next to the target", () => {
    const list = ["a1", "b1", "a2", "c1", "b2", "_1", "d1", "a3", "c2"];
    const projects = ["a", "b", "c", "d"];
    for (const drag of projects) {
      for (const target of projects) {
        if (drag === target) continue;
        for (const before of [true, false]) {
          const out = moveProjectInOrder(list, cwdOf, drag, target, before);
          expect([...out].sort()).toEqual([...list].sort());
          // The dragged block keeps its order, and so does everything else.
          expect(out.filter((id) => cwdOf(id) === drag)).toEqual(
            list.filter((id) => cwdOf(id) === drag)
          );
          expect(out.filter((id) => cwdOf(id) !== drag)).toEqual(
            list.filter((id) => cwdOf(id) !== drag)
          );
          const order = orderOf(out);
          expect(order.indexOf(drag)).toBe(order.indexOf(target) + (before ? -1 : 1));
        }
      }
    }
  });
});

describe("moveProjectInOrder — on the builder's list", () => {
  const storedIds = STORED.map((r) => r.id);
  const cwdOfRow = (id: string) => STORED.find((r) => r.id === id)?.cwd;

  it("moves cli-tools to the top of the running projects, its sessions with it", () => {
    const next = moveProjectInOrder(storedIds, cwdOfRow, "/x/code/cli-tools", "/x/code/shop", true);
    const reordered = next.map((id) => STORED.find((r) => r.id === id) as Row);
    const list = group(reordered);
    expect(names(list.running)).toEqual([
      "cli-tools",
      ...RUNNING_PROJECTS.filter((n) => n !== "cli-tools"),
    ]);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
  });

  it("moves admin-portal, scattered through the list, below payments as one block", () => {
    const next = moveProjectInOrder(
      storedIds,
      cwdOfRow,
      "/x/code/admin-portal",
      "/x/code/payments",
      false
    );
    const reordered = next.map((id) => STORED.find((r) => r.id === id) as Row);
    const list = group(reordered);
    expect(names(list.running)).toEqual([
      "shop",
      "billing-api",
      "mobile-app",
      "notes-app",
      "onboarding",
      "docs-site",
      "payments",
      "admin-portal",
      "design-system",
      "cli-tools",
    ]);
    expect(ids(project(list.running, "admin-portal").sessions)).toEqual([
      "s4",
      "s5",
      "s6",
      "s7",
    ]);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
  });
});

describe("moveInProject", () => {
  // A project is the first letter: a1 and a2 are project a.
  const byLetter = (id: string) => (id === "zz" ? undefined : id[0]);

  it("keeps the project in its place when its first session moves down", () => {
    // The case moveInOrder gets wrong: [B1, A2, A1] would put project A below B.
    const next = moveInProject(["a1", "b1", "a2"], byLetter, "a1", "a2", false);
    expect(next).toEqual(["a2", "b1", "a1"]);
    expect(moveInProject(["a1", "b1", "a2"], byLetter, "a2", "a1", true)).toEqual([
      "a2",
      "b1",
      "a1",
    ]);
  });

  it("reorders the project's sessions among the places they hold, the rest untouched", () => {
    const list = ["a1", "b1", "a2", "c1", "a3", "b2"];
    const next = moveInProject(list, byLetter, "a3", "a1", true);
    expect(next).toEqual(["a3", "b1", "a1", "c1", "a2", "b2"]);
    // The same places hold project a's sessions; every other id is where it was.
    list.forEach((id, i) => {
      if (id[0] === "a") expect(next[i][0]).toBe("a");
      else expect(next[i]).toBe(id);
    });
    expect(moveInProject(list, byLetter, "a1", "a2", false)).toEqual([
      "a2",
      "b1",
      "a1",
      "c1",
      "a3",
      "b2",
    ]);
  });

  it("returns the same array for a no-op, an unknown id, or another project", () => {
    const list = ["a1", "b1", "a2", "b2"];
    expect(moveInProject(list, byLetter, "a1", "a1", true)).toBe(list);
    // Dropped right above the next one of its project: it stays.
    expect(moveInProject(list, byLetter, "a1", "a2", true)).toBe(list);
    expect(moveInProject(list, byLetter, "a2", "a1", false)).toBe(list);
    expect(moveInProject(list, byLetter, "a1", "b1", false)).toBe(list);
    expect(moveInProject(list, byLetter, "a9", "a1", true)).toBe(list);
    expect(moveInProject(list, byLetter, "a1", "a9", true)).toBe(list);
    expect(moveInProject(list, byLetter, "zz", "a1", true)).toBe(list);
  });

  it("on the builder's list: the grouping stays, the phone's list agrees with the sidebar", () => {
    const storedIds = STORED.map((r) => r.id);
    const cwdOfRow = (id: string) => STORED.find((r) => r.id === id)?.cwd;
    const rows = (order: string[]) => order.map((id) => STORED.find((r) => r.id === id) as Row);
    // shop's first stored contact (s0, running) dropped below s1, the other running one.
    const next = moveInProject(storedIds, cwdOfRow, "s0", "s1", false);
    const list = group(rows(next));
    expect(names(list.running)).toEqual(RUNNING_PROJECTS);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
    expect(ids(project(list.running, "shop").sessions)).toEqual(["s1", "s0", "s2", "s3"]);
    // Every other project's ids hold the same stored places.
    storedIds.forEach((id, i) => {
      if (cwdOfRow(id) !== "/x/code/shop") expect(next[i]).toBe(id);
    });
    // The phone's flat list shows shop's running sessions in the sidebar's order, and
    // every other session where it was.
    const phone = aliveFirst(rows(next)).map((r) => r.id);
    const phoneBefore = aliveFirst(STORED).map((r) => r.id);
    expect(phone.filter((id) => id === "s0" || id === "s1")).toEqual(["s1", "s0"]);
    expect(phone.filter((id) => id !== "s0" && id !== "s1")).toEqual(
      phoneBefore.filter((id) => id !== "s0" && id !== "s1")
    );
  });
});

describe("newContactIndex", () => {
  const storedIds = STORED.map((r) => r.id);
  const cwdOfRow = (id: string) => STORED.find((r) => r.id === id)?.cwd;
  const insert = (cwd: string, id: string): Row[] => {
    const at = newContactIndex(storedIds, cwdOfRow, cwd);
    const next = [...STORED];
    next.splice(at, 0, { id, cwd, status: "running" });
    return next;
  };

  it("goes before the first contact of its project", () => {
    expect(newContactIndex(storedIds, cwdOfRow, "/x/code/shop")).toBe(0);
    expect(newContactIndex(storedIds, cwdOfRow, "/x/code/admin-portal")).toBe(3);
    expect(newContactIndex(storedIds, cwdOfRow, "/x/code/auth-service")).toBe(13);
  });

  it("goes to the top for a folder with no project, or an empty list", () => {
    expect(newContactIndex(storedIds, cwdOfRow, "/x/code/new-thing")).toBe(0);
    expect(newContactIndex([], cwdOfRow, "/x/code/shop")).toBe(0);
  });

  it("puts a new session at the top of its project, which keeps its place", () => {
    const list = group(insert("/x/code/admin-portal", "n1"));
    expect(names(list.running)).toEqual(RUNNING_PROJECTS);
    expect(ids(project(list.running, "admin-portal").sessions)[0]).toBe("n1");
  });

  it("makes a project at the top for a new folder", () => {
    const list = group(insert("/x/code/new-thing", "n1"));
    expect(names(list.running)).toEqual(["new-thing", ...RUNNING_PROJECTS]);
  });

  it("brings a stopped project back to its place with the new session on top", () => {
    const list = group(insert("/x/code/auth-service", "n1"));
    expect(names(list.running)).toEqual([...RUNNING_PROJECTS, "auth-service"]);
    expect(ids(project(list.running, "auth-service").shown)).toEqual(["n1"]);
    expect(project(list.running, "auth-service").hiddenStopped).toBe(2);
  });
});

describe("orderAfterRemove", () => {
  it("a project's first contact: the next one takes its slot, so the project keeps its place", () => {
    // All running, the sidebar a, b, c. Dropping a1 alone would give b, a, c.
    const next = orderAfterRemove(["a1", "b1", "a2", "c1"], cwdOf, "a1");
    expect(next).toEqual(["a2", "b1", "c1"]);
    expect(orderOf(next)).toEqual(["a", "b", "c"]);
    // Only the heir moves: the project's later contacts stay where they were.
    expect(orderAfterRemove(["a1", "b1", "a2", "c1", "a3"], cwdOf, "a1")).toEqual([
      "a2",
      "b1",
      "c1",
      "a3",
    ]);
  });

  it("a contact that isn't its project's first is just dropped", () => {
    expect(orderAfterRemove(["a1", "b1", "a2", "c1", "a3"], cwdOf, "a2")).toEqual([
      "a1",
      "b1",
      "c1",
      "a3",
    ]);
  });

  it("a project's last contact is just dropped, and its project with it", () => {
    expect(orderAfterRemove(["a1", "b1", "a2", "c1"], cwdOf, "b1")).toEqual(["a1", "a2", "c1"]);
    expect(orderAfterRemove(["a1"], cwdOf, "a1")).toEqual([]);
  });

  it("a contact with no project is just dropped; an unknown id gives the same array", () => {
    const list = ["a1", "_1", "a2"];
    expect(orderAfterRemove(list, cwdOf, "_1")).toEqual(["a1", "a2"]);
    expect(orderAfterRemove(list, cwdOf, "a9")).toBe(list);
  });

  it("on the builder's list: removing admin-portal's first session keeps every project's place", () => {
    const storedIds = STORED.map((r) => r.id);
    const cwdOfRow = (id: string) => STORED.find((r) => r.id === id)?.cwd;
    const next = orderAfterRemove(storedIds, cwdOfRow, "s4");
    const list = group(next.map((id) => STORED.find((r) => r.id === id) as Row));
    expect(names(list.running)).toEqual(RUNNING_PROJECTS);
    expect(names(list.stopped)).toEqual(STOPPED_PROJECTS);
    expect(ids(project(list.running, "admin-portal").sessions)).toEqual(["s5", "s6", "s7"]);
  });
});

describe("sessions in a git worktree", () => {
  const W = "/w";
  const items: Row[] = [
    { id: "a", cwd: `${W}/shop`, status: "running" },
    { id: "wt", cwd: `${W}/shop/.claude/worktrees/auth`, projectCwd: `${W}/shop`, status: "running" },
    { id: "b", cwd: `${W}/blog`, status: "running" },
    { id: "side", cwd: `${W}/shop-fix`, projectCwd: `${W}/shop`, status: "stopped" },
  ];

  it("sit under their repository's main project, named after the main folder", () => {
    const list = projectGroups(items, new Map(), EMPTY_FOLD, null);
    expect(list.running.map((g) => [g.cwd, g.name, g.sessions.map((s) => s.id)])).toEqual([
      [`${W}/shop`, "shop", ["a", "wt", "side"]],
      [`${W}/blog`, "blog", ["b"]],
    ]);
    expect(projectOf(items[1])).toBe(`${W}/shop`);
    expect(projectOf(items[0])).toBe(`${W}/shop`);
  });

  it("make a project of their own main folder when nothing runs in the main folder", () => {
    const only = [items[1], items[2]];
    const list = projectGroups(only, new Map(), EMPTY_FOLD, null);
    expect(list.running.map((g) => [g.cwd, g.name, g.sessions.length])).toEqual([
      [`${W}/shop`, "shop", 1],
      [`${W}/blog`, "blog", 1],
    ]);
  });

  it("are revealed by unfolding their main project", () => {
    const fold: FoldState = { ...EMPTY_FOLD, folded: [`${W}/shop`] };
    expect(revealSession(fold, items, "wt").folded).toEqual([]);
  });
});
