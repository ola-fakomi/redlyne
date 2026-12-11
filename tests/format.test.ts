import { describe, it, expect } from 'vitest';
import { hexColors, fromValue, toValue } from '@/prompt/format';
import { type ChangeRecord } from '@/schema';

const change = (before: Partial<ChangeRecord['before']>, after = '#10b981'): ChangeRecord => ({
  change_id: 'ch_1', kind: 'style', property: 'background-color', group: 'fill',
  before: { authored: null, computed: 'rgb(0, 0, 0)', token: null, ...before },
  after: { value: after, computed: after, token: null },
  breakpoint: { applies: 'all', active_media: [] }, dynamic_content: false, copied: false, description: '',
});

describe('hexColors', () => {
  it('turns every rgb/hsl color into hex', () => {
    expect(hexColors('rgb(239, 68, 68)')).toBe('#ef4444');
    expect(hexColors('rgba(16, 185, 129, 0.4)')).toBe('#10b98166');
    expect(hexColors('hsl(0 100% 50%)')).toBe('#ff0000');
    expect(hexColors('rgba(0, 0, 0, 0)')).toBe('transparent');
    expect(hexColors('0 4px 6px rgba(0, 0, 0, 0.1)')).toBe('0 4px 6px #0000001a');
    expect(hexColors('linear-gradient(90deg, rgb(255, 0, 0) 0%, rgb(0, 0, 255) 100%)'))
      .toBe('linear-gradient(90deg, #ff0000 0%, #0000ff 100%)');
  });
  it('leaves values without color functions and var() colors alone', () => {
    expect(hexColors('#D9D9D9')).toBe('#d9d9d9');
    expect(hexColors('16px')).toBe('16px');
    expect(hexColors('var(--brand)')).toBe('var(--brand)');
    expect(hexColors('rgb(var(--x) / 1)')).toBe('rgb(var(--x) / 1)');
  });
});

describe('fromValue / toValue', () => {
  it('names the class first, with the value in hex', () => {
    expect(fromValue(change({ authored: 'rgb(239 68 68 / var(--tw-bg-opacity, 1))', computed: 'rgb(239, 68, 68)', class: 'bg-red-500' })))
      .toBe('bg-red-500 (#ef4444)');
    expect(fromValue(change({ authored: '0.75rem', computed: '12px', class: 'py-3' }))).toBe('py-3 (0.75rem)');
  });
  it('uses the authored value when there is no class', () => {
    expect(fromValue(change({ authored: 'var(--brand)', computed: 'rgb(255, 0, 0)' }))).toBe('var(--brand)');
    expect(fromValue(change({ authored: 'rgb(239, 68, 68)', computed: 'rgb(239, 68, 68)' }))).toBe('#ef4444');
  });
  it('falls back to the computed value, in hex', () => {
    expect(fromValue(change({ authored: null, computed: 'rgba(0, 0, 0, 0)' }))).toBe('transparent');
  });
  it('writes the new value in hex', () => {
    expect(toValue(change({}, 'rgba(16, 185, 129, 0.4)'))).toBe('#10b98166');
    expect(toValue(change({}, 'var(--brand)'))).toBe('var(--brand)');
  });
});
