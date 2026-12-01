import { describe, expect, it } from "vitest";
import { EMPTY_FOLD, type FoldState } from "../../shared/projectGroups";
import {
  NEW_SESSION,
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
