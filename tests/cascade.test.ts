import { describe, it, expect } from 'vitest';
import {
  splitSelectorList,
  specificity,
  shorthandsFor,
  wins,
  classFromSelector,
  unescapeIdent,
  type Declaration,
} from '@/engine/cascade';
import { isNoOp } from '@/engine/noOp';

describe('splitSelectorList', () => {
  it('splits at top-level commas only', () => {
    expect(splitSelectorList('a, .b > c,#d')).toEqual(['a', '.b > c', '#d']);
    expect(splitSelectorList(':is(a, b), [title="x,y"], c')).toEqual([':is(a, b)', '[title="x,y"]', 'c']);
  });
  it('keeps escaped commas in Tailwind class names', () => {
    expect(splitSelectorList('.grid-cols-\\[1fr\\,2fr\\], p')).toEqual(['.grid-cols-\\[1fr\\,2fr\\]', 'p']);
  });
});

describe('specificity', () => {
  it('counts ids, classes and types', () => {
    expect(specificity('button')).toEqual([0, 0, 1]);
    expect(specificity('.bg-red-500')).toEqual([0, 1, 0]);
    expect(specificity('#app .card > h2:hover')).toEqual([1, 2, 1]);
    expect(specificity('a[href^="http"]::after')).toEqual([0, 1, 2]);
    expect(specificity('*')).toEqual([0, 0, 0]);
  });
  it('handles legacy pseudo-elements', () => {
    expect(specificity('p:before')).toEqual([0, 0, 2]);
  });
  it('handles :is/:not/:has/:where', () => {
    expect(specificity(':where(#a, .b) p')).toEqual([0, 0, 1]);
    expect(specificity(':is(#a, .b) p')).toEqual([1, 0, 1]);
    expect(specificity('a:not(.x, .y.z)')).toEqual([0, 2, 1]);
    expect(specificity('div:has(> img)')).toEqual([0, 0, 2]);
  });
  it('treats escaped Tailwind classes as one class', () => {
    expect(specificity('.hover\\:bg-red-500:hover')).toEqual([0, 2, 0]);
    expect(specificity('.p-\\[12px\\]')).toEqual([0, 1, 0]);
    expect(specificity('.md\\:w-1\\/2')).toEqual([0, 1, 0]);
    expect(specificity('.grid-cols-\\[1fr\\2c 2fr\\]')).toEqual([0, 1, 0]);
  });
});

describe('shorthandsFor', () => {
  it('lists shorthands that can set a longhand', () => {
    expect(shorthandsFor('padding-top')).toEqual(['padding']);
    expect(shorthandsFor('border-top-color')).toEqual(['border-top', 'border-color', 'border']);
    expect(shorthandsFor('border-top-left-radius')).toEqual(['border-radius']);
    expect(shorthandsFor('border-radius')).toEqual([]);
    expect(shorthandsFor('row-gap')).toEqual(['row', 'gap']);
    expect(shorthandsFor('color')).toEqual([]);
  });
});

describe('wins', () => {
  const d = (over: Partial<Declaration>): Declaration => ({
    value: 'x', important: false, inline: false, layer: Infinity, specificity: [0, 0, 0], order: 0, selector: '', ...over,
  });

  it('class beats type selector regardless of order (Tailwind preflight vs utility)', () => {
    const preflight = d({ specificity: [0, 0, 1], order: 0, layer: 0 });
    const utility = d({ specificity: [0, 1, 0], order: 5, layer: 0 });
    expect(wins(utility, preflight)).toBe(true);
    expect(wins(preflight, utility)).toBe(false);
  });
  it('later rule wins at equal specificity', () => {
    expect(wins(d({ order: 2 }), d({ order: 1 }))).toBe(true);
  });
  it('inline beats rules; !important beats inline', () => {
    expect(wins(d({ inline: true }), d({ specificity: [1, 0, 0] }))).toBe(true);
    expect(wins(d({ important: true }), d({ inline: true }))).toBe(true);
  });
  it('later layers and unlayered win for normal declarations', () => {
    expect(wins(d({ layer: 3 }), d({ layer: 1, specificity: [1, 0, 0] }))).toBe(true);
    expect(wins(d({ layer: Infinity }), d({ layer: 3, specificity: [1, 0, 0] }))).toBe(true);
  });
  it('earlier layers win for !important', () => {
    expect(wins(d({ important: true, layer: 1 }), d({ important: true, layer: 3 }))).toBe(true);
    expect(wins(d({ important: true, layer: 1 }), d({ important: true, layer: Infinity }))).toBe(true);
  });
});

