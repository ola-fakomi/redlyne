import React, { useState, useRef } from 'react';
import { SectionHeader } from '../controls/SectionHeader';
import { EyeLinearIcon, EyeOffLinearIcon, MinusLinearIcon } from '@solar-icons/react';
import { FillPicker, FillMode } from '../controls/FillPicker';
import { usePreviewHide } from '../controls/usePreviewHide';
import { colorToHex, colorOpacity, isTransparent } from '@/lib/color';
import { colorTokenFor } from '@/engine/pagePalette';
import { cn } from '@/lib/utils';

interface Props {
  el: Element;
  get: (prop: string) => string;
  getOrig: (prop: string) => string | undefined;
  set: (prop: string, val: string, desc: string, promptVal?: string) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function detectMode(bgImage: string): FillMode {
  if (!bgImage || bgImage === 'none') return 'solid';
  if (bgImage.includes('linear-gradient') || bgImage.includes('radial-gradient')) return 'gradient';
  if (bgImage.startsWith('url(')) return 'image';
  return 'solid';
}

// Extract the URL from a CSS url("...") value
function extractCssUrl(val: string): string {
  const m = val.match(/url\(["']?([^"')]+)["']?\)/);
  return m ? m[1] : '';
}

// ── <img> source editor ───────────────────────────────────────────────────────

const OBJECT_FIT_OPTIONS = ['cover', 'contain', 'fill', 'none', 'scale-down'] as const;

function ImgSourceEditor({ el, get, getOrig, set }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [urlDraft, setUrlDraft] = useState('');

  const imgEl = el as HTMLImageElement;

  // content: url(...) CSS override is what we apply; fall back to the element's own src
  const contentVal = get('content');
  const hasOverride = contentVal && contentVal !== 'normal' && contentVal !== 'none' && contentVal.startsWith('url(');
  const previewSrc  = hasOverride ? extractCssUrl(contentVal) : (imgEl.currentSrc || imgEl.src || '');

  const objectFit    = get('object-fit') || 'fill';
  const isChanged    = getOrig('content') !== undefined;
  const fitChanged   = getOrig('object-fit') !== undefined;

  function applyNewSrc(src: string, filename?: string) {
    // Chrome supports `content: url(...)` on <img> to visually replace the source
    // via the constructable stylesheet, keeping the same change-tracking path as all other edits.
    // Pass filename as promptVal so the prompt shows the file name instead of a base64 blob.
    const promptVal = filename ? `url("${filename}")` : undefined;
    set('content', `url("${src}")`, `Replace image: ${filename ?? 'from URL'}`, promptVal);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => applyNewSrc(ev.target?.result as string, file.name);
    reader.readAsDataURL(file);
    // Reset so the same file can be re-uploaded
    e.target.value = '';
  }

  function handleUrlCommit() {
    const trimmed = urlDraft.trim();
    if (trimmed) { applyNewSrc(trimmed); setUrlDraft(''); }
  }

  return (
    <div className="space-y-2">

      {/* Thumbnail preview */}
      <div
        className="w-full rounded-md border border-panel-border overflow-hidden"
        style={{
          height: 72,
          background: 'conic-gradient(#555 90deg,#444 90deg 180deg,#555 180deg 270deg,#444 270deg) 0 0/10px 10px',
        }}
      >
        {previewSrc && (
          <img
            src={previewSrc}
            alt=""
            className="w-full h-full"
            style={{ objectFit: objectFit as React.CSSProperties['objectFit'] }}
          />
        )}
      </div>

      {/* Upload from computer */}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
      <button
        onClick={() => fileRef.current?.click()}
        className={cn(
          'w-full h-[26px] rounded-md border text-[11px] transition-colors',
          isChanged
            ? 'border-panel-blue bg-panel-changed-bg text-panel-blue'
            : 'border-panel-border bg-panel-input-bg text-panel-text-primary hover:bg-panel-row-hover',
        )}
      >
        {isChanged ? 'Replace image' : 'Upload from computer'}
      </button>

      {/* URL input */}
      <div className={cn(
        'flex items-center h-[22px] px-1.5 rounded-md border gap-1.5 bg-panel-input-bg',
        'border-panel-border focus-within:border-panel-blue',
      )}>
        <span className="text-[10px] text-panel-text-label select-none shrink-0">URL</span>
        <input
          type="text"
          value={urlDraft}
          placeholder="https://…"
          onChange={e => setUrlDraft(e.target.value)}
          onBlur={handleUrlCommit}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="flex-1 min-w-0 bg-transparent text-[11px] text-panel-text-primary focus:outline-none placeholder:text-panel-text-label"
        />
      </div>

      {/* Object-fit */}
      <div className="relative h-[22px] rounded-md border bg-panel-input-bg"
        style={{ borderColor: fitChanged ? 'var(--panel-blue)' : undefined }}
      >
        <select
          value={objectFit}
          onChange={e => set('object-fit', e.target.value, 'Change object fit')}
          style={{ appearance: 'none', WebkitAppearance: 'none' }}
          className="absolute inset-0 w-full h-full pl-1.5 pr-5 bg-transparent text-[11px] text-panel-text-primary focus:outline-none cursor-pointer"
        >
          {OBJECT_FIT_OPTIONS.map(v => (
            <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1).replace('-', ' ')}</option>
          ))}
        </select>
        <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pointer-events-none">
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" className="text-panel-text-label">
            <path d="M1.5 3L4 5.5L6.5 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      </div>

