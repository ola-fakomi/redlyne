import { type ChangeRecord } from '../schema';

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
const hasVar = (v: string) => /var\(/i.test(v);

/**
 * True when the new value leaves the element as it was: it renders the same
 * and doesn't swap a literal for a token (or back), which is a real edit.
 */
export function isNoOp(before: ChangeRecord['before'], newValue: string, nowComputed: string): boolean {
  if (norm(nowComputed) !== norm(before.computed)) return false;
  if (before.authored === null) return !hasVar(newValue);
  if (norm(newValue) === norm(before.authored)) return true;
  return !hasVar(newValue) && !hasVar(before.authored);
}
