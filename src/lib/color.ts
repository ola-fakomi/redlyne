/**
 * Shared color math and parsing for every color control in the panel.
 * Pure functions only (no DOM), except `parseColorDom`, which falls back to a
 * canvas for named colors and other syntaxes the pure parser doesn't cover.
 */

/** r, g, b in 0–255 (integers), a in 0–1. */
export interface RGBA { r: number; g: number; b: number; a: number }

export type ColorFormat = 'hex' | 'rgb' | 'hsl';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number, dp = 0) => { const f = 10 ** dp; return Math.round(n * f) / f; };

// ── Parsing ───────────────────────────────────────────────────────────────────

function parseHex(s: string): RGBA | null {
  const h = s.replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(h)) return null;
  let full: string;
  if (h.length === 3 || h.length === 4) full = h.split('').map(c => c + c).join('');
  else if (h.length === 6 || h.length === 8) full = h;
  else return null;
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? round(n(6) / 255, 3) : 1 };
}

/** Split the inside of rgb()/hsl() into channel strings, accepting both
 *  legacy comma syntax and modern space syntax with a `/ alpha` part. */
function splitChannels(inner: string): string[] {
  const [main, slashAlpha] = inner.split('/');
  const parts = main.trim().split(/[\s,]+/).filter(Boolean);
  if (slashAlpha !== undefined) parts.push(slashAlpha.trim());
  return parts;
}

function parseAlpha(s: string | undefined): number {
  if (s === undefined) return 1;
  const v = s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s);
  return isNaN(v) ? 1 : clamp(round(v, 3), 0, 1);
}

function parseRgbChannels(parts: string[]): RGBA | null {
  if (parts.length < 3 || parts.length > 4) return null;
  const ch = parts.slice(0, 3).map(p => p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p));
  if (ch.some(isNaN)) return null;
  const [r, g, b] = ch.map(v => Math.round(clamp(v, 0, 255)));
  return { r, g, b, a: parseAlpha(parts[3]) };
}

function parseHue(s: string): number {
  const v = parseFloat(s);
  if (s.endsWith('turn')) return v * 360;
  if (s.endsWith('rad')) return (v * 180) / Math.PI;
  if (s.endsWith('grad')) return v * 0.9;
  return v;
}

function parseHslChannels(parts: string[]): RGBA | null {
  if (parts.length < 3 || parts.length > 4) return null;
  const h = parseHue(parts[0]);
  const s = parseFloat(parts[1]);
  const l = parseFloat(parts[2]);
  if ([h, s, l].some(isNaN)) return null;
  return { ...hslToRgb(h, clamp(s, 0, 100), clamp(l, 0, 100)), a: parseAlpha(parts[3]) };
}

/**
 * Parse a color string. Accepts #rgb, #rgba, #rrggbb, #rrggbbaa (with or
 * without #), rgb()/rgba(), hsl()/hsla() and `transparent`.
 * `hint` lets a bare channel list like "26, 43, 60" be read as rgb or hsl.
 * Returns null when the string isn't a color this parser understands.
 */
export function parseColor(input: string, hint: ColorFormat = 'hex'): RGBA | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const fn = s.match(/^(rgba?|hsla?)\((.*)\)$/);
  if (fn) {
    const parts = splitChannels(fn[2]);
    return fn[1].startsWith('rgb') ? parseRgbChannels(parts) : parseHslChannels(parts);
  }

  if (/^#?[0-9a-f]+$/.test(s)) return parseHex(s);

  // Bare channel list, e.g. pasted "26, 43, 60" or "210 40% 17%"
  if (/^[\d.\s,%/a-z-]+$/.test(s) && /\d/.test(s)) {
    const parts = splitChannels(s);
    if (hint === 'hsl' || parts[1]?.endsWith('%')) return parseHslChannels(parts);
    return parseRgbChannels(parts);
  }
  return null;
}

let canvasCtx: CanvasRenderingContext2D | null | undefined;

/** Like parseColor, but falls back to the browser for named colors etc.
 *  Unlike the old helpers, it keeps alpha. */
export function parseColorDom(input: string, hint: ColorFormat = 'hex'): RGBA | null {
  const direct = parseColor(input, hint);
  if (direct) return direct;
  if (typeof document === 'undefined' || !input.trim()) return null;
  if (canvasCtx === undefined) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    canvasCtx = c.getContext('2d', { willReadFrequently: true });
  }
  const ctx = canvasCtx;
  if (!ctx) return null;
  // Sentinel check: an invalid color leaves fillStyle unchanged. (A real
  // #010203 never gets here: parseColor already handled hex input.)
  ctx.fillStyle = '#010203';
  ctx.fillStyle = input.trim();
  if (ctx.fillStyle === '#010203') return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: round(a / 255, 3) };
}