    </div>
  );
}

// ── Fill swatch row ───────────────────────────────────────────────────────────

const CHECKER = 'repeating-conic-gradient(#666 0% 25%, #444 0% 50%) 0 0 / 8px 8px';

interface FillRowProps {
  mode: FillMode;
  bgColor: string;
  bgImage: string;
  isChanged: boolean;
  hidden: boolean;
  tokenName: string | null;
  onSwatchClick: () => void;
  onToggleHidden: () => void;
  onRemove: () => void;
}

function FillRow({ mode, bgColor, bgImage, isChanged, hidden, tokenName, onSwatchClick, onToggleHidden, onRemove }: FillRowProps) {
  const isNone = mode === 'solid' && isTransparent(bgColor);

  let swatchBg = 'transparent';
  let label = '';

  if (mode === 'solid') {
    swatchBg = isNone ? 'transparent' : bgColor;
    label = isNone ? 'None' : (tokenName ?? colorToHex(bgColor).slice(1).toUpperCase());
  } else if (mode === 'gradient') {
    swatchBg = bgImage;
    label = bgImage.includes('radial') ? 'Radial' : 'Linear';
  } else {
    swatchBg = CHECKER;
    label = 'Image';
  }

  const opacity = mode === 'solid' ? colorOpacity(bgColor) : 100;

  return (
    <div className="flex items-center gap-1">
      <div className={cn(
        'flex items-center gap-1.5 flex-1 h-[22px] px-1.5 rounded-md border bg-panel-input-bg',
        isChanged ? 'border-panel-blue' : 'border-panel-border',
        hidden && 'opacity-50',
      )}>
        <button
          onClick={onSwatchClick}
          aria-label="Edit fill"
          className="relative shrink-0 rounded-sm border border-black/20 overflow-hidden outline-none focus:ring-1 focus:ring-panel-blue"
          style={{ width: 14, height: 14, background: CHECKER }}
        >
          <span className="absolute inset-0" style={{ background: swatchBg }} />
        </button>
        <span className="flex-1 text-[11px] text-panel-text-primary truncate" title={tokenName ?? undefined}>{label}</span>
        {!isNone && (
          <>
            <span className="w-6 text-right text-[11px] text-panel-text-secondary">{opacity}</span>
            <span className="text-[10px] text-panel-text-label shrink-0">%</span>
          </>
        )}
      </div>

      <button
        onClick={onToggleHidden}
        disabled={isNone && !hidden}
        title={hidden ? 'Show fill' : 'Hide fill (preview only, not added to the prompt)'}
        aria-label={hidden ? 'Show fill' : 'Hide fill'}
        aria-pressed={hidden}
        className="flex items-center justify-center w-6 h-[22px] rounded-md border border-panel-border bg-panel-input-bg text-panel-text-label hover:text-panel-text-primary hover:bg-panel-row-hover shrink-0 disabled:opacity-40"
      >
        {hidden ? <EyeOffLinearIcon size={12} /> : <EyeLinearIcon size={12} />}
      </button>

      <button
        onClick={onRemove}
        disabled={isNone}
        title="Remove fill"
        aria-label="Remove fill"
        className="flex items-center justify-center w-6 h-[22px] rounded-md border border-panel-border bg-panel-input-bg text-panel-text-label hover:text-red-400 hover:bg-panel-row-hover shrink-0 disabled:opacity-40"
      >
        <MinusLinearIcon size={10} />
      </button>
    </div>
  );
}

