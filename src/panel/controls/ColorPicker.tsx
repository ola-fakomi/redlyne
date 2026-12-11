/**
 * Figma-style HSB color picker.
 * Canvas (sat × bri) + hue slider + opacity slider
 * + [eyedropper] [HEX|RGB|HSL] [value] [opacity %] [copy]
 * + swatches: recent colors, page tokens (CSS variables), colors used on the page.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { PipetteLinearIcon, CopyLinearIcon, CheckReadLinearIcon } from '@solar-icons/react';
import {
  parseColor, rgbToHsv, hsvToRgb, toHex6, withOpacity, formatChannels, formatCss,
  type ColorFormat, type RGBA,
} from '@/lib/color';
import { getPagePalette, type Swatch } from '@/engine/pagePalette';
import { cn } from '@/lib/utils';

// ── Shared picker state (lives for the page session, never written to the page) ─

let preferredFormat: ColorFormat = 'hex';
const recents: Swatch[] = [];
const MAX_RECENTS = 12;

function pushRecent(sw: Swatch) {
  const i = recents.findIndex(r => r.value === sw.value);
  if (i >= 0) recents.splice(i, 1);
  recents.unshift(sw);
  if (recents.length > MAX_RECENTS) recents.length = MAX_RECENTS;
}

const FORMATS: ColorFormat[] = ['hex', 'rgb', 'hsl'];

const CHECKER = 'conic-gradient(#ccc 90deg, #fff 90deg 180deg, #ccc 180deg 270deg, #fff 270deg) 0 0 / 8px 8px';

const eyeDropperSupported = typeof window !== 'undefined' && 'EyeDropper' in window;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Step for arrow keys: 1, or 10 with Shift. */
function keyStep(e: React.KeyboardEvent) { return e.shiftKey ? 10 : 1; }

// ── Pointer drag helper ───────────────────────────────────────────────────────

function useDrag(onMove: (fx: number, fy: number) => void, onEnd: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const update = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };
  return {
    ref,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        ref.current!.focus();
        ref.current!.setPointerCapture(e.pointerId);
        update(e);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (ref.current!.hasPointerCapture(e.pointerId)) update(e);
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (!ref.current!.hasPointerCapture(e.pointerId)) return;
        ref.current!.releasePointerCapture(e.pointerId);
        onEnd();
      },
    },
  };
}

// ── Slider ────────────────────────────────────────────────────────────────────

function Slider({ label, value, max, valueText, onChange, onEnd, track, thumb }: {
  label: string;
  value: number;
  max: number;
  valueText: string;
  onChange: (v: number) => void;
  onEnd: () => void;
  track: React.CSSProperties;
  thumb: string;
}) {
  const { ref, handlers } = useDrag(fx => onChange(fx * max), onEnd);

  function onKeyDown(e: React.KeyboardEvent) {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + keyStep(e);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - keyStep(e);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    onChange(clamp(next, 0, max));
  }

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={valueText}
      onKeyDown={onKeyDown}
      onKeyUp={e => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') onEnd(); }}
      className="relative h-3 rounded-full cursor-crosshair select-none outline-none focus-visible:ring-1 focus-visible:ring-panel-blue"
      style={{ ...track, touchAction: 'none' }}
      {...handlers}
    >
      <div
        className="absolute rounded-full border-2 border-white shadow pointer-events-none"
        style={{ width: 12, height: 12, left: `${(value / max) * 100}%`, top: '50%', transform: 'translate(-50%,-50%)', background: thumb, boxSizing: 'border-box' }}
      />
    </div>
  );
}

// ── Swatch grid ───────────────────────────────────────────────────────────────

