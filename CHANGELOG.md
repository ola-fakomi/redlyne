# Changelog

All notable changes to Redlyne are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Redlyne uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [0.0.4] — 2026-12-11

Color picker and eyedropper, step-by-step undo, and a copied prompt whose From values name the Tailwind class and use hex colors.

### Added

- **Eyedropper** in every color picker — pick any pixel on screen; the color lands in the picker as a new hex code (opacity is kept). Needs Chrome/Edge on an https:// or localhost page; the button is disabled with an explanation elsewhere.
- **Text color** control in the Typography section.
- **Swatches** under every picker: recent colors, page tokens (CSS custom properties holding a color, including shadcn-style `222 47% 11%` channel values) and the colors most used on the page. Picking a token writes `var(--token)`, so the prompt tells Claude Code to use the token instead of a hardcoded hex.
- **Token names** shown in the Fill, Stroke and text color rows when the value comes from a CSS variable.
- **HEX / RGB / HSL** switch and a copy button in the picker. The value field accepts pasted colors in any format (`#fff`, `rgb(…)`, `hsl(…)`), including alpha.
- **Keyboard and touch** support for the picker: arrow keys (Shift for steps of 10), Home/End, pointer events, and screen-reader labels.
- **Shadow color** in Effects now opens the full color picker.
- **Fill and Stroke +** buttons: on an element with no fill, + adds Figma's default fill (#d9d9d9); with no stroke, + adds a 1px solid black stroke. The + is disabled when there already is one.
- The prompt's From value names the **Tailwind class** the value comes from, e.g. `bg-red-500 (#ef4444)`, so Claude Code can search for it directly.
- **All colors in the prompt are hex** (`#rrggbb`, or `#rrggbbaa` when translucent), whatever the page wrote.
- **Lab page** in the demo app (`?tab=lab`): one specimen per feature, and `pnpm test:e2e`, which drives the real extension on it.
- **Test build** (`pnpm build:test`): yellow TEST icon, branch name and its own shortcut, to load unpacked next to an installed Redlyne.

### Fixed

- The show/hide eye on Fill, Stroke, text color and pseudo-element fills now actually hides them on the page (preview only, not added to the prompt) and restores them when shown again or when another element is selected.
- The Fill and Stroke remove (−) buttons did nothing; they now remove the fill / stroke.
- Dragging to black, white or grey no longer snaps the hue to red.
- Typing 0% opacity no longer turns into 100%.
- 50% opacity was written as `7f` instead of `80` (float rounding).
- Image fills recorded a truncated base64 string in the prompt; they now record the file name.
- Gradients without a direction were read as 90° instead of the CSS default 180° (`to bottom`); `to right`-style keywords and multi-layer backgrounds are now read correctly.
- New gradient stops take the color already at that point instead of grey.
- Changing a solid fill no longer adds a no-op `background-image: none → none` row to the prompt.
- Picking a stroke color on an element with no border now adds a 1px solid stroke so the change is visible.
- **Undo (Ctrl/Cmd+Z) stepped back too far**: it removed every edit to a property at once. It now goes back one edit at a time, restoring the previous value on the page and in the prompt. Edits made together (a stroke pick sets width, style and color) and a whole drag undo as one step.
- **The prompt's From values were often wrong**: they came from the first CSS rule that matched (on Tailwind sites, the reset) and could record the new value as the old one. They now come from the rule that actually applies (inline style, !important, @layer, specificity, source order, active @media), read with previews switched off.
- Changes that leave an element as it was (e.g. `0px → 0px`, or setting a color back) are dropped from the prompt.
- Pseudo-element (`::before`/`::after`) changes now get real From values, and reverting them from the Changes tab removes their preview.
- Removed the unused `storage` and `activeTab` permissions, which the Chrome Web Store flagged as requested but unused. Redlyne now asks only for `clipboardWrite` and site access (so the panel can open on any page).

### Changed

- Privacy policy published at `docs/privacy.html` (GitHub Pages) for the Chrome Web Store listing.
- Color parsing and math live in one tested module (`src/lib/color.ts`, `src/lib/gradient.ts`) instead of four slightly different copies.

## [0.0.3] — 2026-11-19

### Added

- **Code tab** — a third tab (Design · Code · Changes) that surfaces computed CSS properties not covered by the Design UI: float, aspect-ratio, flex child properties (grow, shrink, basis, order), grid layout, white-space, word-break, overflow-wrap, text-overflow, vertical-align, cursor, pointer-events, visibility, clip-path, object-fit, transitions, animations, will-change, resize, user-select, list-style, and more. Shows "Modified only" by default (non-default values highlighted in blue); a "Show all" toggle expands every property. All fields are editable inline — changes apply live and are tracked.
- **Position section overhaul** — the Position section now exposes a CSS position type dropdown (static / relative / absolute / fixed / sticky), T/R/B/L offset fields (shown only when the element is out of flow), and a z-index field, all editable.
- **Position badge** — when an element is `position: absolute`, `fixed`, or `sticky`, a coloured chip appears on the element label row (amber / red / purple). Makes it impossible to accidentally break a positioned layout without noticing.
- **Pseudo-element scrim support** — detects `::before` and `::after` pseudo-elements with a visible background and exposes an inline colour picker under the Fill section. Changes are written as `[data-redlyne-id]::before { background-color: … !important }` and tracked in the prompt as `::before:background-color`.
- **Image filename in prompt** — when replacing an `<img>` source from a local file upload, the prompt now records `url("filename.ext")` instead of a truncated base64 blob.
- **Margin editing** in both the Layout (block) and Auto layout (flex) sections — four editable T/R/B/L fields alongside padding.
- **Flow buttons** in the Layout section — clicking a direction also sets `display: flex` on plain divs in one click.
- **Store description** set to: "Edit any web page with Figma-style controls, then copy every change as one prompt for Claude Code or Codex." (107 chars).

