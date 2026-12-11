/**
 * In-memory change tracker (M0).
 * Keeps one ElementRecord per element. Merges repeated edits to the same
 * property, preserving the original `before` value (CH-3).
 */

import {
  type ChangeRecord,
  type ElementRecord,
  type ChangeSet,
  type Source,
  type Locator,
} from '../schema';
import {
  readComputed,
  readAuthored,
  readTailwindClasses,
  buildCssPath,
  readLabel,
  readTextPreview,
  detectFramework,
} from './styleReader';
import { withoutPreviews } from './overlay';
import { isNoOp } from './noOp';

let changeSet: ChangeSet = makeEmptyChangeSet();
let elementCounter = 0;
let changeCounter = 0;

interface UndoEntry {
  elementId: string;
  changeId: string;
  property: string;
}
const undoStack: UndoEntry[] = [];

function makeEmptyChangeSet(): ChangeSet {
  const env = detectFramework();
  return {
    schema_version: 1,
    id: `cs_${Date.now()}`,
    created_at: new Date().toISOString(),
    note: null,
    page: {
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      color_scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    },
    environment: {
      framework: env.framework,
      styling: env.styling,
      source_plugin: false,
    },
    elements: [],
  };
}

function heuristicSource(el: Element): Source {
  return {
    confidence: 'low',
    method: 'heuristic',
    file: null,
    line: null,
    column: null,
    component_stack: [],
  };
}

function buildLocator(el: Element): Locator {
  return {
    css_path: buildCssPath(el),
    test_id: el.getAttribute('data-testid'),
    class_list: readTailwindClasses(el),
    text_preview: readTextPreview(el),
  };
}

/** Find or create an ElementRecord for this DOM element. */
function getOrCreateElement(el: Element): ElementRecord {
  // Use a temporary attribute to link the element to a record
  let elId = el.getAttribute('data-redlyne-track');
  if (elId) {
    const existing = changeSet.elements.find(e => e.element_id === elId);
    if (existing) return existing;
  }
  const id = `el_${++elementCounter}`;
  el.setAttribute('data-redlyne-track', id);
  const record: ElementRecord = {
    element_id: id,
    label: readLabel(el),
    tag: el.tagName.toLowerCase(),
    scope: 'auto',
    instance_count: 1,
    note: null,
    source: heuristicSource(el),
    locator: buildLocator(el),
    styling: {
      tailwind_classes: readTailwindClasses(el),
      matched_rules: [],
    },
    changes: [],
  };
  changeSet.elements.push(record);
  return record;
}

type Pseudo = '' | '::before' | '::after';

/** Pseudo-element changes are recorded as "::before:background-color". */
function splitPseudo(property: string): { pseudo: Pseudo; prop: string } {
  const m = /^(::before|::after):(.+)$/.exec(property);
  return m ? { pseudo: m[1] as Pseudo, prop: m[2] } : { pseudo: '', prop: property };
}

/**
 * Record a style change. Call after the preview is applied. Merges with an
 * existing change for the same property, keeping its original `before` value.
 * A change that puts the element back to how it was is dropped.
 */
export function recordChange(
  el: Element,
  property: string,
  newValue: string,
  description: string,
): void {
  const { pseudo, prop } = splitPseudo(property);
  const nowComputed = readComputed(el, prop, pseudo);

  const elId = el.getAttribute('data-redlyne-track');
  const known = elId ? changeSet.elements.find(e => e.element_id === elId) : undefined;
  const existing = known?.changes.find(c => c.property === property);

  if (existing && known) {
    if (isNoOp(existing.before, newValue, nowComputed)) {
      revertChange(known.element_id, existing.change_id);
      return;
    }
    // Update after value only; keep original before value (CH-3)
    existing.after = { value: newValue, computed: nowComputed, token: null };
    existing.description = description;
    existing.copied = false;
    undoStack.push({ elementId: known.element_id, changeId: existing.change_id, property });
    return;
  }

  // The page's own value: previews off, so we don't read back the new value.
  const before = withoutPreviews(() => ({
    authored: readAuthored(el, prop, pseudo),
    computed: readComputed(el, prop, pseudo),
    token: null,
  }));
  if (isNoOp(before, newValue, nowComputed)) return;

  const elRec = getOrCreateElement(el);
  const id = `ch_${++changeCounter}`;
  const change: ChangeRecord = {
    change_id: id,
    kind: 'style',
    property,
    group: propertyGroup(prop),
    before,
    after: { value: newValue, computed: nowComputed, token: null },
    breakpoint: { applies: 'all', active_media: [] },
    dynamic_content: false,
    copied: false,
    description,
  };
  elRec.changes.push(change);
  undoStack.push({ elementId: elRec.element_id, changeId: id, property });
}

