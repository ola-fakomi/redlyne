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
  readAuthoredClass,
  readTailwindClasses,
  buildCssPath,
  readLabel,
  readTextPreview,
  detectFramework,
} from './styleReader';
import {
  withoutPreviews,
  readPreview,
  applyPreview,
  removePreview,
  applyPseudoPreview,
  removePseudoPreview,
} from './overlay';
import { isNoOp } from './noOp';
import { cssVarName } from '../lib/color';

let changeSet: ChangeSet = makeEmptyChangeSet();
let elementCounter = 0;
let changeCounter = 0;

/**
 * Undo history. Each entry remembers how one property looked *before* an edit:
 * its change record (or none) and its preview value (or none). Edits made in
 * the same event (e.g. a stroke pick setting width, style and four colors)
 * share an action id and undo together; quick repeats of the same edit (a
 * drag, scrubbing a value) fold into one step.
 */
interface UndoEntry {
  el: Element;
  elRec: ElementRecord;
  property: string;
  /** The change before the edit (a copy), or null if there was none. */
  prevChange: ChangeRecord | null;
  /** Its position in elRec.changes, to put it back in the same place. */
  prevIndex: number;
  /** The preview value before the edit, or null if there was none. */
  prevPreview: string | null;
  action: number;
}
const undoStack: UndoEntry[] = [];
let actionCounter = 0;
let actionOpen = false;
let lastActionAt = 0;
/** New action ids that were folded into an earlier action. */
const foldedInto = new Map<number, number>();
const FOLD_MS = 300; // drags and scrubs send edits every few ms; separate clicks are slower

/** Preview value last written for each element + property, for undo. */
const lastPreview = new WeakMap<Element, Map<string, string>>();

/** All edits made in the same event share one action id. */
function currentAction(): number {
  if (!actionOpen) {
    actionOpen = true;
    actionCounter++;
    queueMicrotask(() => { actionOpen = false; });
  }
  return actionCounter;
}

function pushUndo(entry: Omit<UndoEntry, 'action'>): void {
  const now = Date.now();
  let action = currentAction();
  const folded = foldedInto.get(action);
  if (folded !== undefined) {
    action = folded;
  } else {
    const top = undoStack[undoStack.length - 1];
    // Same property edited again straight away (drag, scrub): keep one step.
    if (top && top.action !== action && now - lastActionAt < FOLD_MS &&
        undoStack.some(e => e.action === top.action && e.el === entry.el && e.property === entry.property)) {
      foldedInto.set(action, top.action);
      action = top.action;
    }
  }
  lastActionAt = now;
  if (foldedInto.size > 50) foldedInto.clear();
  // Within one action, the first snapshot of a property is the one to restore.
  if (undoStack.some(e => e.action === action && e.el === entry.el && e.property === entry.property)) return;
  undoStack.push({ ...entry, action });
}

function snapshot(el: Element, elRec: ElementRecord, property: string): Omit<UndoEntry, 'action'> {
  const index = elRec.changes.findIndex(c => c.property === property);
  return {
    el,
    elRec,
    property,
    prevChange: index === -1 ? null : structuredClone(elRec.changes[index]),
    prevIndex: index,
    prevPreview: lastPreview.get(el)?.get(property) ?? null,
  };
}

function rememberPreview(el: Element, property: string): void {
  const { pseudo, prop } = splitPseudo(property);
  const value = readPreview(el, prop, pseudo);
  let map = lastPreview.get(el);
  if (!map) { map = new Map(); lastPreview.set(el, map); }
  if (value === null) map.delete(property); else map.set(property, value);
}

/** Remove a change without touching undo history (used by undo and no-op edits). */
function dropChange(elRec: ElementRecord, property: string): void {
  elRec.changes = elRec.changes.filter(c => c.property !== property);
  if (elRec.changes.length === 0) {
    changeSet.elements = changeSet.elements.filter(e => e !== elRec);
  }
}

