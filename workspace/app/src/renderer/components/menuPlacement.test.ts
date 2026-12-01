import { describe, expect, it } from "vitest";
import { MENU_MARGIN, placeMenu } from "./menuPlacement";

// The dev window's size, and a header menu's (five items, two with a reason line).
const WINDOW = { width: 1200, height: 800 };
const MENU = { width: 200, height: 150 };

describe("placeMenu", () => {
  it("opens at the pointer when it fits", () => {
    expect(placeMenu({ x: 60, y: 300 }, MENU, WINDOW)).toEqual({ left: 60, top: 300 });
  });

  it("opens upward from the pointer near the bottom edge", () => {
    // A header near the bottom of an 800px window.
    expect(placeMenu({ x: 60, y: 720 }, MENU, WINDOW)).toEqual({ left: 60, top: 570 });
  });

  it("opens upward from the button's top, not from under it", () => {
    // The "+" menu sits under its header (y), and flips above the header (flipY).
    expect(placeMenu({ x: 160, y: 761, flipY: 739 }, MENU, WINDOW)).toEqual({
      left: 160,
      top: 589,
    });
  });

  it("fits exactly against the bottom margin without flipping", () => {
    const y = WINDOW.height - MENU_MARGIN - MENU.height;
    expect(placeMenu({ x: 60, y }, MENU, WINDOW).top).toBe(y);
    expect(placeMenu({ x: 60, y: y + 1 }, MENU, WINDOW).top).toBe(y + 1 - MENU.height);
  });

  it("shifts left past the right edge", () => {
    expect(placeMenu({ x: 1100, y: 300 }, MENU, WINDOW)).toEqual({
      left: WINDOW.width - MENU_MARGIN - MENU.width,
      top: 300,
    });
  });

  it("does both in a corner", () => {
    expect(placeMenu({ x: 1150, y: 790 }, MENU, WINDOW)).toEqual({
      left: 996,
      top: 640,
    });
  });

  it("stays whole against the bottom when there is no room above either", () => {
    const short = { width: 1200, height: 200 };
    expect(placeMenu({ x: 60, y: 100 }, MENU, short)).toEqual({ left: 60, top: 46 });
  });

  it("starts at the top margin when it is taller than the window", () => {
    const tall = { width: 200, height: 900 };
    expect(placeMenu({ x: 60, y: 300 }, tall, WINDOW)).toEqual({ left: 60, top: MENU_MARGIN });
  });

  it("never goes past the left or top edge", () => {
    const wide = { width: 1300, height: 100 };
    expect(placeMenu({ x: 10, y: 10 }, wide, WINDOW).left).toBe(MENU_MARGIN);
    expect(placeMenu({ x: -20, y: -5 }, MENU, WINDOW)).toEqual({
      left: MENU_MARGIN,
      top: MENU_MARGIN,
    });
  });
});
