// How wide the sidebar may be. The builder drags its right edge (App) between these;
// main keeps the width in settings.json and checks it again when reading it back.

export const SIDEBAR_MIN_WIDTH = 180;
export const SIDEBAR_MAX_WIDTH = 480;
export const SIDEBAR_DEFAULT_WIDTH = 240;

/**
 * `value` as a sidebar width: a finite number, rounded to a whole pixel and held
 * between the two limits. Null for anything else (a string, NaN, a missing field),
 * so the caller decides between the default and a refusal.
 */
export function sidebarWidthOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(value)));
}
