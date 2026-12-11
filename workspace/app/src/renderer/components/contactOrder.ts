// The sidebar's drag (PRD v1.7, B4): the dragged row or project turns into a dashed
// gap in its own place, and the gap follows the pointer among what it may land
// next to (its scope: the rows of its project in its own state, or the projects of
// its section), the rest sliding aside. Only the list as drawn changes during the
// drag; letting go sends one intent, which main applies to the stored order
// (`shared/projectGroups.ts`), so the two never disagree.
//
// Keys are row ids or project folders. An order is the scope's keys, top to bottom.

/**
 * The scope's order with the dragged key moved past `overKey`, the scope item under
 * the pointer, once the pointer is beyond that item's middle (`overMid`, in the same
 * coordinates as `pointerY`): below its middle for an item lower down, above it for
 * one higher up. Short of that, or over the dragged item or anything outside the
 * scope, the same array back, so a caller can skip the update.
 *
 * Crossing the middle, not the edge, is what keeps the gap from flickering: once it
 * has swapped, the pointer sits inside the gap, and going back takes crossing the
 * other item's middle again.
 */
export function slotMove(
  order: readonly string[],
  dragKey: string,
  overKey: string,
  pointerY: number,
  overMid: number
): readonly string[] {
  const from = order.indexOf(dragKey);
  const to = order.indexOf(overKey);
  if (from === -1 || to === -1 || from === to) return order;
  const down = to > from;
  if (down ? pointerY <= overMid : pointerY >= overMid) return order;
  const next = order.filter((key) => key !== dragKey);
  next.splice(next.indexOf(overKey) + (down ? 1 : 0), 0, dragKey);
  return next;
}

/**
 * `items` as drawn during a drag: the ones in `preview` in its order, each in a place
 * one of them held, and every other item where it is. Null `preview`, the items as
 * they are. An item that arrived during the drag isn't in the preview and keeps its
 * place; one that left is skipped.
 */
export function inPreviewOrder<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  preview: readonly string[] | null
): readonly T[] {
  if (!preview) return items;
  const byKey = new Map(items.map((item) => [keyOf(item), item]));
  const queue = preview.filter((key) => byKey.has(key));
  const inScope = new Set(queue);
  let next = 0;
  return items.map((item) => (inScope.has(keyOf(item)) ? byKey.get(queue[next++])! : item));
}

/**
 * What letting go sends, as the moves main applies (moveInProject,
 * moveProjectInOrder): the dragged key before the one now after it, or after the one
 * before it when it ended last. Null when the order is the one the drag started
 * from, so nothing is sent.
 *
 * Only keys still in the scope (`scopeNow`) count: a neighbour that left it during the
 * drag (a project whose last session stopped, a row removed) is no place to land
 * against, and a move against it would land somewhere the gap never showed.
 */
export function dropIntent(
  startAll: readonly string[],
  orderAll: readonly string[],
  dragKey: string,
  scopeNow: readonly string[]
): { targetKey: string; placeBefore: boolean } | null {
  const present = new Set(scopeNow);
  const start = startAll.filter((key) => present.has(key));
  const order = orderAll.filter((key) => present.has(key));
  if (order.length === start.length && order.every((key, i) => key === start[i])) return null;
  const at = order.indexOf(dragKey);
  if (at === -1 || order.length < 2) return null;
  return at + 1 < order.length
    ? { targetKey: order[at + 1], placeBefore: true }
    : { targetKey: order[at - 1], placeBefore: false };
}