// ── Main section ──────────────────────────────────────────────────────────────

/** Figma's default fill for a new shape. */
const DEFAULT_FILL = '#D9D9D9';

const HIDDEN_FILL = { 'background-color': 'transparent', 'background-image': 'none' };

export function FillSection({ el, get, getOrig, set }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const vis = usePreviewHide(el, HIDDEN_FILL);

  // <img> elements: use content: url(...) override instead of background-image
  if (el.tagName === 'IMG') {
    return (
      <>
        <SectionHeader title="Fill" />
        <div className="px-3 pb-3 pt-1">
          <ImgSourceEditor el={el} get={get} getOrig={getOrig} set={set} />
        </div>
      </>
    );
  }

  // While hidden, the computed style is our "transparent" override, so show
  // the values from before hiding instead.
  const bgColor = vis.display('background-color', get('background-color'));
  const bgImage = vis.display('background-image', get('background-image'));

  const mode = detectMode(bgImage);
  const isChanged =
    (getOrig('background-color') !== undefined && bgColor !== getOrig('background-color')) ||
    (getOrig('background-image') !== undefined && bgImage !== getOrig('background-image'));

  function handleSolidChange(_hex: string, _opacity: number, css: string) {
    vis.reveal();
    set('background-color', css, 'Change fill color');
    // Only clear a gradient/image if there is one, so the prompt has no "none → none" rows.
    if (bgImage !== 'none') set('background-image', 'none', 'Change fill color');
  }

  function handleGradientChange(css: string) {
    vis.reveal();
    set('background-image', css, 'Change fill gradient');
    if (!isTransparent(bgColor)) set('background-color', 'transparent', 'Change fill gradient');
  }

  function handleImageChange(bgImg: string, filter: string, filename?: string) {
    vis.reveal();
    // Keep base64 data out of the prompt: record the file name instead.
    set('background-image', bgImg, 'Change fill image', filename ? `url("${filename}")` : undefined);
    if (filter) set('filter', filter, 'Change image adjustments');
  }

  const isNone = mode === 'solid' && isTransparent(bgColor) && !vis.hidden;

  /** + : give an element with no fill Figma's default fill, and open the picker. */
  function handleAdd() {
    if (!isNone) return;
    set('background-color', DEFAULT_FILL, 'Add fill');
    setPickerOpen(true);
  }

  function handleRemove() {
    vis.reveal();
    setPickerOpen(false);
    set('background-color', 'transparent', 'Remove fill');
    if (bgImage !== 'none') set('background-image', 'none', 'Remove fill');
  }

  return (
    <>
    <SectionHeader
      title="Fill"
      onAdd={handleAdd}
      addDisabled={!isNone}
      addTitle={isNone ? 'Add fill' : 'One fill per element for now. Edit the fill below.'}
    />
    <div className="px-3 pb-3 pt-1 space-y-1">
      <FillRow
        mode={mode}
        bgColor={bgColor}
        bgImage={bgImage}
        isChanged={isChanged}
        hidden={vis.hidden}
        tokenName={mode === 'solid' ? colorTokenFor(el, 'background-color') : null}
        onSwatchClick={() => setPickerOpen(o => !o)}
        onToggleHidden={vis.toggle}
        onRemove={handleRemove}
      />

      {pickerOpen && (
        <div className="mt-1">
          <FillPicker
            initialMode={mode}
            solidHex={colorToHex(bgColor)}
            solidOpacity={colorOpacity(bgColor)}
            gradientCss={mode === 'gradient' ? bgImage : undefined}
            onSolidChange={handleSolidChange}
            onGradientChange={handleGradientChange}
            onImageChange={handleImageChange}
            onClose={() => setPickerOpen(false)}
          />
        </div>
      )}
    </div>
    </>
  );
}
