import { describe, expect, it } from "vitest";
import {
  LETTERS_IN_ORDER_MAX,
  ageText,
  filterFolders,
  readQuery,
  type FolderLike,
} from "./folderFilter";
import { sharedPrefixLengths } from "../../shared/projectGroups";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 2, 9, 0);
const folder = (name: string, daysAgo = 30): FolderLike => ({ name, changedAt: NOW - daysAgo * DAY });

// The work folder of the approved mock (.omt/probes/t3-ideas/project-search.html):
// 21 admin repos and 6 API repos under one long shared prefix, 3 portal repos, and
// a mix of others, 8 of them with the same "acme-corp-" start.
const ADMIN = [
  "portal", "users", "roles", "audit", "billing", "reports", "dashboard", "notifications",
  "settings", "onboarding", "search", "exports", "imports", "permissions", "workflows",
  "forms", "documents", "payments", "analytics", "support", "config",
].map((n) => `acme-corp-admin-${n}`);
const API = ["gateway", "auth", "members", "claims", "payments", "events"].map((n) => `acme-corp-api-${n}`);
const PORTAL = ["web", "mobile", "shared"].map((n) => `acme-corp-portal-${n}`);
const OTHER = [
  "infra-terraform", "infra-github-actions", "design-system", "data-pipeline",
  "data-warehouse-dbt", "shared-eslint-config", "shared-tsconfig", "docs-site",
  "release-tools", "lambda-utils", "member-sync-job", "claims-batch-processor",
  "pdf-renderer", "email-templates", "feature-flags", "load-tests", "e2e-playwright",
  "security-scans", "api-contracts", "mock-server", "ops-runbooks", "cost-reports",
  "sso-poc", "search-indexer", "monitoring-dashboards", "k8s-manifests",
  "secrets-rotation", "status-page", "changelog-bot", "qa-fixtures", "storybook", "icons",
  "i18n-strings", "analytics-events", "webhooks-relay", "batch-scheduler",
  "audit-exporter", "notifications-worker", "acme-corp-member-portal-v2",
  "acme-corp-claims-portal", "acme-corp-employer-portal", "acme-corp-internal-tools",
  "acme-corp-scripts", "acme-corp-docs", "acme-corp-terraform-modules",
  "acme-corp-data-lake", "acme-corp-mobile-app", "playground",
];
// Spread over the last few months, the same way on every run.
const WORK = [...ADMIN, ...API, ...PORTAL, ...OTHER].map((name, i) => folder(name, (i * 37) % 120));

const names = (items: Array<{ entry: FolderLike }>) => items.map((i) => i.entry.name);
const marked = (name: string, marks: Array<[number, number]>) =>
  marks.map(([a, b]) => name.slice(a, b)).join("|");

describe("sharedPrefixLengths", () => {
  it("greys the longest prefix ending in - that 5 or more names share", () => {
    const lengths = sharedPrefixLengths(WORK.map((f) => f.name));
    expect(lengths.get("acme-corp-admin-reports")).toBe("acme-corp-admin-".length);
    expect(lengths.get("acme-corp-api-payments")).toBe("acme-corp-api-".length);
    // Shared by all 38 "acme-corp-" names, but no longer prefix is.
    expect(lengths.get("acme-corp-docs")).toBe("acme-corp-".length);
    // Only 3 portal repos: they grey just the common start.
    expect(lengths.get("acme-corp-portal-web")).toBe("acme-corp-".length);
    expect(lengths.get("cost-reports")).toBe(0);
    expect(lengths.get("playground")).toBe(0);
  });

  it("needs 5 names to share a prefix", () => {
    const four = ["foo-a", "foo-b", "foo-c", "foo-d", "bar"];
    expect([...sharedPrefixLengths(four).values()]).toEqual([0, 0, 0, 0, 0]);
    const five = [...four, "foo-e"];
    expect(sharedPrefixLengths(five).get("foo-a")).toBe(4);
    expect(sharedPrefixLengths(five).get("foo-e")).toBe(4);
    expect(sharedPrefixLengths(five).get("bar")).toBe(0);
  });

  it("never greys a whole name", () => {
    const lengths = sharedPrefixLengths(["abc-", "abc-1", "abc-2", "abc-3", "abc-4"]);
    expect(lengths.get("abc-")).toBe(0);
    expect(lengths.get("abc-1")).toBe(4);
    // A name that is exactly a longer shared prefix falls back to a shorter one.
    const admin = sharedPrefixLengths([...ADMIN, "acme-corp-admin-"]);
    expect(admin.get("acme-corp-admin-")).toBe("acme-corp-".length);
    expect(admin.get("acme-corp-admin-roles")).toBe("acme-corp-admin-".length);
  });
});