### Fixed

- `position`, `top`, `right`, `bottom`, `left`, and `z-index` promoted from the Code tab into the Design tab Position section.
- Stroke side-select dropdown now correctly responds to clicks inside the shadow DOM (composedPath fix).
- Setting a single stroke side (Top/Right/Bottom/Left) zeros all other sides; Custom keeps them independent.
- Fill section no longer shows a duplicate text-colour row.
- Opacity no longer shows 25500% — fixed regex for `rgba()` vs `rgb()` in FillSection and ColorField.
- Stroke reads switched from shorthand (`border-width`) to longhands (`border-top-width` etc.) — Chrome does not return shorthand computed values.

## [0.0.2] — 2026-11-12

### Added

- **Compact prompt format** (new default) — groups elements by source file, one line per change, no table. ~6–7× shorter than the Detailed format, so the agent reads less and costs fewer tokens.
- **Prompt format setting** — switch between Compact (default) and Detailed in the ⚙ settings panel.
- **Rules setting** — three options:
  - *Short* (default): a one-paragraph rules block included in every paste.
  - *Installed*: a single line (`Follow the Redlyne rules. Reply with one line per file.`) once the rules are installed in the agent once.
  - *Full*: the original 11-rule block.
- **Copy setup prompt** — copies a one-time prompt to paste into Claude Code or Codex. Claude Code creates `.claude/skills/redlyne/SKILL.md`; Codex adds a section to `AGENTS.md`. After confirming it worked, click "Yes — switch to Installed" to stop embedding rules in every paste.
- **Tailwind class suggestions** — when Tailwind is detected and a class on the element sets the changed property, the compact output includes `[rounded-[12px] → rounded-none]` so the agent knows exactly which class to change. Toggle off in settings.
- **Shorthand merging** — when all four sides of padding, margin, border-radius, etc. change to the same value, the prompt collapses them to one line (`border-radius: 12px → 0`) instead of four.
- **Token count** — estimated token count (`~130 tokens`) shown next to Copy changes before the user pastes.
- **Token guidance hints** — tips for batching changes, warnings when elements have no source location, and a warning above ~4,000 tokens.
- **Search hint** — compact format picks the 2–4 most distinctive classes (preferring arbitrary-value classes like `w-[300px]`) as a `find:` hint so the agent can locate elements without a source file.
- **Direct text extraction** — `text:` field now uses the element's own direct text nodes only, not descendants.
- Settings (gear icon, header) — format, rules mode, and Tailwind hints all persist across sessions via `localStorage`.
- 63 unit tests covering shorthand merging, search hint selection, Tailwind suggestions, grouping by file, omitted defaults, all three Rules options, and a golden compact output test.

### Fixed

- `@import` rules stripped before injecting CSS into `adoptedStyleSheets` — eliminates the "import rules are not allowed here" extension error.
- Deselect button now uses a distinct icon (⊖) so it no longer clashes with the Close (×) button.
- Arrow key increment/decrement on all numeric input fields.
- Font weight dropdown height aligned to match other controls.
- Opacity display capped at 100% (regex fix for `rgb()` vs `rgba()`).
- Corner radius section now appears before Blend mode in the Design panel.
- Rotation button now rotates 90° clockwise on each click instead of resetting.

---

## [0.0.1] — 2026-11-11

Initial open-source release of **Redlyne by Ola Fakomi** under AGPL-3.0.

### Added

- Hover and click element selection with a Figma-style blue outline.
- Property panel: Auto Layout, Size, Spacing (margin), Fill, Typography, Corner radius, Stroke, Effects.
- Live CSS preview via a constructable stylesheet — never touches app code.
- Changes tab with per-change and per-element revert, plus Cmd/Ctrl+Z undo.
- **Copy changes** — one click copies a Markdown prompt with each element's location and exact before/after values.
- **Clear previews** — removes all previews and clears the change list.
- Prompt injection sanitization for all page-derived strings (SEC-1).
- Fixture app: `fixtures/react-vite-tailwind` (React 19, Vite, Tailwind CSS).
- Stable manifest key so the extension ID stays fixed across installs.
- Version number displayed in the panel footer.
- GitHub Action that builds and zips the extension on each `v*` tag.
- AGPL-3.0 license.
