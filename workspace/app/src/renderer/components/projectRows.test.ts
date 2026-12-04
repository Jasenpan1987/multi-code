import { describe, expect, it } from "vitest";
import {
  EMPTY_FOLD,
  projectGroups,
  type FoldState,
  type GroupInput,
} from "../../shared/projectGroups";
import {
  NEW_SESSION,
  worktreeTag,
  projectNameSplitter,
  foldAllOthers,
  hiddenUnread,
  newSessionChoices,
  projectDropChanges,
  unfoldAll,
  headerTitle,
  memberRowName,
  namedAfterFolder,
  HIDE_STOPPED_LABEL,
  setStoppedShown,
  showStoppedLabel,
  showStoppedTitle,
  soloProjectLine,
  stoppedProjectsTitle,
  toggleProjectFold,
  toggleStoppedProjects,
} from "./projectRows";

const SHOP = "/work/shop";

describe("namedAfterFolder", () => {
  it("is a session with no alias, or with the folder's name as its alias", () => {
    expect(namedAfterFolder({ cwd: SHOP })).toBe(true);
    expect(namedAfterFolder({ cwd: SHOP, alias: "" })).toBe(true);
    expect(namedAfterFolder({ cwd: SHOP, alias: "shop" })).toBe(true);
    expect(namedAfterFolder({ cwd: `${SHOP}/`, alias: "shop" })).toBe(true);
  });

  it("is not a session renamed to anything else", () => {
    expect(namedAfterFolder({ cwd: SHOP, alias: "refund flow" })).toBe(false);
    expect(namedAfterFolder({ cwd: SHOP, alias: "shop 2" })).toBe(false);
    // Exact: a different case is a name the builder chose.
    expect(namedAfterFolder({ cwd: SHOP, alias: "Shop" })).toBe(false);
  });
});

describe("memberRowName", () => {
  it("shows a renamed session's own name, as itself", () => {
    expect(
      memberRowName({ cwd: SHOP, alias: "refund flow", name: "refund flow" })
    ).toEqual({ text: "refund flow", placeholder: false });
  });

  it("shows the first message of a session still named after its folder", () => {
    expect(
      memberRowName({ cwd: SHOP, name: "shop", firstMessage: "Why does the cart round down?" })
    ).toEqual({ text: "Why does the cart round down?", placeholder: true });
    expect(
      memberRowName({ cwd: SHOP, alias: "shop", name: "shop", firstMessage: "Fix the cart" })
    ).toEqual({ text: "Fix the cart", placeholder: true });
  });

  it("keeps the first message to its first line", () => {
    expect(
      memberRowName({ cwd: SHOP, name: "shop", firstMessage: "\n  Fix the cart  \nand the tests" })
        .text
    ).toBe("Fix the cart");
  });

  it("says New session when there is no first message yet", () => {
    expect(memberRowName({ cwd: SHOP, name: "shop" })).toEqual({
      text: NEW_SESSION,
      placeholder: true,
    });
    expect(memberRowName({ cwd: SHOP, name: "shop", firstMessage: "  \n " })).toEqual({
      text: NEW_SESSION,
      placeholder: true,
    });
  });

  it("never shows the first message of a renamed session", () => {
    expect(
      memberRowName({ cwd: SHOP, alias: "perf", name: "perf", firstMessage: "Profile it" })
    ).toEqual({ text: "perf", placeholder: false });
  });
});

describe("soloProjectLine", () => {
  it("names the project under a session named otherwise", () => {
    expect(soloProjectLine({ cwd: "/work/billing-api", name: "invoice export" })).toBe(
      "billing-api"
    );
  });

  it("is absent when the session's name is the project's", () => {
    expect(soloProjectLine({ cwd: "/work/billing-api", name: "billing-api" })).toBeNull();
    expect(soloProjectLine({ cwd: "/work/billing-api/", name: "billing-api" })).toBeNull();
  });
});

describe("labels", () => {
  it("counts the stopped sessions the header's button shows", () => {
    expect(showStoppedLabel(1)).toBe("1 stopped");
    expect(showStoppedLabel(3)).toBe("3 stopped");
    expect(showStoppedTitle(1)).toBe("Show the stopped session");
    expect(showStoppedTitle(3)).toBe("Show the 3 stopped sessions");
    expect(HIDE_STOPPED_LABEL).toBe("hide stopped");
  });

  it("says what Stopped projects holds", () => {
    expect(stoppedProjectsTitle([{ sessions: [1, 2] }, { sessions: [3] }])).toBe(
      "2 projects, 3 sessions, none running"
    );
    expect(stoppedProjectsTitle([{ sessions: [1] }])).toBe(
      "1 project, 1 session, none running"
    );
  });

  it("adds to a header's tooltip that the session shown is inside", () => {
    expect(headerTitle(SHOP, false)).toBe(SHOP);
    expect(headerTitle(SHOP, true)).toBe(`${SHOP}\nThe session shown is in here`);
  });
});

