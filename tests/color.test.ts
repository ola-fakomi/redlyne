import { describe, it, expect } from 'vitest';
import {
  parseColor, rgbToHsv, hsvToRgb, rgbToHsl, hslToRgb, toHex6, withOpacity,
  formatChannels, formatCss, colorToHex, colorOpacity, isTransparent, cssVarName,
  isHslChannelTriple,
} from '@/lib/color';
import { parseGrad, gradToCss, colorAt, parseDirection } from '@/lib/gradient';

describe('parseColor', () => {
  it('reads hex in every length, with or without #', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('f00')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('#1a2b3c')).toEqual({ r: 26, g: 43, b: 60, a: 1 });
    expect(parseColor('#1a2b3c80')).toEqual({ r: 26, g: 43, b: 60, a: 0.502 });
    expect(parseColor('#f008')?.a).toBeCloseTo(0.533, 2);
  });

  it('rejects hex of the wrong length', () => {
    expect(parseColor('#12345')).toBeNull();
    expect(parseColor('#ggg')).toBeNull();
  });

  it('reads rgb() and rgba() in comma and space syntax', () => {
    expect(parseColor('rgb(26, 43, 60)')).toEqual({ r: 26, g: 43, b: 60, a: 1 });
    expect(parseColor('rgba(26, 43, 60, 0.5)')).toEqual({ r: 26, g: 43, b: 60, a: 0.5 });
    expect(parseColor('rgb(26 43 60 / 50%)')).toEqual({ r: 26, g: 43, b: 60, a: 0.5 });
    expect(parseColor('rgb(100%, 0%, 0%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it('reads hsl() and hsla()', () => {
    expect(parseColor('hsl(0, 100%, 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('hsla(120 100% 25% / 0.25)')).toEqual({ r: 0, g: 128, b: 0, a: 0.25 });
    expect(parseColor('hsl(0.5turn, 100%, 50%)')).toEqual({ r: 0, g: 255, b: 255, a: 1 });
  });

  it('reads bare channel lists using the format hint', () => {
    expect(parseColor('26, 43, 60', 'rgb')).toEqual({ r: 26, g: 43, b: 60, a: 1 });
    expect(parseColor('0, 100%, 50%', 'hsl')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('0 100% 50%')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it('reads transparent and rejects junk', () => {
    expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseColor('')).toBeNull();
    expect(parseColor('not a color')).toBeNull();
    expect(parseColor('var(--brand)')).toBeNull();
  });
});

describe('conversions', () => {
  it('round-trips hsv without drift', () => {
    for (const hex of ['#1a2b3c', '#ff8800', '#808080', '#000000', '#ffffff', '#0d99ff']) {
      const c = parseColor(hex)!;
      const { h, s, v } = rgbToHsv(c);
      expect(toHex6(hsvToRgb(h, s, v))).toBe(hex);
    }
  });

  it('round-trips hsl', () => {
    for (const hex of ['#1a2b3c', '#ff8800', '#808080', '#0d99ff']) {
      const c = parseColor(hex)!;
      const { h, s, l } = rgbToHsl(c);
      expect(toHex6(hslToRgb(h, s, l))).toBe(hex);
    }
  });

  it('handles hue 360 like hue 0', () => {
    expect(hsvToRgb(360, 100, 100)).toEqual({ r: 255, g: 0, b: 0 });
  });
});

describe('formatting', () => {
  const c = { r: 26, g: 43, b: 60, a: 1 };
  it('formats editable channel text', () => {
    expect(formatChannels(c, 'hex')).toBe('1A2B3C');
    expect(formatChannels(c, 'rgb')).toBe('26, 43, 60');
    expect(formatChannels(c, 'hsl')).toBe('210, 40%, 17%');
  });

  it('formats full CSS, adding alpha only when needed', () => {
    expect(formatCss(c, 'hex')).toBe('#1a2b3c');
    expect(formatCss({ ...c, a: 0.5 }, 'hex')).toBe('#1a2b3c80');
    expect(formatCss({ ...c, a: 0.5 }, 'rgb')).toBe('rgba(26, 43, 60, 0.5)');
    expect(formatCss(c, 'hsl')).toBe('hsl(210, 40%, 17%)');
  });

  it('withOpacity appends an alpha pair below 100%', () => {
    expect(withOpacity('#1A2B3C', 100)).toBe('#1a2b3c');
    expect(withOpacity('#1a2b3c', 50)).toBe('#1a2b3c80');
    expect(withOpacity('#1a2b3c', 0)).toBe('#1a2b3c00');
  });
});

describe('page value helpers', () => {
  it('reads hex and opacity from computed values, keeping alpha', () => {
    expect(colorToHex('rgba(26, 43, 60, 0.5)')).toBe('#1a2b3c');
    expect(colorOpacity('rgba(26, 43, 60, 0.5)')).toBe(50);
    expect(colorOpacity('#1a2b3c80')).toBe(50);
    expect(colorOpacity('rgb(26, 43, 60)')).toBe(100);
  });

  it('detects transparent values', () => {
    expect(isTransparent('rgba(0, 0, 0, 0)')).toBe(true);
    expect(isTransparent('none')).toBe(true);
    expect(isTransparent('#fff')).toBe(false);
  });

  it('finds custom property names', () => {
    expect(cssVarName('var(--brand)')).toBe('--brand');
    expect(cssVarName('hsl(var(--primary) / 0.5)')).toBe('--primary');
    expect(cssVarName('#fff')).toBeNull();
    expect(cssVarName('rgb(255 255 255 / var(--tw-text-opacity))')).toBeNull();
    expect(cssVarName('rgb(var(--tw-x) / var(--brand-alpha))')).toBe('--brand-alpha');
    expect(isHslChannelTriple('222.2 47.4% 11.2%')).toBe(true);
    expect(isHslChannelTriple('#fff')).toBe(false);
  });
});

describe('gradients', () => {
  it('reads computed gradients from Chrome', () => {
    const g = parseGrad('linear-gradient(90deg, rgb(255, 0, 0) 0%, rgba(0, 0, 255, 0.5) 100%)');
    expect(g.type).toBe('linear');
    expect(g.angle).toBe(90);
    expect(g.stops.map(s => [s.hex, s.opacity, s.pos])).toEqual([['#ff0000', 100, 0], ['#0000ff', 50, 100]]);
  });

  it('defaults to "to bottom" (180deg) and reads side keywords', () => {
    expect(parseGrad('linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))').angle).toBe(180);
    expect(parseGrad('linear-gradient(to right, red, blue)').angle).toBe(90);
    expect(parseDirection('to top left')).toBe(315);
    expect(parseDirection('0.25turn')).toBe(90);
    expect(parseDirection('red')).toBeNull();
  });

  it('reads hsl and hex stops, and skips radial shape tokens', () => {
    const g = parseGrad('radial-gradient(circle at center, hsl(0, 100%, 50%) 10%, #00ff00 90%)');
    expect(g.type).toBe('radial');
    expect(g.stops.map(s => [s.hex, s.pos])).toEqual([['#ff0000', 10], ['#00ff00', 90]]);
  });

  it('uses only the first layer of a multi-layer background', () => {
    const g = parseGrad('linear-gradient(45deg, rgb(1, 2, 3), rgb(4, 5, 6)), url("x.png")');
    expect(g.angle).toBe(45);
    expect(g.stops).toHaveLength(2);
  });

  it('round-trips through CSS', () => {
    const css = 'linear-gradient(45deg, #ff0000 0%, #0000ff80 100%)';
    expect(gradToCss(parseGrad(css))).toBe(css);
  });

  it('interpolates the color at a position', () => {
    const stops = parseGrad('linear-gradient(90deg, #000000 0%, #ffffff 100%)').stops;
    expect(colorAt(stops, 50)).toEqual({ hex: '#808080', opacity: 100 });
    expect(colorAt(stops, 0).hex).toBe('#000000');
    expect(colorAt(stops, 100).hex).toBe('#ffffff');
  });
});
