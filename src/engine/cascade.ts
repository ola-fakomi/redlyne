/**
 * Finds the authored CSS value that actually applies to an element, so the
 * prompt's "From" column names what the developer wrote in their source.
 *
 * Approximates the cascade: inline style, !important, @layer order,
 * specificity, then source order. Skips cross-origin sheets, rules whose
 * @media / @supports don't currently match, and Redlyne's own preview sheet.
 */

export type Specificity = [number, number, number];

/** Split a selector list at top-level commas (not inside parens, brackets or quotes). */
export function splitSelectorList(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '\\') i++;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
}

const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);

/** Read a parenthesised argument starting at `open` (the index of '('). Returns [inner, indexAfterClose]. */
function readParens(sel: string, open: number): [string, number] {
  let depth = 0;
  for (let i = open; i < sel.length; i++) {
    if (sel[i] === '\\') { i++; continue; }
    if (sel[i] === '(') depth++;
    else if (sel[i] === ')' && --depth === 0) return [sel.slice(open + 1, i), i + 1];
  }
  return [sel.slice(open + 1), sel.length];
}

function maxSpecificity(list: string): Specificity {
  let best: Specificity = [0, 0, 0];
  for (const s of splitSelectorList(list)) {
    const sp = specificity(s);
    if (compareSpecificity(sp, best) > 0) best = sp;
  }
  return best;
}

/** Specificity of one complex selector (Selectors Level 4 rules). */
export function specificity(sel: string): Specificity {
  let a = 0, b = 0, c = 0;
  let i = 0;
  // Identifier: ASCII name chars, any non-ASCII char, or an escape. Kept ASCII-only:
  // Chrome refuses to load a content script containing U+FFFF.
  const ident = /^-?(?:[_a-zA-Z]|[^\0-\x7f]|\\[0-9a-fA-F]{1,6}\s?|\\.)(?:[-\w]|[^\0-\x7f]|\\[0-9a-fA-F]{1,6}\s?|\\.)*/;
  while (i < sel.length) {
    const ch = sel[i];
    if (ch === '#') {
      a++;
      const m = ident.exec(sel.slice(i + 1));
      i += 1 + (m ? m[0].length : 0);
    } else if (ch === '.') {
      b++;
      const m = ident.exec(sel.slice(i + 1));
      i += 1 + (m ? m[0].length : 0);
    } else if (ch === '[') {
      b++;
      let depth = 0;
      for (; i < sel.length; i++) {
        if (sel[i] === '\\') { i++; continue; }
        if (sel[i] === '[') depth++;
        else if (sel[i] === ']' && --depth === 0) { i++; break; }
      }
    } else if (ch === ':') {
      const isElement = sel[i + 1] === ':';
      i += isElement ? 2 : 1;
      const m = ident.exec(sel.slice(i));
      const name = (m ? m[0] : '').toLowerCase();
      i += name.length;
      let arg: string | null = null;
      if (sel[i] === '(') [arg, i] = readParens(sel, i);
      if (isElement || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        c++;
      } else if (name === 'where') {
        // contributes nothing
      } else if ((name === 'is' || name === 'not' || name === 'has' || name === 'matches') && arg !== null) {
        const s = maxSpecificity(arg);
        a += s[0]; b += s[1]; c += s[2];
      } else if ((name === 'nth-child' || name === 'nth-last-child') && arg !== null && /\bof\b/i.test(arg)) {
        b++;
        const s = maxSpecificity(arg.slice(arg.search(/\bof\b/i) + 2));
        a += s[0]; b += s[1]; c += s[2];
      } else {
        b++;
      }
    } else if (ch === '*' || ch === '&') {
      i++;
    } else if (/[\s>+~|]/.test(ch)) {
      i++;
    } else {
      const m = ident.exec(sel.slice(i));
      if (m) { c++; i += m[0].length; } else i++;
    }
  }
  return [a, b, c];
}

