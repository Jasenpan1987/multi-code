// Each project's own colour on its header bar, and as a stripe on its rows (the
// builder's call, 2026-12-06).
//
// The sidebar is sidebar chrome: the same blue in the light, dark and sepia themes,
// and green under the OpenCode skin (global.css, `.sidebar`). So the palette is one
// for all of them, and a project's colour never changes with the theme, the skin, a
// drag, a start or a stop:
//
// - Six hues away from the sidebar's blue and green (red, cyan, yellow, violet,
//   orange, magenta), in an order where each is far from the one before it.
// - Each at the lightness, within a light band, where it is most vivid (OKLCH), its
//   text dark or light by WCAG contrast; a stopped project's header the same hue,
//   paler and greyer.
// - A project's colour from its folder (a hash); where it would match the header
//   above, the next colour in the palette.

/** How one header and its rows are drawn. */
export interface ProjectLook {
  bar: string;
  barHover: string;
  // The name, the chevron and the count.
  text: string;
  // The start of a name other projects share, drawn lighter.
  soft: string;
  // The stripe on the left of the project's rows and its "N stopped" line.
  stripe: string;
}

export interface ProjectColors {
  hue: number;
  live: ProjectLook;
  // A project with nothing running ("Stopped projects"): muted.
  dead: ProjectLook;
}

// The sidebar's backgrounds, top and bottom of its gradient: its blue (every theme)
// and the OpenCode skin's green (global.css).
export const SIDEBAR_BACKGROUNDS = ["#c6d9f1", "#a8c4e0", "#cbecd2", "#a8d8b4"];

// The palette's OKLCH hues, in order: red, cyan, yellow, violet, orange, magenta.
// None within 40 degrees of the sidebar's blue (about 250) or green (about 152), and
// each far from the one before it, as the next one is a clash's way out.
export const PALETTE_HUES = [25, 205, 95, 295, 60, 340];

// A live bar's OKLCH lightness band and chroma; the other parts are offsets from
// it, or fixed. A stopped project's parts are fixed, paler and greyer.
const BAR_LIGHTNESS = [0.74, 0.84];
const BAR_CHROMA = 0.13;
const LIVE = { hover: -0.035, stripe: -0.08, soft: [0.4, 0.07], text: [0.25, 0.04] };
const DEAD = { bar: [0.83, 0.075], hover: [0.8, 0.075], stripe: [0.74, 0.08], soft: [0.5, 0.045], text: [0.36, 0.03] };

type Rgb = [number, number, number];

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function fromLinear(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** An sRGB colour (0..1 each) in OKLab. */
function oklab([r, g, b]: Rgb): [number, number, number] {
  const [R, G, B] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLCH in sRGB, unclamped (a channel outside 0..1 is out of gamut). */
function fromOklch(L: number, C: number, hue: number): Rgb {
  const h = (hue * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const inGamut = (rgb: Rgb) => rgb.every((c) => c >= -0.0005 && c <= 1.0005);

/** OKLCH as a hex colour, its chroma lowered until sRGB can show it. */
function oklchHex(L: number, C: number, hue: number): string {
  let rgb = fromOklch(L, C, hue);
  for (let c = C; !inGamut(rgb) && c > 0; c -= 0.005) rgb = fromOklch(L, Math.max(0, c - 0.005), hue);
  return (
    "#" +
    rgb
      .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function hexRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = hexRgb(hex).map(toLinear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** How far apart two hex colours look (OKLab distance; 0.02 is about a just-noticeable step). */
export function colorDistance(a: string, b: string): number {
  const [p, q] = [oklab(hexRgb(a)), oklab(hexRgb(b))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** A hex colour's OKLCH hue, in degrees. */
export function hueOf(hex: string): number {
  const [, a, b] = oklab(hexRgb(hex));
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

/** Dark text of the bar's own hue, or white, whichever reads better on it. */
function textOn(bar: string, hue: number, dark: number[]): string {
  const darkText = oklchHex(dark[0], dark[1], hue);
  return contrast(darkText, bar) >= contrast("#ffffff", bar) ? darkText : "#ffffff";
}

/** The most chroma sRGB can show at this lightness and hue. */
function maxChroma(L: number, hue: number): number {
  let c = 0;
  while (c < 0.4 && inGamut(fromOklch(L, c + 0.005, hue))) c += 0.005;
  return c;
}

/** The lightness in the band where the hue is most vivid: yellow light, violet deeper. */
function vividLightness(hue: number): number {
  let best = BAR_LIGHTNESS[0];
  for (let L = BAR_LIGHTNESS[0]; L <= BAR_LIGHTNESS[1] + 1e-9; L += 0.01) {
    if (maxChroma(L, hue) > maxChroma(best, hue) + 1e-9) best = L;
  }
  return best;
}

function liveLook(hue: number): ProjectLook {
  const L = vividLightness(hue);
  const bar = oklchHex(L, BAR_CHROMA, hue);
  return {
    bar,
    barHover: oklchHex(L + LIVE.hover, BAR_CHROMA, hue),
    text: textOn(bar, hue, LIVE.text),
    soft: oklchHex(LIVE.soft[0], LIVE.soft[1], hue),
    stripe: oklchHex(L + LIVE.stripe, BAR_CHROMA + 0.01, hue),
  };
}

function deadLook(hue: number): ProjectLook {
  const bar = oklchHex(DEAD.bar[0], DEAD.bar[1], hue);
  return {
    bar,
    barHover: oklchHex(DEAD.hover[0], DEAD.hover[1], hue),
    text: textOn(bar, hue, DEAD.text),
    soft: oklchHex(DEAD.soft[0], DEAD.soft[1], hue),
    stripe: oklchHex(DEAD.stripe[0], DEAD.stripe[1], hue),
  };
}

/** The palette, in its order: each colour far from the ones before it. */
export const PROJECT_PALETTE: ProjectColors[] = PALETTE_HUES.map((hue) => ({
  hue,
  live: liveLook(hue),
  dead: deadLook(hue),
}));

/** A folder's own place in the palette: FNV-1a of its path. */
export function paletteIndex(key: string, size = PROJECT_PALETTE.length): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % size;
}

/**
 * The palette entry of each header, top to bottom: the folder's own, or the next one
 * where it would match the header above.
 */
export function headerColors(keys: string[], palette = PROJECT_PALETTE): ProjectColors[] {
  const out: ProjectColors[] = [];
  let above = -1;
  for (const key of keys) {
    let i = paletteIndex(key, palette.length);
    if (i === above) i = (i + 1) % palette.length;
    out.push(palette[i]);
    above = i;
  }
  return out;
}

/** Each project's colours, keyed by its folder: headerColors over the projects as the
 *  sidebar lists them, top to bottom (those with a running session, then "Stopped
 *  projects"). The sidebar draws its headers with these, and the phone its rows'
 *  project labels, so the two agree. */
export function colorsByProject(projects: readonly { cwd: string }[]): Map<string, ProjectColors> {
  const cwds = projects.map((p) => p.cwd);
  return new Map(headerColors(cwds).map((c, i) => [cwds[i], c]));
}