describe('isNoOp', () => {
  const before = (authored: string | null, computed: string) => ({ authored, computed, token: null });

  it('drops a change that renders the same', () => {
    expect(isNoOp(before(null, '0px'), '0px', '0px')).toBe(true);
    expect(isNoOp(before('#EF4444', 'rgb(239, 68, 68)'), '#ef4444', 'rgb(239, 68, 68)')).toBe(true);
    expect(isNoOp(before('1rem', '16px'), '16px', '16px')).toBe(true);
  });
  it('keeps a change that renders differently', () => {
    expect(isNoOp(before('1rem', '16px'), '20px', '20px')).toBe(false);
  });
  it('keeps a swap between a literal and a token even if it looks the same', () => {
    expect(isNoOp(before('#fff', 'rgb(255, 255, 255)'), 'var(--white)', 'rgb(255, 255, 255)')).toBe(false);
    expect(isNoOp(before('var(--white)', 'rgb(255, 255, 255)'), '#fff', 'rgb(255, 255, 255)')).toBe(false);
    expect(isNoOp(before(null, 'rgb(255, 255, 255)'), 'var(--white)', 'rgb(255, 255, 255)')).toBe(false);
  });
  it('treats Tailwind v3 color plumbing as a literal, not a token', () => {
    expect(isNoOp(before('rgb(239 68 68 / var(--tw-bg-opacity, 1))', 'rgb(239, 68, 68)'), '#ef4444', 'rgb(239, 68, 68)')).toBe(true);
  });
  it('drops re-applying the same token', () => {
    expect(isNoOp(before('var(--brand)', 'rgb(1, 2, 3)'), 'var(--brand)', 'rgb(1, 2, 3)')).toBe(true);
  });
});

describe('classFromSelector', () => {
  const classes = ['flex', 'bg-red-500', 'hover:bg-red-600', 'md:p-4', '2xl:mt-2', 'w-1/2', 'p-0.5', 'grid-cols-[1fr,2fr]'];
  it('finds the element class a rule comes from', () => {
    expect(classFromSelector('.bg-red-500', classes)).toBe('bg-red-500');
    expect(classFromSelector('.md\\:p-4', classes)).toBe('md:p-4');
    expect(classFromSelector('.\\32xl\\:mt-2', classes)).toBe('2xl:mt-2');
    expect(classFromSelector('.w-1\\/2', classes)).toBe('w-1/2');
    expect(classFromSelector('.p-0\\.5', classes)).toBe('p-0.5');
    expect(classFromSelector('.grid-cols-\\[1fr\\2c 2fr\\]', classes)).toBe('grid-cols-[1fr,2fr]');
    expect(classFromSelector('.hover\\:bg-red-600:hover', classes)).toBe('hover:bg-red-600');
    expect(classFromSelector('.dark .dark\\:bg-red-500', ['dark:bg-red-500'])).toBe('dark:bg-red-500');
  });
  it('gives null when the class is not the element’s own or is ambiguous', () => {
    expect(classFromSelector('.card > p', ['text-sm'])).toBeNull();
    expect(classFromSelector('button', classes)).toBeNull();
    expect(classFromSelector('.flex.bg-red-500', classes)).toBeNull();
    expect(classFromSelector('', classes)).toBeNull();
  });
});

describe('unescapeIdent', () => {
  it('undoes CSS escapes', () => {
    expect(unescapeIdent('hover\\:bg-red-500')).toBe('hover:bg-red-500');
    expect(unescapeIdent('\\32xl')).toBe('2xl');
    expect(unescapeIdent('\\31 0')).toBe('10');
  });
});
