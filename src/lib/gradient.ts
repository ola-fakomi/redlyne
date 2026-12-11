/**
 * Parse, serialize and sample CSS linear/radial gradients for the fill picker.
 */

import { parseColorDom, toHex6, withOpacity } from './color';

export interface GStop {
  id: string;
  pos: number;     // 0–100
  hex: string;     // '#rrggbb'
  opacity: number; // 0–100
}

export interface Grad {
  type: 'linear' | 'radial';
  angle: number;
  stops: GStop[];
}

export function uid(): string { return Math.random().toString(36).slice(2, 9); }

export function defaultGrad(): Grad {
  return {
    type: 'linear', angle: 90, stops: [
      { id: uid(), pos: 0, hex: '#000000', opacity: 100 },
      { id: uid(), pos: 100, hex: '#ffffff', opacity: 100 },
    ],
  };
}

export function stopCss(s: GStop): string { return withOpacity(s.hex, s.opacity); }

export function gradToCss(g: Grad): string {
  const stops = [...g.stops].sort((a, b) => a.pos - b.pos).map(s => `${stopCss(s)} ${s.pos}%`).join(', ');
  return g.type === 'linear'
    ? `linear-gradient(${g.angle}deg, ${stops})`
    : `radial-gradient(circle, ${stops})`;
}

const SIDE_ANGLES: Record<string, number> = {
  'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270,
  'to top right': 45, 'to right top': 45, 'to bottom right': 135, 'to right bottom': 135,
  'to bottom left': 225, 'to left bottom': 225, 'to top left': 315, 'to left top': 315,
};

/** Angle in degrees for a linear-gradient direction token, or null if the
 *  token isn't a direction. Corner keywords use the square-box angle. */
export function parseDirection(token: string): number | null {
  const t = token.trim().toLowerCase().replace(/\s+/g, ' ');
  if (t in SIDE_ANGLES) return SIDE_ANGLES[t];
  const m = t.match(/^(-?[\d.]+)(deg|turn|rad|grad)$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const deg = m[2] === 'turn' ? v * 360 : m[2] === 'rad' ? (v * 180) / Math.PI : m[2] === 'grad' ? v * 0.9 : v;
  return Math.round(((deg % 360) + 360) % 360);
}

/** Split on top-level commas (ignoring commas inside parentheses). */
function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/** Inner text of the first linear/radial gradient in a (possibly multi-layer) value. */
function firstGradientBody(css: string): { type: 'linear' | 'radial'; body: string } | null {
  const m = css.match(/(?:repeating-)?(linear|radial)-gradient\(/i);
  if (!m || m.index === undefined) return null;
  let depth = 0;
  const start = m.index + m[0].length;
  for (let i = start - 1; i < css.length; i++) {
    if (css[i] === '(') depth++;
    else if (css[i] === ')' && --depth === 0) {
      return { type: m[1].toLowerCase() as 'linear' | 'radial', body: css.slice(start, i) };
    }
  }
  return null;
}

const COLOR_HEAD = /^((?:rgba?|hsla?)\([^)]*\)|#[0-9a-f]+|[a-z]+)\s*(.*)$/i;

export function parseGrad(css: string): Grad {
  const found = firstGradientBody(css);
  if (!found) return defaultGrad();

  const parts = splitTopLevel(found.body);
  let angle = 180; // CSS default direction is "to bottom"
  const raw: { hex: string; opacity: number; pos: number | null }[] = [];

  parts.forEach((p, i) => {
    if (i === 0 && found.type === 'linear') {
      const dir = parseDirection(p);
      if (dir !== null) { angle = dir; return; }
    }
    const m = p.match(COLOR_HEAD);
    if (!m) return;
    const c = parseColorDom(m[1]);
    if (!c) return; // e.g. "circle at center" for radial gradients
    const posTok = m[2].split(/\s+/)[0];
    const pos = posTok && /^-?[\d.]+%$/.test(posTok) ? parseFloat(posTok) : null;
    raw.push({ hex: toHex6(c), opacity: Math.round(c.a * 100), pos });
  });

  if (raw.length < 2) return defaultGrad();
  const stops: GStop[] = raw.map((s, i) => ({
    id: uid(),
    hex: s.hex,
    opacity: s.opacity,
    pos: Math.round(s.pos ?? (i / (raw.length - 1)) * 100),
  }));
  return { type: found.type, angle, stops };
}

/** Color of the gradient at `pos` (0–100), interpolated between the
 *  neighbouring stops. Used so a new stop doesn't change how the bar looks. */
export function colorAt(stops: GStop[], pos: number): { hex: string; opacity: number } {
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  if (sorted.length === 0) return { hex: '#808080', opacity: 100 };
  if (pos <= sorted[0].pos) return { hex: sorted[0].hex, opacity: sorted[0].opacity };
  const last = sorted[sorted.length - 1];
  if (pos >= last.pos) return { hex: last.hex, opacity: last.opacity };
  const i = sorted.findIndex(s => s.pos >= pos);
  const a = sorted[i - 1], b = sorted[i];
  const t = b.pos === a.pos ? 0 : (pos - a.pos) / (b.pos - a.pos);
  const ca = parseColorDom(a.hex)!, cb = parseColorDom(b.hex)!;
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    hex: toHex6({ r: mix(ca.r, cb.r), g: mix(ca.g, cb.g), b: mix(ca.b, cb.b) }),
    opacity: Math.round(mix(a.opacity, b.opacity)),
  };
}
