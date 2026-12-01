// Where a menu goes so that every item is inside the window. It opens at the pointer
// (or under the button that opened it); it shifts left when it would run past the
// right edge, and opens upward, above the pointer (or above the button), when it
// would run past the bottom, as a header near the bottom of the sidebar's menu would.

export interface MenuAnchor {
  /** Where its top-left corner goes when there is room. */
  x: number;
  y: number;
  /** The edge it opens upward from: the opening button's top. The pointer's y by
   *  default. */
  flipY?: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The gap kept between a menu and the window's edges. */
export const MENU_MARGIN = 4;

export function placeMenu(
  anchor: MenuAnchor,
  menu: Size,
  viewport: Size,
  margin: number = MENU_MARGIN
): { left: number; top: number } {
  let left = anchor.x;
  if (left + menu.width > viewport.width - margin) left = viewport.width - margin - menu.width;
  left = Math.max(margin, left);

  let top = anchor.y;
  if (top + menu.height > viewport.height - margin) {
    const above = (anchor.flipY ?? anchor.y) - menu.height;
    // No room above either: against the bottom edge, over the anchor, but whole.
    top = above >= margin ? above : viewport.height - margin - menu.height;
  }
  // Taller than the window: from the top; the menu scrolls (global.css).
  top = Math.max(margin, top);
  return { left, top };
}