/** The value last recorded for a property on this element, if any. */
export function getTrackedValue(el: Element, property: string): string | undefined {
  const elId = el.getAttribute('data-redlyne-track');
  if (!elId) return undefined;
  const elRec = changeSet.elements.find(e => e.element_id === elId);
  return elRec?.changes.find(c => c.property === property)?.after.value;
}

/** Pop the last user action off the undo stack. */
export function popUndo(): { elementId: string; changeId: string; property: string } | null {
  return undoStack.pop() ?? null;
}

/** Revert a single change (remove record and re-read the original value). */
export function revertChange(elementId: string, changeId: string): void {
  const elRec = changeSet.elements.find(e => e.element_id === elementId);
  if (!elRec) return;
  elRec.changes = elRec.changes.filter(c => c.change_id !== changeId);
  if (elRec.changes.length === 0) {
    changeSet.elements = changeSet.elements.filter(e => e.element_id !== elementId);
  }
  for (let i = undoStack.length - 1; i >= 0; i--) {
    if (undoStack[i].changeId === changeId) undoStack.splice(i, 1);
  }
}

/** Revert all changes for an element. */
export function revertElement(elementId: string): void {
  changeSet.elements = changeSet.elements.filter(e => e.element_id !== elementId);
  for (let i = undoStack.length - 1; i >= 0; i--) {
    if (undoStack[i].elementId === elementId) undoStack.splice(i, 1);
  }
}

/** Revert everything. */
export function revertAll(): void {
  changeSet = makeEmptyChangeSet();
  elementCounter = 0;
  changeCounter = 0;
  undoStack.length = 0;
}

/** Mark all changes as copied. */
export function markAllCopied(): void {
  changeSet.elements.forEach(el => {
    el.changes.forEach(c => { c.copied = true; });
  });
}

/** Set an overall note. */
export function setNote(note: string | null): void {
  changeSet.note = note;
}

/** Get current change set (read-only snapshot). */
export function getChangeSet(): ChangeSet {
  return changeSet;
}

/** Count of pending (not yet copied) changes. */
export function pendingCount(): number {
  return changeSet.elements.reduce(
    (sum, el) => sum + el.changes.filter(c => !c.copied).length,
    0,
  );
}

/** Total change count. */
export function totalCount(): number {
  return changeSet.elements.reduce((sum, el) => sum + el.changes.length, 0);
}

function propertyGroup(property: string): string {
  if (property.startsWith('padding')) return 'padding';
  if (property.startsWith('margin')) return 'margin';
  if (property.startsWith('border-radius') || property.startsWith('border-top-left') ||
      property.startsWith('border-top-right') || property.startsWith('border-bottom')) return 'radius';
  if (property.startsWith('border')) return 'border';
  if (property.startsWith('font')) return 'typography';
  if (['line-height', 'letter-spacing', 'text-align', 'text-decoration', 'text-transform'].includes(property)) return 'typography';
  if (['background-color', 'background'].includes(property)) return 'fill';
  if (property === 'color') return 'fill';
  if (['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height'].includes(property)) return 'size';
  if (['display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap'].includes(property)) return 'layout';
  if (['box-shadow'].includes(property)) return 'effects';
  return 'other';
}