function SwatchRow({ title, swatches, current, onPick }: {
  title: string;
  swatches: Swatch[];
  current: { hex: string; opacity: number };
  onPick: (sw: Swatch) => void;
}) {
  if (swatches.length === 0) return null;
  return (
    <div className="space-y-1">
      <span className="text-[10px] text-panel-text-label block">{title}</span>
      <div className="flex flex-wrap gap-1 max-h-[50px] overflow-y-auto">
        {swatches.map(sw => {
          const hexLabel = sw.hex.slice(1).toUpperCase() + (sw.opacity < 100 ? ` · ${sw.opacity}%` : '');
          const label = sw.name ? `${sw.name} · ${hexLabel}` : hexLabel;
          const selected = sw.hex === current.hex && sw.opacity === current.opacity;
          return (
            <button
              key={`${title}-${sw.value}-${sw.name ?? ''}`}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => onPick(sw)}
              className={cn(
                'relative shrink-0 rounded-sm border border-black/20 overflow-hidden outline-none focus-visible:ring-1 focus-visible:ring-panel-blue',
                selected && 'ring-1 ring-panel-blue ring-offset-1 ring-offset-panel-bg',
              )}
              style={{ width: 14, height: 14, background: CHECKER }}
            >
              <span className="absolute inset-0" style={{ background: withOpacity(sw.hex, sw.opacity) }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main picker ───────────────────────────────────────────────────────────────

interface ColorPickerProps {
  hex: string;      // '#rrggbb'
  opacity: number;  // 0–100
  /** `css` is the exact value to write: '#rrggbb[aa]', or 'var(--x)' when a token swatch was picked. */
  onChange: (hex: string, opacity: number, css: string) => void;
  /** Show recent / token / page color swatches (default true). */
  showSwatches?: boolean;
}

export function ColorPicker({ hex, opacity, onChange, showSwatches = true }: ColorPickerProps) {
  const initial = parseColor(hex) ?? { r: 0, g: 0, b: 0, a: 1 };
  const [hsv, setHsv] = useState(() => rgbToHsv(initial));
  const [opa, setOpa] = useState(opacity);
  const [format, setFormatState] = useState<ColorFormat>(preferredFormat);
  const [draft, setDraft] = useState<string | null>(null);      // value field while editing
  const [opaDraft, setOpaDraft] = useState<string | null>(null); // opacity field while editing
  const [copied, setCopied] = useState(false);
  const [palette, setPalette] = useState<{ tokens: Swatch[]; used: Swatch[] }>({ tokens: [], used: [] });
  const [, bump] = useState(0);
  const lastSent = useRef<string>(`${hex.toLowerCase()}/${opacity}`);

  // Re-sync from props only when they changed from outside (not an echo of our
  // own onChange). Keep hue for greys and saturation for black, which have none.
  useEffect(() => {
    const key = `${hex.toLowerCase()}/${opacity}`;
    if (key === lastSent.current) return;
    lastSent.current = key;
    const c = parseColor(hex);
    if (c) {
      const next = rgbToHsv(c);
      setHsv(prev => ({
        h: next.s === 0 || next.v === 0 ? prev.h : next.h,
        s: next.v === 0 ? prev.s : next.s,
        v: next.v,
      }));
    }
    setOpa(opacity);
  }, [hex, opacity]);

  useEffect(() => {
    if (!showSwatches) return;
    const t = setTimeout(() => setPalette(getPagePalette()), 0);
    return () => clearTimeout(t);
  }, [showSwatches]);

  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const curHex = toHex6(rgb);
  const hueHex = toHex6(hsvToRgb(hsv.h, 100, 100));
  const current: RGBA = { ...rgb, a: opa / 100 };

  const emit = useCallback((nextHex: string, nextOpa: number, css?: string) => {
    lastSent.current = `${nextHex}/${nextOpa}`;
    onChange(nextHex, nextOpa, css ?? withOpacity(nextHex, nextOpa));
  }, [onChange]);

  function setFromHsv(next: { h: number; s: number; v: number }, nextOpa = opa) {
    setHsv(next);
    setOpa(nextOpa);
    emit(toHex6(hsvToRgb(next.h, next.s, next.v)), nextOpa);
  }

  /** Apply a parsed color, keeping hue for greys. */
  function setFromRgba(c: RGBA, nextOpa: number, css?: string) {
    const next = rgbToHsv(c);
    const h = next.s === 0 || next.v === 0 ? hsv.h : next.h;
    setHsv({ h, s: next.v === 0 ? hsv.s : next.s, v: next.v });
    setOpa(nextOpa);
    emit(toHex6(c), nextOpa, css);
  }

  /** Remember the color the user settled on (end of a drag, commit of a field). */
  function remember(hexValue = curHex, opaValue = opa, css?: string, name?: string) {
    pushRecent({ value: css ?? withOpacity(hexValue, opaValue), hex: hexValue, opacity: opaValue, name });
    bump(n => n + 1);
  }

  function setFormat(f: ColorFormat) {
    preferredFormat = f;
    setFormatState(f);
    setDraft(null);
  }

  // ── Canvas ──────────────────────────────────────────────────────────────────

  const canvas = useDrag(
    (fx, fy) => setFromHsv({ h: hsv.h, s: fx * 100, v: (1 - fy) * 100 }),
    () => remember(),
  );

  function onCanvasKey(e: React.KeyboardEvent) {
    const step = keyStep(e);
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    setFromHsv({ h: hsv.h, s: clamp(hsv.s + d[0], 0, 100), v: clamp(hsv.v + d[1], 0, 100) });
  }

  // ── Eyedropper ──────────────────────────────────────────────────────────────

  async function pickFromScreen() {
    if (!eyeDropperSupported) return;
    try {
      const result = await new (window as any).EyeDropper().open();
      const c = parseColor(result.sRGBHex);
      if (!c) return;
      // Pixel color only: keep the current opacity, show the result as hex.
      setFormat('hex');
      setFromRgba(c, opa);
      remember(toHex6(c), opa);
    } catch {
      // Esc or click-away cancels the eyedropper; nothing to do.
    }
  }

  // ── Value field ─────────────────────────────────────────────────────────────

  const formatted = formatChannels(current, format);

  /** Parse what the user typed or pasted (any format) and apply it. */
  function applyText(text: string, commit: boolean): boolean {
    const c = parseColor(text, format);
    if (!c) return false;
    const isPartialHex = format === 'hex' && /^#?[0-9a-f]{3,4}$/i.test(text.trim());
    if (!commit && isPartialHex) return true; // wait: "fff" may become "ffffff"
    const nextOpa = c.a < 1 ? Math.round(c.a * 100) : opa;
    setFromRgba(c, nextOpa);
    if (commit) remember(toHex6(c), nextOpa);
    return true;
  }

  function commitDraft() {
    if (draft !== null && draft !== formatted) applyText(draft, true);
    setDraft(null);
  }

  // ── Opacity field ───────────────────────────────────────────────────────────

  function commitOpacity() {
    if (opaDraft !== null) {
      const v = parseFloat(opaDraft);
      if (!isNaN(v)) {
        const av = Math.round(clamp(v, 0, 100));
        setFromHsv(hsv, av);
        remember(curHex, av);
      }
    }
    setOpaDraft(null);
  }

  // ── Copy ────────────────────────────────────────────────────────────────────

  async function copyValue(e: React.MouseEvent<HTMLButtonElement>) {
    const text = formatCss(current, format);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const root = e.currentTarget.getRootNode() as ShadowRoot | Document;
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
      (root instanceof Document ? root.body : root).appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  function pickSwatch(sw: Swatch) {
    const c = parseColor(sw.hex)!;
    setFromRgba(c, sw.opacity, sw.value || undefined);
    remember(sw.hex, sw.opacity, sw.value || undefined, sw.name);
  }

  const boxCls = 'flex items-center h-[22px] rounded-md border border-panel-border bg-panel-input-bg';
  const iconBtnCls = `${boxCls} justify-center w-[22px] shrink-0 text-panel-text-label hover:text-panel-text-primary hover:bg-panel-row-hover disabled:opacity-40 disabled:hover:bg-panel-input-bg disabled:hover:text-panel-text-label outline-none focus-visible:ring-1 focus-visible:ring-panel-blue`;

  return (
    <div className="select-none space-y-2">
      {/* HSB canvas */}
      <div
        ref={canvas.ref}
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuetext={`Saturation ${Math.round(hsv.s)}%, brightness ${Math.round(hsv.v)}%`}
        onKeyDown={onCanvasKey}
        onKeyUp={e => { if (e.key.startsWith('Arrow')) remember(); }}
        className="relative w-full cursor-crosshair rounded outline-none focus-visible:ring-1 focus-visible:ring-panel-blue"
        style={{ height: 120, touchAction: 'none' }}
        {...canvas.handlers}
      >
        <div className="absolute inset-0 rounded" style={{ background: `linear-gradient(to right, #fff, ${hueHex})` }} />
        <div className="absolute inset-0 rounded" style={{ background: 'linear-gradient(to bottom, transparent, #000)' }} />
        <div
          className="absolute rounded-full border-2 border-white shadow pointer-events-none"
          style={{ width: 12, height: 12, left: `${hsv.s}%`, top: `${100 - hsv.v}%`, transform: 'translate(-50%,-50%)', background: curHex }}
        />
      </div>

      {/* Hue slider */}
      <Slider
        label="Hue"
        value={hsv.h}
        max={360}
        valueText={`${Math.round(hsv.h)} degrees`}
        track={{ background: 'linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)' }}
        thumb={hueHex}
        onChange={h => setFromHsv({ ...hsv, h })}
        onEnd={() => remember()}
      />

      {/* Opacity slider — checkerboard base + color-to-transparent gradient */}
      <Slider
        label="Opacity"
        value={opa}
        max={100}
        valueText={`${Math.round(opa)}%`}
        track={{ background: `linear-gradient(to right, transparent, ${curHex}), ${CHECKER}` }}
        thumb={curHex}
        onChange={v => setFromHsv(hsv, Math.round(v))}
        onEnd={() => remember()}
      />

      {/* [eyedropper] [format] [value] [opacity] [copy] */}
      <div className="flex items-center gap-1 pt-0.5">
        <button
          type="button"
          onClick={pickFromScreen}
          disabled={!eyeDropperSupported}
          title={eyeDropperSupported
            ? 'Pick a color from the screen'
            : 'The eyedropper needs Chrome or Edge on an https:// or localhost page'}
          aria-label="Pick a color from the screen"
          className={iconBtnCls}
        >
          <PipetteLinearIcon size={12} />
        </button>

        <button
          type="button"
          onClick={() => setFormat(FORMATS[(FORMATS.indexOf(format) + 1) % FORMATS.length])}
          title="Switch color format (HEX, RGB, HSL)"
          aria-label={`Color format: ${format.toUpperCase()}. Click to switch`}
          className={`${boxCls} justify-center px-1 w-[34px] shrink-0 hover:bg-panel-row-hover outline-none focus-visible:ring-1 focus-visible:ring-panel-blue`}
        >
          <span className="text-[9px] text-panel-text-secondary tracking-wide font-medium">{format.toUpperCase()}</span>
        </button>

        <div className={`${boxCls} px-1.5 flex-1 min-w-0`}>
          <input
            type="text"
            aria-label={`Color value (${format.toUpperCase()})`}
            spellCheck={false}
            value={draft ?? formatted}
            onFocus={e => { setDraft(formatted); e.currentTarget.select(); }}
            onChange={e => { setDraft(e.target.value); applyText(e.target.value, false); }}
            onBlur={commitDraft}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') { setDraft(null); e.nativeEvent.stopPropagation(); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()); }
            }}
            className={cn(
              'w-full min-w-0 bg-transparent text-[11px] text-panel-text-primary focus:outline-none',
              format === 'hex' && 'uppercase',
            )}
          />
        </div>

        <div className={`${boxCls} px-1.5 w-[42px] shrink-0 gap-0.5`}>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Opacity percent"
            value={opaDraft ?? String(Math.round(opa))}
            onFocus={e => { setOpaDraft(String(Math.round(opa))); e.currentTarget.select(); }}
            onChange={e => {
              const v = e.target.value.replace(/[^\d.]/g, '');
              setOpaDraft(v);
              const n = parseFloat(v);
              if (!isNaN(n) && n >= 0 && n <= 100) setFromHsv(hsv, Math.round(n));
            }}
            onBlur={commitOpacity}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            className="flex-1 min-w-0 bg-transparent text-[11px] text-panel-text-primary focus:outline-none text-right"
          />
          <span className="text-[10px] text-panel-text-label">%</span>
        </div>

        <button
          type="button"
          onClick={copyValue}
          title={`Copy ${formatCss(current, format)}`}
          aria-label="Copy color value"
          className={iconBtnCls}
        >
          {copied ? <CheckReadLinearIcon size={12} /> : <CopyLinearIcon size={12} />}
        </button>
      </div>

      {/* Swatches */}
      {showSwatches && (
        <div className="space-y-1.5 pt-0.5">
          <SwatchRow title="Recent" swatches={recents} current={{ hex: curHex, opacity: opa }} onPick={pickSwatch} />
          <SwatchRow title="Tokens" swatches={palette.tokens} current={{ hex: curHex, opacity: opa }} onPick={pickSwatch} />
          <SwatchRow title="Page colors" swatches={palette.used} current={{ hex: curHex, opacity: opa }} onPick={pickSwatch} />
        </div>
      )}
    </div>
  );
}
