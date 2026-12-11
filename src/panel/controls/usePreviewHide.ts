/**
 * Show/hide toggle for a fill or stroke (the eye button).
 * Hiding writes preview-only overrides: nothing is recorded, so the copied
 * prompt is unchanged. Showing puts back whatever preview was there before.
 * Hidden state is undone automatically when the selection changes.
 */

import { useEffect, useRef, useState } from 'react';
import {
  applyPreview, removePreview, applyPseudoPreview, removePseudoPreview, readPreview,
} from '@/engine/overlay';
import { getTrackedValue } from '@/engine/changeTracker';

type Pseudo = '' | '::before' | '::after';
type Stash = { el: Element; values: Record<string, string | null> };

function write(el: Element, pseudo: Pseudo, prop: string, value: string | null) {
  if (pseudo) {
    if (value === null) removePseudoPreview(el, pseudo, prop);
    else applyPseudoPreview(el, pseudo, prop, value);
  } else {
    if (value === null) removePreview(el, prop);
    else applyPreview(el, prop, value);
  }
}

function restoreStash(stash: Stash, pseudo: Pseudo) {
  for (const [prop, prev] of Object.entries(stash.values)) {
    // Only put a preview back if its change still exists (it may have been reverted).
    const stillTracked = getTrackedValue(stash.el, pseudo ? `${pseudo}:${prop}` : prop) !== undefined;
    write(stash.el, pseudo, prop, prev !== null && stillTracked ? prev : null);
  }
}

export function usePreviewHide(el: Element, hiddenValues: Record<string, string>, pseudo: Pseudo = '') {
  const [hidden, setHidden] = useState(false);
  const stash = useRef<Stash | null>(null);
  // Computed values from just before hiding, so the UI can keep showing them.
  const [snapshot, setSnapshot] = useState<Record<string, string>>({});

  function hide() {
    const values: Record<string, string | null> = {};
    const computed = getComputedStyle(el, pseudo || null);
    const snap: Record<string, string> = {};
    for (const prop of Object.keys(hiddenValues)) snap[prop] = computed.getPropertyValue(prop).trim();
    setSnapshot(snap);
    for (const [prop, value] of Object.entries(hiddenValues)) {
      values[prop] = readPreview(el, prop, pseudo);
      write(el, pseudo, prop, value);
    }
    stash.current = { el, values };
    setHidden(true);
  }

  function show() {
    if (stash.current) restoreStash(stash.current, pseudo);
    stash.current = null;
    setHidden(false);
  }

  /** Call before applying an edit, so editing a hidden fill shows it again. */
  function reveal() {
    if (stash.current) show();
  }

  // Undo the hide when the element changes or the section unmounts.
  useEffect(() => () => {
    if (stash.current) restoreStash(stash.current, pseudo);
    stash.current = null;
    setHidden(false);
  }, [el, pseudo]);

  /** The value to display for a property: the pre-hide value while hidden. */
  function display(prop: string, live: string): string {
    return hidden && prop in snapshot ? snapshot[prop] : live;
  }

  return { hidden, toggle: () => (hidden ? show() : hide()), reveal, display };
}