export function compareSpecificity(x: Specificity, y: Specificity): number {
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Shorthands that can set a longhand, most specific first: border-top-color → border-top, border-color, border. */
export function shorthandsFor(property: string): string[] {
  // Corner radii are only set by border-radius; `border` doesn't touch them.
  if (/^border-.+-radius$/.test(property)) return ['border-radius'];
  if (property === 'border-radius' || property === 'border-spacing' || property === 'border-collapse') return [];
  const parts = property.split('-');
  const out: string[] = [];
  for (let n = parts.length - 1; n >= 1; n--) out.push(parts.slice(0, n).join('-'));
  // border-<side>-<aspect> is also set by border-<aspect>
  const m = /^border-(top|right|bottom|left|block|inline)(?:-(start|end))?-(color|style|width)$/.exec(property);
  if (m) out.splice(out.indexOf('border'), 0, `border-${m[3]}`);
  // longhands like row-gap / column-gap are set by gap
  if (property === 'row-gap' || property === 'column-gap') out.push('gap');
  return out.filter((v, i, arr) => arr.indexOf(v) === i);
}

/** Values that defer to somewhere else; the computed value is more useful than these. */
const DEFERRING = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

export interface Declaration {
  value: string;
  important: boolean;
  inline: boolean;
  /** Layer position: unlayered = Infinity; otherwise order of first appearance. */
  layer: number;
  specificity: Specificity;
  order: number;
  /** The complex selector that matched (empty for inline style). */
  selector: string;
}

/** True if `x` beats `y` in the cascade. */
export function wins(x: Declaration, y: Declaration): boolean {
  if (x.important !== y.important) return x.important;
  if (x.inline !== y.inline) return x.inline;
  if (x.layer !== y.layer) return x.important ? x.layer < y.layer : x.layer > y.layer;
  const s = compareSpecificity(x.specificity, y.specificity);
  if (s !== 0) return s > 0;
  return x.order > y.order;
}

/** Read a property (or a shorthand that sets it) from a style declaration. */
function readDecl(style: CSSStyleDeclaration, property: string): { value: string; important: boolean } | null {
  const own = style.getPropertyValue(property).trim();
  if (own) return { value: own, important: style.getPropertyPriority(property) === 'important' };
  // A longhand set through a shorthand that uses var() reads back as "".
  for (const sh of shorthandsFor(property)) {
    const v = style.getPropertyValue(sh).trim();
    if (v) return { value: v, important: style.getPropertyPriority(sh) === 'important' };
  }
  return null;
}

type Pseudo = '' | '::before' | '::after';

/** Selector to test against the element, or null if this complex selector targets a different pseudo. */
function selectorForTarget(complex: string, pseudo: Pseudo): string | null {
  const m = /::?(before|after)\s*$/i.exec(complex);
  if (!pseudo) return m ? null : complex;
  if (!m || `::${m[1].toLowerCase()}` !== pseudo) return null;
  return complex.slice(0, m.index).trim() || '*';
}

interface WalkState {
  order: number;
  layers: string[];
}

function layerIndex(state: WalkState, name: string): number {
  let i = state.layers.indexOf(name);
  if (i === -1) { state.layers.push(name); i = state.layers.length - 1; }
  return i;
}

function conditionMatches(rule: CSSRule): boolean {
  try {
    if (typeof CSSMediaRule !== 'undefined' && rule instanceof CSSMediaRule) {
      const text = rule.media.mediaText;
      return !text || matchMedia(text).matches;
    }
    if (typeof CSSSupportsRule !== 'undefined' && rule instanceof CSSSupportsRule) {
      return CSS.supports(rule.conditionText);
    }
  } catch { /* unknown condition: include */ }
  return true;
}

function walkRules(
  rules: CSSRuleList,
  layer: string | null,
  state: WalkState,
  visit: (rule: CSSStyleRule, layer: number) => void,
): void {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      visit(rule, layer === null ? Infinity : layerIndex(state, layer));
      continue;
    }
    if (typeof CSSLayerStatementRule !== 'undefined' && rule instanceof CSSLayerStatementRule) {
      for (const n of rule.nameList) layerIndex(state, layer ? `${layer}.${n}` : n);
      continue;
    }
    if (typeof CSSImportRule !== 'undefined' && rule instanceof CSSImportRule) {
      try {
        if (rule.styleSheet && (!rule.media.mediaText || matchMedia(rule.media.mediaText).matches)) {
          walkRules(rule.styleSheet.cssRules, layer, state, visit);
        }
      } catch { /* cross-origin import */ }
      continue;
    }
    if (typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule) {
      const name = rule.name || `<anon-${state.order++}>`;
      const full = layer ? `${layer}.${name}` : name;
      layerIndex(state, full);
      walkRules(rule.cssRules, full, state, visit);
      continue;
    }
    if ('cssRules' in rule && conditionMatches(rule)) {
      walkRules((rule as CSSGroupingRule).cssRules, layer, state, visit);
    }
  }
}