describe("filterFolders", () => {
  it("lists everything most recently changed first with nothing typed", () => {
    const entries = [folder("old", 9), folder("new", 0), folder("b-mid", 3), folder("a-mid", 3)];
    for (const filter of ["", "   "]) {
      const result = filterFolders(entries, filter);
      expect(names(result.items)).toEqual(["new", "a-mid", "b-mid", "old"]);
      expect(result.items.every((i) => i.marks.length === 0)).toBe(true);
      expect(result.lettersInOrder).toBe(false);
    }
  });

  it("gives the grey prefix with nothing typed too", () => {
    const row = filterFolders(WORK, "").items.find((i) => i.entry.name === "acme-corp-api-auth");
    expect(row?.prefixLength).toBe("acme-corp-api-".length);
  });

  it("puts a match right after the grey prefix first, then a word start, then anywhere", () => {
    // Recency alone would put them in the opposite order.
    const entries = [
      ...WORK.filter((f) => f.name !== "acme-corp-admin-reports" && f.name !== "cost-reports"),
      folder("acme-corp-admin-reports", 90),
      folder("cost-reports", 2),
      folder("legacy-reports", 5),
      folder("sql-prep", 0),
    ];
    const result = filterFolders(entries, "rep");
    expect(names(result.items)).toEqual([
      "acme-corp-admin-reports",
      "cost-reports",
      "legacy-reports",
      "sql-prep",
    ]);
    expect(result.items[0].marks).toEqual([[16, 19]]);
    expect(result.items[0].prefixLength).toBe(16);
    expect(result.lettersInOrder).toBe(false);
  });

  it("breaks a tie in rank by the most recent change, then by name", () => {
    const entries = [folder("x-tool", 4), folder("y-tool", 1), folder("b-tool", 1), folder("tool-kit", 9)];
    expect(names(filterFolders(entries, "tool").items)).toEqual(["tool-kit", "b-tool", "y-tool", "x-tool"]);
  });

  it("counts _, . and a space as word starts", () => {
    const entries = [folder("ztool", 0), folder("x_tool", 3), folder("y.tool", 2), folder("my tool", 1)];
    expect(names(filterFolders(entries, "tool").items)).toEqual(["my tool", "y.tool", "x_tool", "ztool"]);
  });

  it("ignores case, and marks the name as written", () => {
    const entries = [folder("Acme-Reports"), folder("other")];
    const result = filterFolders(entries, "REP");
    expect(names(result.items)).toEqual(["Acme-Reports"]);
    expect(marked("Acme-Reports", result.items[0].marks)).toBe("Rep");
  });

  it("folds each letter the same in a name as typed, whatever is next to it", () => {
    // On the whole name toLowerCase makes the final Σ a ς, but a typed Σ a σ.
    for (const filter of ["Σ", "σ", "ΟΣ", "οσ-t"]) {
      const result = filterFolders([folder("ΟΣ-tools"), folder("other")], filter);
      expect(names(result.items)).toEqual(["ΟΣ-tools"]);
      expect(result.lettersInOrder).toBe(false);
    }
    expect(filterFolders([folder("ΟΣ-tools")], "Σ").items[0].marks).toEqual([[1, 2]]);
  });

  it("finds a final ς with a typed Σ or σ, and a σ with a typed ς", () => {
    for (const filter of ["Σ", "σ", "ς", "ΜΈΣ", "μές"]) {
      const result = filterFolders([folder("δοκιμές"), folder("other")], filter);
      expect(names(result.items)).toEqual(["δοκιμές"]);
      expect(result.lettersInOrder).toBe(false);
    }
    // One code unit each, so the mark is on the ς itself.
    expect(marked("δοκιμές", filterFolders([folder("δοκιμές")], "Σ").items[0].marks)).toBe("ς");
    expect(names(filterFolders([folder("σύνολο")], "ς").items)).toEqual(["σύνολο"]);
  });

  it("keeps marks on the real letters when one would grow in lower case", () => {
    // "İ" lower-cases to two code units; folded alone it is left as it is.
    const result = filterFolders([folder("İstanbul-notes")], "notes");
    expect(result.items[0].marks).toEqual([[9, 14]]);
    expect(marked("İstanbul-notes", result.items[0].marks)).toBe("notes");
  });

  it("needs every word, in any order, and ignores the spaces around them", () => {
    for (const filter of ["api pay", "pay api", "  api   pay  "]) {
      const result = filterFolders(WORK, filter);
      expect(names(result.items)).toEqual(["acme-corp-api-payments"]);
      expect(result.items[0].marks).toEqual([[10, 13], [14, 17]]);
    }
    expect(filterFolders(WORK, "api pay zzz").items).toEqual([]);
  });

  it("prefers a hit after the grey prefix over one inside it", () => {
    const entries = [...ADMIN.map((n) => folder(n, 1)), folder("acme-corp-admin-corpus", 50)];
    const result = filterFolders(entries, "corp");
    expect(result.items[0].entry.name).toBe("acme-corp-admin-corpus");
    expect(result.items[0].marks).toEqual([[16, 20]]);
    // The others hold it only in the shared prefix: a word start there.
    expect(result.items[1].marks).toEqual([[5, 9]]);
  });

  it("joins overlapping and touching marks", () => {
    const entries = [folder("acme-corp-admin-reports")];
    // "rep" is 16-19 and "port" 18-22.
    expect(filterFolders(entries, "rep port").items[0].marks).toEqual([[16, 22]]);
    // "rep" ends where "orts" starts.
    expect(filterFolders(entries, "orts rep").items[0].marks).toEqual([[16, 23]]);
    // The same word twice is one mark.
    expect(filterFolders(entries, "rep rep").items[0].marks).toEqual([[16, 19]]);
  });

  it("finds letters in order only when no name holds the text", () => {
    const result = filterFolders(WORK, "admntf");
    expect(result.lettersInOrder).toBe(true);
    expect(names(result.items)).toEqual(["acme-corp-admin-notifications"]);
    // The tightest stretch, in "admin-notif", not from the first "a" of "acme".
    expect(result.items[0].marks[0][0]).toBe(10);
    expect(marked("acme-corp-admin-notifications", result.items[0].marks).replaceAll("|", "")).toBe("admntf");

    const plain = filterFolders([...WORK, folder("admntf-tool")], "admntf");
    expect(plain.lettersInOrder).toBe(false);
    expect(names(plain.items)).toEqual(["admntf-tool"]);
  });

  it("tries letters in order for a single word only", () => {
    const result = filterFolders(WORK, "adm ntf");
    expect(result.items).toEqual([]);
    expect(result.lettersInOrder).toBe(false);
  });

  it("orders letters-in-order matches tightest first, then most recent", () => {
    const entries = [folder("axxbxxc", 0), folder("axbxc", 1), folder("abxc", 9), folder("axbyc", 0)];
    const result = filterFolders(entries, "abc");
    expect(names(result.items)).toEqual(["abxc", "axbyc", "axbxc", "axxbxxc"]);
    expect(result.items[0].marks).toEqual([[0, 2], [3, 4]]);
  });

  it("marks the tightest stretch of letters within a name", () => {
    const result = filterFolders([folder("axxxxaxbc")], "abc");
    expect(result.items[0].marks).toEqual([[5, 6], [7, 9]]);
    // Of two equally tight stretches, the one after the grey prefix "axb-".
    const shared = ["axb-1", "axb-2", "axb-3", "axb-4", "axb-axb"].map((n) => folder(n));
    const row = filterFolders(shared, "ab").items.find((i) => i.entry.name === "axb-axb");
    expect(row?.marks).toEqual([[4, 5], [6, 7]]);
  });

  it(`keeps at most ${LETTERS_IN_ORDER_MAX} letters-in-order matches`, () => {
    const entries = Array.from({ length: 40 }, (_, i) => folder(`q${i}z`, i));
    const result = filterFolders(entries, "qz");
    expect(result.lettersInOrder).toBe(true);
    expect(result.items).toHaveLength(LETTERS_IN_ORDER_MAX);
  });

  it("returns nothing when nothing matches at all", () => {
    expect(filterFolders(WORK, "zzzq")).toEqual({ items: [], lettersInOrder: false });
  });

  it("filters 500 names within a frame", () => {
    const many = Array.from({ length: 500 }, (_, i) =>
      folder(i % 3 === 0 ? `acme-corp-admin-${OTHER[i % OTHER.length]}-${i}` : `${OTHER[i % OTHER.length]}-${i}`, i % 97)
    );
    const median = (filter: string) => {
      const times: number[] = [];
      for (let run = 0; run < 30; run++) {
        const start = performance.now();
        filterFolders(many, filter);
        times.push(performance.now() - start);
      }
      return times.sort((a, b) => a - b)[15];
    };
    // A plain match, and letters in order (nothing holds "dtpe" as typed).
    expect(filterFolders(many, "data").lettersInOrder).toBe(false);
    expect(filterFolders(many, "dtpe").lettersInOrder).toBe(true);
    // The target is 2 ms; the bound leaves room for a busy test machine.
    expect(median("data")).toBeLessThan(10);
    expect(median("dtpe")).toBeLessThan(10);
  });
});