// ── Conversions ───────────────────────────────────────────────────────────────

/** h 0–360, s/v 0–100. Floats, not rounded, so round trips don't drift. */
export function rgbToHsv({ r, g, b }: Pick<RGBA, 'r' | 'g' | 'b'>): { h: number; s: number; v: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : (d / max) * 100, v: max * 100 };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const S = s / 100, V = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return V - V * S * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: Math.round(f(5) * 255), g: Math.round(f(3) * 255), b: Math.round(f(1) * 255) };
}

export function rgbToHsl({ r, g, b }: Pick<RGBA, 'r' | 'g' | 'b'>): { h: number; s: number; l: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const { h } = rgbToHsv({ r, g, b });
  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const S = s / 100, L = l / 100;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => {
    const k = (n + ((h % 360) + 360) % 360 / 30) % 12;
    return L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255) };
}

// ── Formatting ────────────────────────────────────────────────────────────────

const hex2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');

/** '#rrggbb' (alpha dropped). */
export function toHex6({ r, g, b }: Pick<RGBA, 'r' | 'g' | 'b'>): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

/** '#rrggbb', plus an alpha pair when opacity (0–100) is below 100. */
export function withOpacity(hex: string, opacity: number): string {
  const base = hex.slice(0, 7).toLowerCase();
  return opacity >= 100 ? base : `${base}${hex2(Math.round((clamp(opacity, 0, 100) / 100) * 255))}`;
}

/** Short, editable text for the picker's value field (no function wrapper). */
export function formatChannels(c: RGBA, format: ColorFormat): string {
  if (format === 'hex') return toHex6(c).slice(1).toUpperCase();
  if (format === 'rgb') return `${c.r}, ${c.g}, ${c.b}`;
  const { h, s, l } = rgbToHsl(c);
  return `${Math.round(h) % 360}, ${Math.round(s)}%, ${Math.round(l)}%`;
}

/** Full CSS string, ready to paste into code. */
export function formatCss(c: RGBA, format: ColorFormat): string {
  const a = round(c.a, 2);
  if (format === 'hex') return withOpacity(toHex6(c), a * 100);
  if (format === 'rgb') return a < 1 ? `rgba(${c.r}, ${c.g}, ${c.b}, ${a})` : `rgb(${c.r}, ${c.g}, ${c.b})`;
  const { h, s, l } = rgbToHsl(c);
  const body = `${Math.round(h) % 360}, ${Math.round(s)}%, ${Math.round(l)}%`;
  return a < 1 ? `hsla(${body}, ${a})` : `hsl(${body})`;
}

// ── Convenience for CSS values read from the page ────────────────────────────

/** '#rrggbb' for any CSS color; '#000000' when it can't be read. */
export function colorToHex(css: string): string {
  const c = parseColorDom(css);
  return c ? toHex6(c) : '#000000';
}

/** Opacity 0–100 for any CSS color (100 when unknown). */
export function colorOpacity(css: string): number {
  const c = parseColorDom(css);
  return c ? Math.round(c.a * 100) : 100;
}

/** True for a fully transparent color or `none`. */
export function isTransparent(css: string): boolean {
  if (!css || css === 'none') return true;
  const c = parseColorDom(css);
  return !!c && c.a === 0;
}

/** Name of the custom property when a value is `var(--name)` or wraps one,
 *  e.g. `hsl(var(--primary))` → `--primary`. Tailwind's internal variables
 *  (`--tw-text-opacity` in `rgb(255 255 255 / var(--tw-text-opacity))`) are
 *  not design tokens, so they are skipped. */
export function cssVarName(value: string | null | undefined): string | null {
  for (const m of value?.matchAll(/var\(\s*(--[\w-]+)/g) ?? []) {
    if (!m[1].startsWith('--tw-')) return m[1];
  }
  return null;
}

/** shadcn-style channel values such as "222.2 47.4% 11.2%" (used as hsl(var(--x))). */
export function isHslChannelTriple(value: string): boolean {
  return /^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%(\s*\/\s*[\d.]+%?)?$/.test(value.trim());
}