/** The winning declaration for `property`, or null if nothing authored applies. */
export function readWinning(
  el: Element,
  property: string,
  pseudo: Pseudo = '',
  skipSheet?: (s: CSSStyleSheet) => boolean,
): Declaration | null {
  let best: Declaration | null = null;
  const consider = (d: Declaration) => { if (!best || wins(d, best)) best = d; };

  const state: WalkState = { order: 0, layers: [] };
  const sheets: CSSStyleSheet[] = [
    ...Array.from(document.styleSheets),
    ...((document as Document & { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []),
  ];

  for (const sheet of sheets) {
    if (sheet.disabled || skipSheet?.(sheet)) continue;
    try {
      const media = sheet.media?.mediaText;
      if (media && !matchMedia(media).matches) continue;
    } catch { /* ignore */ }
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; } // cross-origin
    walkRules(rules, null, state, (rule, layer) => {
      const order = state.order++;
      const decl = readDecl(rule.style, property);
      if (!decl) return;
      let spec: Specificity | null = null;
      let selector = '';
      for (const complex of splitSelectorList(rule.selectorText)) {
        const target = selectorForTarget(complex, pseudo);
        if (!target) continue;
        try { if (!el.matches(target)) continue; } catch { continue; }
        const s = specificity(complex);
        if (!spec || compareSpecificity(s, spec) > 0) { spec = s; selector = complex; }
      }
      if (spec) consider({ ...decl, inline: false, layer, specificity: spec, order, selector });
    });
  }

  if (!pseudo) {
    const style = (el as HTMLElement).style;
    const decl = style ? readDecl(style, property) : null;
    if (decl) consider({ ...decl, inline: true, layer: Infinity, specificity: [0, 0, 0], order: Infinity, selector: '' });
  }
  return best;
}

/**
 * The authored value that wins for `property` on `el` (or its ::before/::after),
 * or null if nothing authored applies (inherited or default) or the winner is a
 * keyword like `inherit`. `skipSheet` excludes a sheet, e.g. Redlyne's previews.
 */
export function readWinningValue(
  el: Element,
  property: string,
  pseudo: Pseudo = '',
  skipSheet?: (s: CSSStyleSheet) => boolean,
): string | null {
  const winner = readWinning(el, property, pseudo, skipSheet);
  if (!winner) return null;
  return DEFERRING.has(winner.value.toLowerCase()) ? null : winner.value;
}

/** Undo CSS escapes in an identifier: "hover\\:bg-red-500" -> "hover:bg-red-500", "\\32xl" -> "2xl". */
export function unescapeIdent(id: string): string {
  return id.replace(/\\([0-9a-fA-F]{1,6}\s?|.)/g, (_, esc: string) =>
    /^[0-9a-fA-F]/.test(esc) ? String.fromCodePoint(parseInt(esc, 16)) : esc);
}

/**
 * The class on the element that a winning selector comes from, e.g. "bg-red-500"
 * for ".bg-red-500" or "md:p-4" for ".md\\:p-4". Only when exactly one of the
 * element's own classes appears in the selector's last part, so rules like
 * ".card > p" (class on a parent) or ".btn.btn-primary" (ambiguous) give null.
 */
export function classFromSelector(selector: string, classList: readonly string[]): string | null {
  if (!selector) return null;
  // The compound that targets the element itself: after the last top-level combinator.
  let depth = 0, start = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '\\') {
      // Skip the escape; a hex escape like "\\2c " also swallows one space.
      const hex = /^[0-9a-fA-F]{1,6}\s?/.exec(selector.slice(i + 1));
      i += hex ? hex[0].length : 1;
      continue;
    }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (depth === 0 && /[\s>+~]/.test(ch)) start = i + 1;
  }
  const last = selector.slice(start);
  const own = new Set(classList);
  const found = new Set<string>();
  for (const m of last.matchAll(/\.((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[-\w]|[^\0-\x7f])+)/g)) {
    const name = unescapeIdent(m[1]);
    if (own.has(name)) found.add(name);
  }
  return found.size === 1 ? [...found][0] : null;
}

/** The class an authored value comes from, if the winning rule is a single class on the element. */
export function readWinningClass(
  el: Element,
  property: string,
  pseudo: Pseudo = '',
  skipSheet?: (s: CSSStyleSheet) => boolean,
): string | null {
  const winner = readWinning(el, property, pseudo, skipSheet);
  if (!winner || winner.inline) return null;
  return classFromSelector(winner.selector, Array.from(el.classList));
}
