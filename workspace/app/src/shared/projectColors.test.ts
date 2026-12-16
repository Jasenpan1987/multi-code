// Each project's colour on its header and rows (projectColors.ts): readable, never
// close to the sidebar's own background, fixed per folder.

import { describe, expect, it } from "vitest";
import {
  PALETTE_HUES,
  PROJECT_PALETTE,
  SIDEBAR_BACKGROUNDS,
  colorDistance,
  colorsByProject,
  contrast,
  headerColors,
  hueDistance,
  hueOf,
  paletteIndex,
} from "./projectColors";

// A selected row: white at 60% over the top of the sidebar, blue and green
// (global.css, `.contact-item.selected`).
const SELECTED_ROWS = ["#e8f0f9", "#eaf7ed"];
const looks = PROJECT_PALETTE.flatMap((c) => [
  { name: `${c.hue} live`, look: c.live, live: true },
  { name: `${c.hue} stopped`, look: c.dead, live: false },
]);

describe("PROJECT_PALETTE", () => {
  it("gives the name, the chevron and the count at least 4.5:1, hovered or not", () => {
    for (const { name, look } of looks) {
      expect(contrast(look.text, look.bar), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(look.text, look.barHover), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the lighter shared start of a name at least 3:1", () => {
    for (const { name, look } of looks) {
      expect(contrast(look.soft, look.bar), name).toBeGreaterThanOrEqual(3);
      expect(contrast(look.soft, look.barHover), name).toBeGreaterThanOrEqual(3);
    }
  });

  it("never comes close to the sidebar's blue or green, a stopped project's paler bar included", () => {
    for (const { name, look, live } of looks) {
      for (const bg of SIDEBAR_BACKGROUNDS) {
        expect(colorDistance(look.bar, bg), `${name} on ${bg}`).toBeGreaterThanOrEqual(live ? 0.1 : 0.05);
      }
    }
    for (const hue of PALETTE_HUES) {
      for (const bg of SIDEBAR_BACKGROUNDS) expect(hueDistance(hue, hueOf(bg))).toBeGreaterThanOrEqual(40);
    }
  });

  it("draws a stripe that shows on a plain row and on the selected one", () => {
    for (const { name, look } of looks) {
      for (const bg of [...SIDEBAR_BACKGROUNDS, ...SELECTED_ROWS]) {
        expect(colorDistance(look.stripe, bg), `${name} on ${bg}`).toBeGreaterThanOrEqual(0.08);
      }
    }
  });

  it("has well-separated hues, each far from the one before it", () => {
    for (let i = 0; i < PALETTE_HUES.length; i++) {
      for (let j = i + 1; j < PALETTE_HUES.length; j++) {
        expect(hueDistance(PALETTE_HUES[i], PALETTE_HUES[j])).toBeGreaterThanOrEqual(30);
      }
      const next = PALETTE_HUES[(i + 1) % PALETTE_HUES.length];
      expect(hueDistance(PALETTE_HUES[i], next)).toBeGreaterThanOrEqual(45);
    }
    for (let i = 0; i < PROJECT_PALETTE.length; i++) {
      for (let j = i + 1; j < PROJECT_PALETTE.length; j++) {
        expect(colorDistance(PROJECT_PALETTE[i].live.bar, PROJECT_PALETTE[j].live.bar)).toBeGreaterThan(0.07);
      }
    }
  });

  it("starts with red, as six colours in hex", () => {
    expect(PALETTE_HUES).toHaveLength(6);
    expect(PALETTE_HUES[0]).toBe(25);
    for (const { look } of looks) {
      for (const color of Object.values(look)) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("headerColors", () => {
  // Folders whose own colour is the same, found by search.
  const folders = Array.from({ length: 60 }, (_, i) => `/Users/example/code/work/project-${i}`);
  const [a, b] = (() => {
    for (const x of folders) {
      const y = folders.find((f) => f !== x && paletteIndex(f) === paletteIndex(x));
      if (y) return [x, y];
    }
    throw new Error("no two folders share a colour");
  })();
  const other = folders.find((f) => paletteIndex(f) !== paletteIndex(a))!;

  it("gives a folder the same colour wherever its header is", () => {
    const own = PROJECT_PALETTE[paletteIndex(a)];
    expect(headerColors([a])[0]).toBe(own);
    expect(headerColors([other, a])[1]).toBe(own);
    expect(headerColors([other, other + "-x", a])[2]).toBe(headerColors([a])[0]);
    expect(paletteIndex(a)).toBe(paletteIndex(a));
  });

  it("gives the later of two adjacent headers with one colour the next one", () => {
    const [first, second] = headerColors([a, b]);
    expect(first).toBe(PROJECT_PALETTE[paletteIndex(a)]);
    expect(second).toBe(PROJECT_PALETTE[(paletteIndex(a) + 1) % PROJECT_PALETTE.length]);
    // Apart, each keeps its own.
    expect(headerColors([a, other, b])[2]).toBe(PROJECT_PALETTE[paletteIndex(b)]);
  });

  it("never gives two adjacent headers one colour", () => {
    const colors = headerColors(folders);
    for (let i = 1; i < colors.length; i++) expect(colors[i]).not.toBe(colors[i - 1]);
  });
});

describe("colorsByProject", () => {
  it("keys each project's colours by its folder, as headerColors gives them top to bottom", () => {
    const cwds = ["/Users/example/code/shop", "/Users/example/code/blog", "/Users/example/code/notes"];
    const byProject = colorsByProject(cwds.map((cwd) => ({ cwd })));
    expect([...byProject.keys()]).toEqual(cwds);
    expect([...byProject.values()]).toEqual(headerColors(cwds));
  });

  it("is empty for no projects", () => {
    expect(colorsByProject([]).size).toBe(0);
  });
});
