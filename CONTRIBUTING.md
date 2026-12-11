# Contributing to Redlyne

Thank you for your interest in contributing to Redlyne by Ola Fakomi.

## Before you start

- Open an issue to discuss any significant change before writing code.
- For small fixes (typos, one-line bugs), a pull request on its own is fine.

## Setup

```bash
# 1. Clone and install
git clone https://github.com/YOUR_USERNAME/redlyne.git
cd redlyne
pnpm install

# 2. Build the extension
pnpm build

# 3. Load in Chrome
# Open chrome://extensions, enable Developer mode, click Load unpacked,
# select the output/chrome-mv3 folder.

# 4. Run the fixture app (a React + Vite + Tailwind demo page)
cd fixtures/react-vite-tailwind
pnpm install
pnpm dev
# Open http://localhost:5173 with Redlyne loaded.

# 5. Watch mode (auto-rebuilds on save)
cd ../..
pnpm dev
```

### Testing a branch next to an installed Redlyne

```bash
pnpm build:test
```

This builds whatever branch is checked out into `output/test/chrome-mv3`. Load that folder
unpacked once. It can sit next to an installed Redlyne without clashing:

- yellow **TEST** icon, and a TEST badge in the panel header
- the branch and commit in its name (`*` means it was built with uncommitted changes)
- its own shortcut, Alt+Shift+T

After switching branches or making changes, run `pnpm build:test` again and click the reload
icon on its card in `chrome://extensions`. The folder stays the same, so you never load it again.

## Run tests

```bash
pnpm test
```

Tests live in `tests/`. Add a test for any new prompt-generation logic.

### End-to-end checks

```bash
pnpm test:e2e
```

Builds the test extension, starts the demo app, and drives the real panel on its Lab page
(`http://localhost:5173/?tab=lab` when you run `pnpm demo`): fills, strokes, text color,
pseudo-elements, undo, the + buttons, and the copied prompt. Add `HEADED=1` to watch it.
The checks are in `e2e/lab.mjs` and the page in `fixtures/react-vite-tailwind/src/components/TestLab.tsx`.
When you add a feature, add a specimen to the Lab page and a check for it.

First time only: `pnpm --dir fixtures/react-vite-tailwind install` and
`pnpm exec playwright install chromium`.

## Code style

- TypeScript strict mode is on.
- React components live in `src/panel/`.
- Engine logic (CSS preview, change tracking) lives in `src/engine/`.
- The prompt generator lives in `src/prompt/generator.ts` — this is the most important file to keep correct.
- No network calls, ever. Everything stays in the browser.

## Submitting a pull request

1. Fork the repo and create a branch from `main`.
2. Make your changes and add or update tests if relevant.
3. Run `pnpm test` and confirm it passes.
4. Open a pull request with a clear description of what changed and why.
5. Keep pull requests focused — one concern per PR.

## Commit messages

Use short, plain-English imperative sentences: `Fix padding section crash`, `Add opacity control`.

## License

By contributing, you agree that your contributions will be licensed under the AGPL-3.0-or-later license.

## Releasing

1. Move the `## [Unreleased]` entries in `CHANGELOG.md` under a new `## [x.y.z] — YYYY-MM-DD` heading.
2. Set the same version in `package.json` and `wxt.config.ts`.
3. Commit, then tag and push: `git tag vx.y.z && git push origin main vx.y.z`.

The Release workflow runs the tests, builds the zip and publishes a GitHub release whose notes are that `CHANGELOG.md` section (`scripts/release-notes.sh`). It fails if the section is missing.