describe("fold changes", () => {
  const fold: FoldState = {
    folded: ["/work/a"],
    stoppedShown: ["/work/b"],
    stoppedProjectsOpen: false,
  };

  it("folds and unfolds one project, leaving the rest", () => {
    const folded = toggleProjectFold(fold, SHOP);
    expect(folded).toEqual({ ...fold, folded: ["/work/a", SHOP] });
    expect(toggleProjectFold(folded, SHOP)).toEqual(fold);
    expect(toggleProjectFold(fold, "/work/a")).toEqual({ ...fold, folded: [] });
  });

  it("opens and closes a project's stopped sessions, once each", () => {
    const shown = setStoppedShown(fold, SHOP, true);
    expect(shown.stoppedShown).toEqual(["/work/b", SHOP]);
    expect(setStoppedShown(shown, SHOP, true).stoppedShown).toEqual(["/work/b", SHOP]);
    expect(setStoppedShown(shown, SHOP, false)).toEqual(fold);
    expect(setStoppedShown(fold, SHOP, false)).toEqual(fold);
  });

  it("opens and closes Stopped projects", () => {
    const open = toggleStoppedProjects(EMPTY_FOLD);
    expect(open).toEqual({ ...EMPTY_FOLD, stoppedProjectsOpen: true });
    expect(toggleStoppedProjects(open)).toEqual(EMPTY_FOLD);
  });

  it("never changes the state it is given", () => {
    const before = structuredClone(fold);
    toggleProjectFold(fold, SHOP);
    setStoppedShown(fold, SHOP, true);
    toggleStoppedProjects(fold);
    expect(fold).toEqual(before);
  });
});

describe("hiddenUnread", () => {
  const rows: GroupInput[] = [
    { id: "r1", cwd: SHOP, status: "running" },
    { id: "s1", cwd: SHOP, status: "stopped" },
    { id: "s2", cwd: SHOP, status: "stopped" },
  ];
  const unread = new Map([
    ["r1", 1],
    ["s1", 2],
    ["s2", 3],
  ]);

  it("sums the alerts of the stopped sessions behind the button", () => {
    const [shop] = projectGroups(rows, unread, EMPTY_FOLD, null).running;
    expect(shop.hiddenStopped).toBe(2);
    expect(hiddenUnread(shop, unread)).toBe(5);
  });

  it("leaves out a selected stopped session, drawn under the running ones", () => {
    const [shop] = projectGroups(rows, unread, EMPTY_FOLD, "s1").running;
    expect(shop.hiddenStopped).toBe(1);
    expect(hiddenUnread(shop, unread)).toBe(3);
  });

  it("is 0 with the stopped sessions shown", () => {
    const shown = { ...EMPTY_FOLD, stoppedShown: [SHOP] };
    const [shop] = projectGroups(rows, unread, shown, null).running;
    expect(hiddenUnread(shop, unread)).toBe(0);
  });
});

describe("projectDropChanges", () => {
  // A project is the first letter: r and q run, s doesn't.
  const byLetter = (id: string) => id[0];

  it("is true for a drop that reorders the section's projects", () => {
    expect(projectDropChanges(["r1", "s1", "q1"], byLetter, ["r", "q"], "r", "q", false)).toBe(
      true
    );
    expect(projectDropChanges(["r1", "s1", "q1"], byLetter, ["r", "q"], "q", "r", true)).toBe(
      true
    );
  });

  it("is false for a drop that only moves the other section's projects", () => {
    // R1 before R2 puts S above R1 in the stored order; the running pair stays R, Q.
    expect(projectDropChanges(["r1", "s1", "q1"], byLetter, ["r", "q"], "r", "q", true)).toBe(
      false
    );
    expect(projectDropChanges(["r1", "s1", "q1"], byLetter, ["r", "q"], "q", "r", false)).toBe(
      false
    );
  });

  it("is false for a drop in place", () => {
    expect(projectDropChanges(["r1", "q1"], byLetter, ["r", "q"], "r", "r", true)).toBe(false);
    expect(projectDropChanges(["r1", "q1"], byLetter, ["r", "q"], "r", "q", true)).toBe(false);
  });
});