/** Write or clear the preview for a tracked property (handles "::before:prop"). */
export function setPreviewFor(el: Element, property: string, value: string | null): void {
  const { pseudo, prop } = splitPseudo(property);
  if (value === null) {
    if (pseudo) removePseudoPreview(el, pseudo, prop); else removePreview(el, prop);
  } else if (pseudo) {
    applyPseudoPreview(el, pseudo, prop, value);
  } else {
    applyPreview(el, prop, value);
  }
  rememberPreview(el, property);
}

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
    pushUndo(snapshot(el, known, property));
    rememberPreview(el, property);
    if (isNoOp(existing.before, newValue, nowComputed)) {
      dropChange(known, property);
      return;
    }
    // Update after value only; keep original before value (CH-3)
    existing.after = { value: newValue, computed: nowComputed, token: null };
    existing.description = description;
    existing.copied = false;
    return;
  }

  // The page's own value: previews off, so we don't read back the new value.
  const before = withoutPreviews(() => {
    const authored = readAuthored(el, prop, pseudo);
    return {
      authored,
      computed: readComputed(el, prop, pseudo),
      token: cssVarName(authored),
      class: authored === null ? null : readAuthoredClass(el, prop, pseudo),
    };
  });
  if (isNoOp(before, newValue, nowComputed)) {
    rememberPreview(el, property);
    return;
  }

  const elRec = getOrCreateElement(el);
  pushUndo(snapshot(el, elRec, property));
  rememberPreview(el, property);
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
}

/** The value last recorded for a property on this element, if any. */
export function getTrackedValue(el: Element, property: string): string | undefined {
  const elId = el.getAttribute('data-redlyne-track');
  if (!elId) return undefined;
  const elRec = changeSet.elements.find(e => e.element_id === elId);
  return elRec?.changes.find(c => c.property === property)?.after.value;
}

/**
 * Undo the last edit: put back each property it touched, both the change
 * record and the preview on the page. Returns false if there was nothing to undo.
 */
export function undo(): boolean {
  const top = undoStack[undoStack.length - 1];
  if (!top) return false;
  while (undoStack.length && undoStack[undoStack.length - 1].action === top.action) {
    restore(undoStack.pop()!);
  }
  lastActionAt = 0; // the next edit starts a fresh step
  return true;
}

function restore(e: UndoEntry): void {
  // The element may have lost its record (all changes undone) and gained a new one since.
  const id = e.el.getAttribute('data-redlyne-track');
  let rec = changeSet.elements.find(r => r.element_id === id) ?? null;
  if (!rec && e.prevChange) {
    rec = e.elRec;
    rec.changes = [];
    changeSet.elements.push(rec);
    e.el.setAttribute('data-redlyne-track', rec.element_id);
  }
  if (rec) {
    rec.changes = rec.changes.filter(c => c.property !== e.property);
    if (e.prevChange) {
      const at = Math.min(Math.max(e.prevIndex, 0), rec.changes.length);
      rec.changes.splice(at, 0, e.prevChange);
    }
    if (rec.changes.length === 0) dropChange(rec, e.property);
  }
  setPreviewFor(e.el, e.property, e.prevPreview);
}

/** Whether there is anything to undo. */
export function canUndo(): boolean {
  return undoStack.length > 0;
}

function forgetUndo(match: (e: UndoEntry) => boolean): void {
  for (let i = undoStack.length - 1; i >= 0; i--) {
    if (match(undoStack[i])) undoStack.splice(i, 1);
  }
}

/** Revert a single change (from the Changes tab). Its undo history is dropped. */
export function revertChange(elementId: string, changeId: string): void {
  const elRec = changeSet.elements.find(e => e.element_id === elementId);
  if (!elRec) return;
  const change = elRec.changes.find(c => c.change_id === changeId);
  if (!change) return;
  dropChange(elRec, change.property);
  forgetUndo(e => e.elRec.element_id === elementId && e.property === change.property);
}

/** Revert all changes for an element. */
export function revertElement(elementId: string): void {
  changeSet.elements = changeSet.elements.filter(e => e.element_id !== elementId);
  forgetUndo(e => e.elRec.element_id === elementId);
}

/** Revert everything. */
export function revertAll(): void {
  changeSet = makeEmptyChangeSet();
  elementCounter = 0;
  changeCounter = 0;
  undoStack.length = 0;
  foldedInto.clear();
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
