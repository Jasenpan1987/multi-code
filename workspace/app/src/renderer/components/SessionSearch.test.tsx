import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NO_MATCH, SEARCH_PLACEHOLDER, SessionSearch } from "./SessionSearch";
import type { Instance } from "../../shared/types";

// What the box draws when it opens. Its keys and clicks are checked in a dev build
// over CDP (docs/specs/session-search/kanban.md, T-1605): no DOM here.

const inst = (over: Partial<Instance> & { id: string; cwd: string }): Instance => ({
  status: "running",
  startedAt: 0,
  name: over.alias ?? over.cwd.split("/").at(-1) ?? "",
  backend: "claude",
  ...over,
});

const INSTANCES: Instance[] = [
  inst({ id: "a", cwd: "/p/web-portal", alias: "login bug", lastSelectedAt: 10 }),
  inst({ id: "b", cwd: "/p/billing-api", alias: "refunds", status: "stopped", lastSelectedAt: 30 }),
  inst({ id: "c", cwd: "/p/docs-site", alias: "theme", working: true }),
];

const draw = (selectedId: string | null, unread: Record<string, number> = {}) =>
  renderToStaticMarkup(
    <SessionSearch
      instances={INSTANCES}
      unreadCounts={new Map(Object.entries(unread))}
      selectedId={selectedId}
      colorOf={new Map()}
      onPick={() => {}}
      onClose={() => {}}
    />
  );

// The rows' ids, top to bottom.
const rowIds = (html: string) => [...html.matchAll(/class="search-row[^"]*" data-id="(\w+)"/g)].map((m) => m[1]);

describe("SessionSearch, as it opens", () => {
  it("lists waiting sessions, then recent ones, the one on screen last", () => {
    const html = draw("a", { c: 2 });
    expect(html).toContain("Waiting for you");
    expect(html).toContain("Recent");
    expect(rowIds(html)).toEqual(["c", "b", "a"]);
    expect(html).toContain("on screen");
    expect(html).toContain('class="unread-badge">2<');
  });

  it("leaves out Waiting for you when nothing waits", () => {
    const html = draw("a");
    expect(html).not.toContain("Waiting for you");
    expect(rowIds(html)).toEqual(["b", "c", "a"]);
  });

  it("highlights the first row, and marks state", () => {
    const html = draw(null);
    expect(html).toMatch(/class="search-row active[^"]*" data-id="b"/);
    expect(html).toContain(">stopped<");
    expect(html).toContain(">working<");
  });

  it("has the placeholder, the footer, and the project labels", () => {
    const html = draw(null);
    expect(html).toContain(`placeholder="${SEARCH_PLACEHOLDER}"`);
    expect(html).toContain("Sessions in the list only");
    expect(html).toContain("web-portal");
    expect(html).not.toContain(NO_MATCH);
  });
});
