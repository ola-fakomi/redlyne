/**
 * How a change's From and To values are written in the prompt and the Changes tab.
 *
 * - Every color is written as hex (#rrggbb, or #rrggbbaa when translucent).
 * - When the original value comes from one of the element's classes, From
 *   names it first: "bg-red-500 (#ef4444)", so the agent can search for it.
 * - Tailwind's generated plumbing (var(--tw-…)) is replaced by the value it
 *   resolves to.
 */

import { type ChangeRecord } from '../schema';
import { parseColor, toHex6, withOpacity } from '../lib/color';

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const COLOR_FN = /\b(?:rgba?|hsla?)\([^()]*\)/gi;

/** Write every color as lowercase hex: rgb()/rgba()/hsl()/hsla() are converted. Leaves var() colors alone. */
export function hexColors(value: string): string {
  return value.replace(HEX, h => h.toLowerCase()).replace(COLOR_FN, fn => {
    if (/var\(/i.test(fn)) return fn;
    const c = parseColor(fn);
    if (!c) return fn;
    if (c.a === 0) return 'transparent';
    return withOpacity(toHex6(c), Math.round(c.a * 100));
  });
}

/** True for values that only make sense inside Tailwind, e.g. rgb(17 24 39 / var(--tw-text-opacity, 1)). */
function isTailwindPlumbing(value: string): boolean {
  return /var\(\s*--tw-/.test(value);
}

/** The original value as written in the prompt. */
export function fromValue(c: ChangeRecord): string {
  const { authored, computed } = c.before;
  const shown = authored !== null && !isTailwindPlumbing(authored)
    ? hexColors(authored)
    : hexColors(computed);
  const cls = c.before.class;
  return cls ? `${cls} (${shown})` : shown;
}

/** The new value as written in the prompt. */
export function toValue(c: ChangeRecord): string {
  return hexColors(c.after.value);
}
