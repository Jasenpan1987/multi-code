// A list row's project label and context figure (mobile-v2 PRD, Story 2 rev.
// 2026-12-16), as the Mac sends them.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RemoteInstance } from "../../shared/remote-protocol";
import { Row } from "./ListScreen";

const base: RemoteInstance = {
  id: "i1",
  name: "登录页改版",
  cwd: "/Users/example/code/work/acme-corp-shop-web",
  backend: "claude",
  status: "running",
  state: "needs-you",
  preview: "Bash: pnpm test:e2e",
};

const html = (instance: RemoteInstance) => renderToStaticMarkup(<Row instance={instance} />);

describe("a list row", () => {
  it("labels its project in the project's colours, before the line", () => {
    const out = html({
      ...base,
      project: { name: "acme-corp-shop-web", short: "shop-web", bar: "#e2c65b", text: "#2b2410" },
    });
    expect(out).toContain(
      '<span class="proj" style="background:#e2c65b;color:#2b2410" title="acme-corp-shop-web">shop-web</span>'
    );
    expect(out.indexOf('class="proj"')).toBeLessThan(out.indexOf('class="prev"'));
  });

  it("marks a worktree's project with ⑂", () => {
    const out = html({ ...base, project: { name: "shop", short: "shop", worktree: true, bar: "#fff", text: "#000" } });
    expect(out).toContain(">shop ⑂</span>");
  });

  it("keeps the label on a row with nothing to say", () => {
    const out = html({ ...base, preview: undefined, project: { name: "shop", short: "shop", bar: "#fff", text: "#000" } });
    expect(out).toContain('class="proj"');
    expect(out).not.toContain('class="prev"');
  });

  it("shows the context figure before the age, coloured and bold as the sidebar's", () => {
    const out = html({ ...base, since: Date.now() - 60_000, context: { label: "92%", hue: 5.4, high: true } });
    expect(out).toContain('<span class="ctx high" data-fill="" style="--fill-hue:5.4">92%</span>');
    expect(out.indexOf('class="ctx')).toBeLessThan(out.indexOf('class="time"'));
  });

  it("leaves a figure with no known window uncoloured", () => {
    expect(html({ ...base, context: { label: "275k" } })).toContain('<span class="ctx">275k</span>');
  });

  it("is as before from a Mac that sends neither", () => {
    const out = html(base);
    expect(out).not.toContain('class="proj"');
    expect(out).not.toContain('class="ctx');
  });
});
