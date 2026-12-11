// The sidebar's drag, as a gap that follows the pointer (PRD v1.7, B4): where the gap
// goes, how the list is drawn meanwhile, and what is sent when the builder lets go.

import { describe, expect, it } from "vitest";
import { dropIntent, inPreviewOrder, slotMove } from "./contactOrder";

describe("slotMove", () => {
  const order = ["1", "2", "3", "4"];

  it("swaps with a row below once the pointer is past its middle", () => {
    // "2" dragged over "3", which spans 100 to 140.
    expect(slotMove(order, "2", "3", 119, 120)).toBe(order);
    expect(slotMove(order, "2", "3", 121, 120)).toEqual(["1", "3", "2", "4"]);
  });

  it("swaps with a row above once the pointer is above its middle", () => {
    expect(slotMove(order, "3", "2", 81, 80)).toBe(order);
    expect(slotMove(order, "3", "2", 79, 80)).toEqual(["1", "3", "2", "4"]);
  });

  it("jumps over several rows when the pointer does", () => {
    expect(slotMove(order, "4", "1", 10, 20)).toEqual(["4", "1", "2", "3"]);
    expect(slotMove(order, "1", "4", 150, 140)).toEqual(["2", "3", "4", "1"]);
  });

  // The mock's case: 3 dragged between 1 and 2.
  it("lands 3 between 1 and 2", () => {
    expect(slotMove(order, "3", "2", 50, 60)).toEqual(["1", "3", "2", "4"]);
  });

  it("stays put over itself or over something outside the drag's scope", () => {
    expect(slotMove(order, "2", "2", 0, 100)).toBe(order);
    expect(slotMove(order, "2", "other", 0, 100)).toBe(order);
    expect(slotMove(order, "gone", "2", 0, 100)).toBe(order);
  });
});

describe("inPreviewOrder", () => {
  const key = (s: { id: string }) => s.id;
  const rows = ["a", "b", "x", "c"].map((id) => ({ id }));

  it("puts the scope's items in the preview's order, in the places they hold", () => {
    // "x" is outside the drag's scope (another state, say) and keeps its place.
    expect(inPreviewOrder(rows, key, ["c", "a", "b"]).map(key)).toEqual(["c", "a", "x", "b"]);
  });

  it("is the list as it is with no preview", () => {
    expect(inPreviewOrder(rows, key, null)).toBe(rows);
  });

  it("copes with the list changing during the drag", () => {
    // "b" left the list, "n" arrived: "n" is outside the preview and keeps its place.
    const now = ["a", "n", "c"].map((id) => ({ id }));
    expect(inPreviewOrder(now, key, ["c", "b", "a"]).map(key)).toEqual(["c", "n", "a"]);
  });
});

describe("dropIntent", () => {
  const start = ["1", "2", "3", "4"];

  it("is nothing when the gap is back where it started", () => {
    expect(dropIntent(start, [...start], "3", start)).toBeNull();
  });

  it("is before the next one, or after the last one at the end", () => {
    expect(dropIntent(start, ["1", "3", "2", "4"], "3", start)).toEqual({
      targetKey: "2",
      placeBefore: true,
    });
    expect(dropIntent(start, ["2", "3", "4", "1"], "1", start)).toEqual({
      targetKey: "4",
      placeBefore: false,
    });
  });

  it("is nothing for a key that isn't there", () => {
    expect(dropIntent(start, ["2", "1", "3", "4"], "9", start)).toBeNull();
    // The dragged one itself left the scope during the drag.
    expect(dropIntent(start, ["2", "1", "3", "4"], "1", ["2", "3", "4"])).toBeNull();
  });

  // The review's case: A dragged just above B, and B's last session stopped during the
  // drag, so B went to Stopped projects. A lands against what is still there.
  it("lands against what is still in the scope", () => {
    const projects = ["A", "C", "B", "D"];
    const gap = ["C", "A", "B", "D"];
    expect(dropIntent(projects, gap, "A", ["A", "C", "D"])).toEqual({
      targetKey: "D",
      placeBefore: true,
    });
    // With the gap back in its place among what is left, nothing is sent.
    expect(dropIntent(projects, ["A", "B", "C", "D"], "A", ["A", "C", "D"])).toBeNull();
  });
});