describe("newSessionChoices", () => {
  it("offers both tools when both can start", () => {
    expect(newSessionChoices({ claude: { ok: true }, opencode: { ok: true } })).toEqual([
      { backend: "claude", label: "New Claude Code session", disabled: false },
      { backend: "opencode", label: "New OpenCode session", disabled: false },
    ]);
  });

  it("names the project for a one-session row's menu", () => {
    expect(
      newSessionChoices({ claude: { ok: true }, opencode: { ok: true } }, "billing-api").map(
        (c) => c.label
      )
    ).toEqual(["New Claude Code session in billing-api", "New OpenCode session in billing-api"]);
  });

  it("disables a tool that can't start, with the reason, and one not checked yet", () => {
    const [claude, opencode] = newSessionChoices({
      claude: null,
      opencode: { ok: false, reason: "missing" },
    });
    expect(claude).toEqual({
      backend: "claude",
      label: "New Claude Code session",
      disabled: true,
      detail: "Checking for Claude Code…",
    });
    expect(opencode.disabled).toBe(true);
    expect(opencode.detail).toBe("OpenCode isn't installed.");
    const [, old] = newSessionChoices({
      claude: { ok: true },
      opencode: { ok: false, reason: "outdated", version: "1.9.0" },
    });
    expect(old.detail).toMatch(/^OpenCode 1\.9\.0 is too old for Multi-Code\. Upgrade with: /);
  });
});

describe("fold all others, unfold all", () => {
  const fold: FoldState = {
    folded: ["/work/a", "/work/gone"],
    stoppedShown: ["/work/b"],
    stoppedProjectsOpen: false,
  };

  it("folds every other project with a header and unfolds this one", () => {
    expect(foldAllOthers(fold, ["/work/a", SHOP, "/work/c"], "/work/a")).toEqual({
      ...fold,
      folded: [SHOP, "/work/c"],
    });
  });

  it("unfolds every header and opens Stopped projects, the stopped lines as they were", () => {
    expect(unfoldAll(fold)).toEqual({
      folded: [],
      stoppedShown: ["/work/b"],
      stoppedProjectsOpen: true,
    });
  });
});

describe("projectNameSplitter", () => {
  const names = [
    "acme-corp-admin-notifications",
    "acme-corp-admin-users",
    "acme-corp-api-payments",
    "multi-tool",
    "shop-frontend",
  ];
  const split = projectNameSplitter(names);

  it("splits at the longest start another project shares, so the parts that differ stay", () => {
    expect(split("acme-corp-admin-notifications")).toEqual({
      shared: "acme-corp-admin-",
      own: "notifications",
    });
    expect(split("acme-corp-admin-users")).toEqual({ shared: "acme-corp-admin-", own: "users" });
    expect(split("acme-corp-api-payments")).toEqual({ shared: "acme-corp-", own: "api-payments" });
  });

  it("leaves a name whole when no other project starts the same", () => {
    expect(split("multi-tool")).toEqual({ shared: "", own: "multi-tool" });
    expect(split("shop-frontend")).toEqual({ shared: "", own: "shop-frontend" });
  });

  it("never makes a whole name the shared part", () => {
    const twins = projectNameSplitter(["shop-", "shop-api"]);
    expect(twins("shop-")).toEqual({ shared: "", own: "shop-" });
    expect(twins("shop-api")).toEqual({ shared: "shop-", own: "api" });
  });
});

describe("worktreeTag and soloProjectLine in a worktree", () => {
  const wt = {
    name: "auth fix",
    cwd: "/w/shop/.claude/worktrees/auth",
    projectCwd: "/w/shop",
  };

  it("names the worktree's folder for a session in one", () => {
    expect(worktreeTag(wt, "auth fix")).toBe("auth");
    expect(worktreeTag({ cwd: "/w/shop-fix", projectCwd: "/w/shop" }, "x")).toBe("shop-fix");
    // Never renamed, under a header: the row reads its first message.
    expect(worktreeTag(wt, "fix the login")).toBe("auth");
  });

  it("is null outside a worktree, and empty (the mark alone) when the row reads that folder's name", () => {
    expect(worktreeTag({ cwd: "/w/shop" }, "shop")).toBeNull();
    expect(worktreeTag(wt, "auth")).toBe("");
  });

  it("gives a one-session row its main project's name", () => {
    expect(soloProjectLine(wt)).toBe("shop");
  });
});
