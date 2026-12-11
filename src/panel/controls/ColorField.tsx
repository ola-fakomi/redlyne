/**
 * Figma-style color row: [swatch | HEX | 100 | %]  [eye]  [−]
 * Clicking the swatch opens an inline HSB color picker.
 * The eye and minus buttons only appear when their handlers are passed.
 */

import React, { useState } from 'react';
import { EyeLinearIcon, EyeOffLinearIcon, MinusLinearIcon } from '@solar-icons/react';
import { cn } from '@/lib/utils';
import { parseColorDom, colorToHex, colorOpacity, toHex6, withOpacity } from '@/lib/color';
import { ColorPicker } from './ColorPicker';

const CHECKER = 'repeating-conic-gradient(#666 0% 25%, #444 0% 50%) 0 0 / 8px 8px';

interface ColorFieldProps {
  /** Current CSS color (usually a computed rgb()/rgba() value). */
  value: string;
  original?: string;
  disabled?: boolean;
  /** Accessible name, e.g. "Text color". */
  label?: string;
  /** CSS variable the value comes from, shown instead of the hex. */
  tokenName?: string | null;
  hidden?: boolean;
  onToggleHidden?: () => void;
  /** Receives the exact CSS value to write ('#rrggbb[aa]' or 'var(--token)'). */
  onChange: (value: string) => void;
  onRemove?: () => void;
}

export function ColorField({
  value, original, disabled, label = 'Color', tokenName, hidden, onToggleHidden, onChange, onRemove,
}: ColorFieldProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const [opaDraft, setOpaDraft] = useState<string | null>(null);

  const hex = colorToHex(value);
  const opacity = colorOpacity(value);
  const isChanged = original !== undefined && value !== original;
  const hexLabel = hex.slice(1).toUpperCase();

  /** Accept a hex, or any pasted CSS color (rgb(), hsl(), named…). */
  function commitHex(text: string) {
    const c = parseColorDom(text.trim());
    if (c) onChange(withOpacity(toHex6(c), c.a < 1 ? Math.round(c.a * 100) : opacity));
  }

  function commitOpacity(text: string) {
    const n = parseFloat(text);
    if (isNaN(n)) return; // keep the current value
    onChange(withOpacity(hex, Math.round(Math.min(100, Math.max(0, n)))));
  }

  return (
    <div>
      <div className="flex items-center gap-1">
        {/* Main field: swatch + hex + opacity */}
        <div className={cn(
          'flex items-center gap-1.5 flex-1 min-w-0 h-[22px] px-1.5 rounded-md border bg-panel-input-bg',
          isChanged ? 'border-panel-blue' : 'border-panel-border',
          (disabled || hidden) && 'opacity-50',
        )}>
          {/* Swatch — toggles picker */}
          <button
            onClick={() => !disabled && setPickerOpen(o => !o)}
            disabled={disabled}
            aria-label={`Edit ${label.toLowerCase()}`}
            aria-expanded={pickerOpen}
            className="relative shrink-0 rounded-sm border border-black/20 overflow-hidden outline-none focus:ring-1 focus:ring-panel-blue"
            style={{ width: 14, height: 14, background: CHECKER }}
          >
            <span className="absolute inset-0" style={{ background: value }} />
          </button>

          {/* Hex text, or the token name until the field is focused */}
          <input
            type="text"
            aria-label={`${label} hex`}
            spellCheck={false}
            value={hexDraft ?? (tokenName ?? hexLabel)}
            title={tokenName ? `${tokenName} · ${hexLabel}` : undefined}
            disabled={disabled}
            onFocus={e => { setHexDraft(hexLabel); e.currentTarget.select(); }}
            onChange={e => {
              const v = e.target.value;
              setHexDraft(v);
              // Live update once a full 6-digit hex is typed; anything else commits on blur.
              if (/^#?[0-9a-f]{6}$/i.test(v.trim())) commitHex(v);
            }}
            onBlur={() => { if (hexDraft !== null && hexDraft !== hexLabel) commitHex(hexDraft); setHexDraft(null); }}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') { e.nativeEvent.stopPropagation(); setHexDraft(hexLabel); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()); }
            }}
            className={cn(
              'flex-1 min-w-0 bg-transparent text-[11px] font-panel text-panel-text-primary focus:outline-none',
              !tokenName || hexDraft !== null ? 'uppercase' : '',
            )}
          />

          {/* Opacity */}
          <input
            type="text"
            inputMode="numeric"
            aria-label={`${label} opacity percent`}
            value={opaDraft ?? String(opacity)}
            disabled={disabled}
            onFocus={e => { setOpaDraft(String(opacity)); e.currentTarget.select(); }}
            onChange={e => setOpaDraft(e.target.value.replace(/[^\d.]/g, ''))}
            onBlur={() => { if (opaDraft !== null) commitOpacity(opaDraft); setOpaDraft(null); }}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            className="w-6 bg-transparent text-[11px] font-panel text-panel-text-secondary text-right focus:outline-none"
          />
          <span className="text-[10px] text-panel-text-label shrink-0">%</span>
        </div>

        {/* Eye (visibility toggle) */}
        {onToggleHidden && (
          <button
            onClick={onToggleHidden}
            title={hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()} (preview only, not added to the prompt)`}
            aria-label={hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`}
            aria-pressed={hidden}
            className="flex items-center justify-center w-6 h-[22px] rounded-md border border-panel-border bg-panel-input-bg text-panel-text-label hover:text-panel-text-primary hover:bg-panel-row-hover shrink-0"
          >
            {hidden ? <EyeOffLinearIcon size={12} /> : <EyeLinearIcon size={12} />}
          </button>
        )}

        {/* Minus (remove) */}
        {onRemove && (
          <button
            onClick={onRemove}
            title="Remove"
            aria-label={`Remove ${label.toLowerCase()}`}
            className="flex items-center justify-center w-6 h-[22px] rounded-md border border-panel-border bg-panel-input-bg text-panel-text-label hover:text-red-400 hover:bg-panel-row-hover shrink-0"
          >
            <MinusLinearIcon size={10} />
          </button>
        )}
      </div>

      {/* Inline HSB picker */}
      {pickerOpen && !disabled && (
        <div className="mt-1.5 p-2 rounded-lg border border-panel-border bg-panel-bg">
          <ColorPicker hex={hex} opacity={opacity} onChange={(_h, _o, css) => onChange(css)} />
        </div>
      )}
    </div>
  );
}
