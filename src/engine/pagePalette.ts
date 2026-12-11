/**
 * Collects the colors a page already uses, so the color picker can offer them:
 *  - tokens: CSS custom properties that hold a color (e.g. --brand, --color-red-500,
 *    or shadcn-style "222 47% 11%" channel values used as hsl(var(--x)))
 *  - used:   the colors most often found in text, backgrounds and borders
 * Everything is read locally from the DOM and same-origin stylesheets.
 */

import { parseColorDom, toHex6, isHslChannelTriple, cssVarName, type RGBA } from '@/lib/color';
import { readAuthored } from './styleReader';
import { getTrackedValue } from './changeTracker';

export interface Swatch {
  /** CSS value to apply, e.g. '#1a2b3c' or 'var(--brand)'. */
  value: string;
  hex: string;     // '#rrggbb'
  opacity: number; // 0–100
  /** Token name for variables, e.g. '--brand'. */
  name?: string;
}

const MAX_TOKENS = 40;
const MAX_USED = 16;
const MAX_ELEMENTS = 2000;
const CACHE_MS = 5000;

let cache: { at: number; tokens: Swatch[]; used: Swatch[] } | null = null;

function toSwatch(c: RGBA, value: string, name?: string): Swatch {
  return { value, hex: toHex6(c), opacity: Math.round(c.a * 100), name };
}

/** Walk every same-origin style rule, including ones nested in @layer/@media. */
function forEachStyleRule(fn: (rule: CSSStyleRule) => void) {
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) fn(rule);
      if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try { walk(sheet.cssRules); } catch { /* cross-origin sheet */ }
  }
}

function collectTokens(): Swatch[] {
  const names = new Set<string>();
  forEachStyleRule(rule => {
    if (!/(^|,)\s*(:root|html|:host)\b/.test(rule.selectorText)) return;
    for (let i = 0; i < rule.style.length; i++) {
      const prop = rule.style[i];
      if (prop.startsWith('--')) names.add(prop);
    }
  });

  const rootStyle = getComputedStyle(document.documentElement);
  const out: Swatch[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (/^--tw-/.test(name)) continue; // Tailwind internals, not design tokens
    const raw = rootStyle.getPropertyValue(name).trim();
    if (!raw) continue;
    let c: RGBA | null = null;
    let value = `var(${name})`;
    if (isHslChannelTriple(raw)) {
      c = parseColorDom(`hsl(${raw})`);
      value = `hsl(var(${name}))`;
    } else if (/^(#|rgb|hsl|oklch|oklab|lab|lch|color\()/i.test(raw)) {
      c = parseColorDom(raw);
    }
    if (!c) continue;
    const key = `${toHex6(c)}/${c.a}/${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toSwatch(c, value, name));
    if (out.length >= MAX_TOKENS) break;
  }
  return out;
}

function collectUsed(): Swatch[] {
  const counts = new Map<string, { c: RGBA; n: number }>();
  const add = (css: string, weight = 1) => {
    if (!css || css === 'rgba(0, 0, 0, 0)' || css === 'transparent') return;
    const prev = counts.get(css);
    if (prev) { prev.n += weight; return; }
    const c = parseColorDom(css);
    if (c && c.a > 0) counts.set(css, { c, n: weight });
  };

  const all = document.body?.querySelectorAll('*') ?? [];
  const limit = Math.min(all.length, MAX_ELEMENTS);
  for (let i = 0; i < limit; i++) {
    const el = all[i];
    if (el.tagName === 'REDLYNE-PANEL' || el.closest('redlyne-panel')) continue;
    const s = getComputedStyle(el);
    if (el.childElementCount === 0 && el.textContent?.trim()) add(s.color);
    add(s.backgroundColor, 2);
    if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none') add(s.borderTopColor);
  }

  const byHex = new Map<string, Swatch & { n: number }>();
  for (const { c, n } of counts.values()) {
    const sw = toSwatch(c, '');
    const key = `${sw.hex}/${sw.opacity}`;
    const prev = byHex.get(key);
    if (prev) prev.n += n;
    else byHex.set(key, { ...sw, value: sw.opacity < 100 ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` : sw.hex, n });
  }
  return [...byHex.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_USED)
    .map(({ n: _n, ...sw }) => sw);
}

/** Tokens and used colors for the current page (cached for a few seconds). */
export function getPagePalette(): { tokens: Swatch[]; used: Swatch[] } {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  let tokens: Swatch[] = [], used: Swatch[] = [];
  try { tokens = collectTokens(); } catch { /* ignore */ }
  try { used = collectUsed(); } catch { /* ignore */ }
  cache = { at: Date.now(), tokens, used };
  return cache;
}

/**
 * The token a color property is using, if it's a CSS variable: the value the
 * user applied in Redlyne if any, otherwise the value authored in the page CSS.
 */
export function colorTokenFor(el: Element, property: string): string | null {
  const tracked = getTrackedValue(el, property);
  if (tracked !== undefined) return cssVarName(tracked);
  return cssVarName(readWinningAuthored(el, property));
}

/**
 * Authored value most likely to apply: inline style, else the last matching
 * rule (later rules win at equal specificity; on Tailwind sites utilities come
 * after the preflight reset, which readAuthored's first match would return).
 * Not a full cascade: specificity and !important are ignored.
 */
function readWinningAuthored(el: Element, property: string): string | null {
  const inline = (el as HTMLElement).style?.getPropertyValue(property).trim();
  if (inline) return inline;
  let last: string | null = null;
  forEachStyleRule(rule => {
    const val = rule.style.getPropertyValue(property).trim();
    if (!val) return;
    try { if (el.matches(rule.selectorText)) last = val; } catch { /* bad selector */ }
  });
  return last ?? readAuthored(el, property);
}
