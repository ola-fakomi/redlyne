/**
 * Detects ::before / ::after pseudo-elements that act as scrims (visible background)
 * and renders an inline color editor for each one found.
 */

import { useRef } from 'react';
import { applyPseudoPreview, readPreview } from '@/engine/overlay';
import { recordChange } from '@/engine/changeTracker';
import { ColorField } from '../controls/ColorField';
import { usePreviewHide } from '../controls/usePreviewHide';

interface Props {
  el: Element;
  onChangeApplied: () => void;
}

type Pseudo = '::before' | '::after';

function getPseudoBg(el: Element, pseudo: Pseudo): string | null {
  try {
    const style = getComputedStyle(el, pseudo);
    const content = style.getPropertyValue('content').trim();
    if (content === 'none' || content === '') return null;
    const display = style.getPropertyValue('display').trim();
    if (display === 'none') return null;
    const bg = style.getPropertyValue('background-color').trim();
    const bgImg = style.getPropertyValue('background-image').trim();
    // Not a visible scrim: skip — unless Redlyne is previewing it (edited or
    // hidden), so the row doesn't vanish while the user is working on it.
    const previewed = readPreview(el, 'background-color', pseudo) !== null;
    if (!previewed && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') && bgImg === 'none') return null;
    return bg;
  } catch {
    return null;
  }
}

const HIDDEN_PSEUDO = { 'background-color': 'transparent' };

function PseudoRow({ el, pseudo, value, original, onChange }: {
  el: Element;
  pseudo: Pseudo;
  value: string;
  original?: string;
  onChange: (val: string) => void;
}) {
  const vis = usePreviewHide(el, HIDDEN_PSEUDO, pseudo);
  return (
    <div className="space-y-0.5">
      <span className="text-[10px] text-panel-text-label block font-mono">{pseudo}</span>
      <ColorField
        label={`${pseudo} fill`}
        value={vis.display('background-color', value)}
        original={original}
        hidden={vis.hidden}
        onToggleHidden={vis.toggle}
        onChange={val => { vis.reveal(); onChange(val); }}
      />
    </div>
  );
}

export function PseudoFillSection({ el, onChangeApplied }: Props) {
  const origCache = useRef<Record<string, string>>({});

  const beforeBg = getPseudoBg(el, '::before');
  const afterBg  = getPseudoBg(el, '::after');

  if (!beforeBg && !afterBg) return null;

  function setPseudo(pseudo: Pseudo, prop: string, val: string) {
    const key = `${pseudo}:${prop}`;
    if (origCache.current[key] === undefined) {
      origCache.current[key] = getComputedStyle(el, pseudo).getPropertyValue(prop).trim();
    }
    applyPseudoPreview(el, pseudo, prop, val);
    recordChange(el, `${pseudo}:${prop}`, val, `Change ${pseudo} ${prop}`);
    onChangeApplied();
  }

  const getOrig = (pseudo: Pseudo, prop: string) =>
    origCache.current[`${pseudo}:${prop}`];

  return (
    <div className="px-3 pb-2 space-y-1.5">
      <span className="text-[10px] text-panel-text-label block">Pseudo-elements</span>
      {([['::before', beforeBg], ['::after', afterBg]] as const).map(([pseudo, bg]) => bg !== null && (
        <PseudoRow
          key={pseudo}
          el={el}
          pseudo={pseudo}
          value={bg}
          original={getOrig(pseudo, 'background-color')}
          onChange={val => setPseudo(pseudo, 'background-color', val)}
        />
      ))}
    </div>
  );
}