describe("ageText", () => {
  const ago = (ms: number) => ageText(NOW - ms, NOW);

  it("says today under a day, and for a time ahead of the clock", () => {
    expect(ago(0)).toBe("today");
    expect(ago(DAY - 1)).toBe("today");
    expect(ago(-3 * DAY)).toBe("today");
  });

  it("counts whole days, then weeks from 7 days", () => {
    expect(ago(DAY)).toBe("1 d");
    expect(ago(7 * DAY - 1)).toBe("6 d");
    expect(ago(7 * DAY)).toBe("1 w");
    expect(ago(14 * DAY - 1)).toBe("1 w");
    expect(ago(14 * DAY)).toBe("2 w");
    expect(ago(60 * DAY - 1)).toBe("8 w");
  });

  it("counts months from 60 days, then years from 365", () => {
    expect(ago(60 * DAY)).toBe("2 mo");
    expect(ago(120 * DAY)).toBe("4 mo");
    expect(ago(365 * DAY - 1)).toBe("12 mo");
    expect(ago(365 * DAY)).toBe("1 y");
    expect(ago(800 * DAY)).toBe("2 y");
  });
});

describe("readQuery", () => {
  const home = "/Users/dev";
  const read = (query: string, current = "/x/repo") => readQuery(query, current, home);

  it("reads a path from home up to its last /, and filters by the rest", () => {
    expect(read("~/code/study/rust")).toEqual({ folder: "/Users/dev/code/study", filter: "rust", isPath: true });
    expect(read("~/code/")).toEqual({ folder: "/Users/dev/code", filter: "", isPath: true });
  });

  it("reads ~ and ~/ as the home folder", () => {
    expect(read("~")).toEqual({ folder: home, filter: "", isPath: true });
    expect(read("~/")).toEqual({ folder: home, filter: "", isPath: true });
  });

  it("reads a path holding a / from the current folder", () => {
    expect(read("packages/w")).toEqual({ folder: "/x/repo/packages", filter: "w", isPath: true });
    expect(read("packages/")).toEqual({ folder: "/x/repo/packages", filter: "", isPath: true });
    expect(read("src/a", "/")).toEqual({ folder: "/src", filter: "a", isPath: true });
  });

  it("reads an absolute path", () => {
    expect(read("/usr/lo")).toEqual({ folder: "/usr", filter: "lo", isPath: true });
    expect(read("/usr/")).toEqual({ folder: "/usr", filter: "", isPath: true });
    expect(read("/")).toEqual({ folder: "/", filter: "", isPath: true });
    expect(read("/v")).toEqual({ folder: "/", filter: "v", isPath: true });
  });

  it("resolves . and .., and doubled slashes, never above /", () => {
    expect(read("../sibling/a")).toEqual({ folder: "/x/sibling", filter: "a", isPath: true });
    expect(read("./src/")).toEqual({ folder: "/x/repo/src", filter: "", isPath: true });
    expect(read("../../../../")).toEqual({ folder: "/", filter: "", isPath: true });
    expect(read("//a//b/c")).toEqual({ folder: "/a/b", filter: "c", isPath: true });
    expect(read("~/code/../notes/")).toEqual({ folder: "/Users/dev/notes", filter: "", isPath: true });
  });

  it("ignores spaces around a pasted path, and keeps words in its filter", () => {
    expect(read("  ~/code/study/rust \n")).toEqual({ folder: "/Users/dev/code/study", filter: "rust", isPath: true });
    expect(read("~/code/work/api pay")).toEqual({ folder: "/Users/dev/code/work", filter: "api pay", isPath: true });
  });

  it("reads only ~ and ~/ as home: ~name is plain text", () => {
    expect(read("~sa")).toEqual({ folder: "/x/repo", filter: "~sa", isPath: false });
    expect(read("~sam/code/x")).toEqual({ folder: "/x/repo/~sam/code", filter: "x", isPath: true });
  });

  it("filters the current folder with anything else", () => {
    expect(read("port")).toEqual({ folder: "/x/repo", filter: "port", isPath: false });
    expect(read("api pay")).toEqual({ folder: "/x/repo", filter: "api pay", isPath: false });
    expect(read("")).toEqual({ folder: "/x/repo", filter: "", isPath: false });
  });
});
