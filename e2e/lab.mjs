/**
 * End-to-end checks: loads the test build of the extension in Chromium, opens
 * the demo app's Lab page, drives the real panel, and checks the page, the
 * Changes tab and the copied prompt.
 *
 *   pnpm test:e2e            (builds the test extension first)
 *   HEADED=1 pnpm test:e2e   (watch it run)
 *
 * Needs the demo app's packages (pnpm demo once) and a Playwright Chromium
 * (pnpm exec playwright install chromium) or any Chromium Playwright has
 * downloaded before.
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXT = join(ROOT, 'output/test/chrome-mv3');
const FIXTURE = join(ROOT, 'fixtures/react-vite-tailwind');
const PORT = Number(process.env.LAB_PORT ?? 5297);
const LAB = `http://localhost:${PORT}/?tab=lab`;

// ── Setup ────────────────────────────────────────────────────────────────────

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const own = chromium.executablePath();
  if (existsSync(own)) return own;
  // Fall back to any Chromium an earlier Playwright version downloaded.
  const cache = process.platform === 'darwin'
    ? join(homedir(), 'Library/Caches/ms-playwright')
    : process.platform === 'win32'
      ? join(homedir(), 'AppData/Local/ms-playwright')
      : join(homedir(), '.cache/ms-playwright');
  const dirs = existsSync(cache) ? readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    for (const rel of [
      'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-linux64/chrome',
      'chrome-win64/chrome.exe',
    ]) {
      const p = join(cache, d, rel);
      if (existsSync(p)) return p;
    }
  }
  throw new Error('No Chromium found. Run: pnpm exec playwright install chromium');
}

async function startLab() {
  if (!existsSync(join(FIXTURE, 'node_modules'))) {
    throw new Error('The demo app has no packages yet. Run: pnpm --dir fixtures/react-vite-tailwind install');
  }
  const server = spawn('pnpm', ['exec', 'vite', '--port', String(PORT), '--strictPort'], {
    cwd: FIXTURE, stdio: 'ignore', detached: process.platform !== 'win32',
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(LAB)).ok) return server; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 250));
  }
  stopLab(server);
  throw new Error(`The demo app did not start on port ${PORT}`);
}

function stopLab(server) {
  try { process.kill(-server.pid); } catch { try { server.kill(); } catch { /* gone */ } }
}

async function openPanel(ctx) {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10_000 });
  const page = await ctx.newPage();
  await page.goto(LAB);
  await page.getByTestId('fill-tailwind').waitFor();
  await page.bringToFront();
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE' });
  });
  await page.waitForSelector('redlyne-panel', { state: 'attached' });
  await page.waitForTimeout(300);
  return page;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const panel = page => page.locator('redlyne-panel');
const label = (page, name) => panel(page).getByRole('button', { name, exact: true });

async function select(page, testId) {
  const el = page.getByTestId(testId);
  await el.scrollIntoViewIfNeeded();
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  const box = await el.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(250);
  await panel(page).getByRole('tab', { name: /Design/ }).click();
}

/** Type a color into the picker, opening it from `swatch` first if it is closed. */
async function typeColor(page, hex, swatch = 'Edit fill') {
  if (!(await panel(page).locator('input[aria-label^="Color value"]').count())) {
    await label(page, swatch).click();
  }
  const input = panel(page).locator('input[aria-label^="Color value"]').first();
  await input.click();
  await input.fill(hex);
  await input.press('Enter');
  await page.waitForTimeout(150);
}

/** Close any open picker by toggling its swatch. */
async function closePicker(page, swatchName) {
  if (await panel(page).locator('input[aria-label^="Color value"]').count()) {
    await label(page, swatchName).click();
  }
}

const css = (page, testId, prop, pseudo = null) =>
  page.getByTestId(testId).evaluate((e, [p, ps]) => getComputedStyle(e, ps).getPropertyValue(p), [prop, pseudo]);

async function changesText(page) {
  await panel(page).getByRole('tab', { name: /Changes/ }).click();
  await page.waitForTimeout(150);
  const text = await panel(page).locator('.redlyne-root').first().innerText();
  await panel(page).getByRole('tab', { name: /Design/ }).click();
  return text.replace(/\s+/g, ' ');
}

async function copiedPrompt(page) {
  await panel(page).getByRole('button', { name: /Copy changes/ }).click();
  await page.waitForTimeout(200);
  return page.evaluate(() => navigator.clipboard.readText());
}

async function undo(page) {
  await page.mouse.click(5, 5); // focus the page, not an input
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await page.waitForTimeout(150);
}

async function clearAll(page) {
  const clear = panel(page).getByRole('button', { name: /^Clear$/ });
  if (await clear.isEnabled().catch(() => false)) await clear.click();
  await page.waitForTimeout(100);
}

// ── Checks ───────────────────────────────────────────────────────────────────

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

function expect(actual, expected, what) {
  const ok = expected instanceof RegExp ? expected.test(actual) : actual === expected;
  if (!ok) throw new Error(`${what}: expected ${expected}, got ${JSON.stringify(actual)}`);
}

check('Fill: From names the Tailwind class, values in hex', async page => {
  await select(page, 'fill-tailwind');
  await typeColor(page, '10B981');
  expect(await css(page, 'fill-tailwind', 'background-color'), 'rgb(16, 185, 129)', 'page fill');
  expect(await changesText(page), /bg-red-500 \(#ef4444\) → #10b981/, 'Changes tab');
});

check('Undo: steps back one edit at a time', async page => {
  // continues from the previous check: fill is #10b981
  await typeColor(page, '3B82F6');
  expect(await css(page, 'fill-tailwind', 'background-color'), 'rgb(59, 130, 246)', 'after 2nd edit');
  await undo(page);
  expect(await css(page, 'fill-tailwind', 'background-color'), 'rgb(16, 185, 129)', 'after 1st undo');
  expect(await changesText(page), /→ #10b981/, 'Changes tab after 1st undo');
  await undo(page);
  expect(await css(page, 'fill-tailwind', 'background-color'), 'rgb(239, 68, 68)', 'after 2nd undo');
  expect(await changesText(page), /^(?!.*background-color)/, 'no change left');
});

check('Undo: a whole drag on the color picker is one step', async page => {
  await select(page, 'fill-inline');
  await label(page, 'Edit fill').click();
  const canvas = panel(page).locator('[aria-label="Saturation and brightness"]').first();
  const b = await canvas.boundingBox();
  await page.mouse.move(b.x + 10, b.y + 10);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + 10 + i * 8, b.y + 10 + i * 4);
  await page.mouse.up();
  expect(await css(page, 'fill-inline', 'background-color') !== 'rgb(34, 197, 94)', true, 'drag changed the fill');
  await undo(page);
  expect(await css(page, 'fill-inline', 'background-color'), 'rgb(34, 197, 94)', 'one undo restores the original');
  await closePicker(page, 'Edit fill');
});

check('Fill: setting the original value back leaves no change', async page => {
  await select(page, 'fill-tailwind');
  await typeColor(page, '10B981');
  await typeColor(page, 'EF4444');
  expect(await changesText(page), /^(?!.*background-color)/, 'no-op dropped');
  await closePicker(page, 'Edit fill');
});

check('Fill +: adds a fill to an element without one', async page => {
  await select(page, 'fill-none');
  await label(page, 'Add fill').click();
  expect(await css(page, 'fill-none', 'background-color'), 'rgb(217, 217, 217)', 'page fill');
  expect(await label(page, 'Add fill').isDisabled(), true, '+ disabled once there is a fill');
  expect(await changesText(page), /transparent → #d9d9d9/, 'Changes tab');
  await closePicker(page, 'Edit fill');
});

check('Fill +: one undo removes the added fill', async page => {
  await undo(page);
  expect(await css(page, 'fill-none', 'background-color'), 'rgba(0, 0, 0, 0)', 'fill gone');
});

check('Stroke +: adds a 1px black stroke', async page => {
  await select(page, 'stroke-none');
  await label(page, 'Add stroke').click();
  expect(await css(page, 'stroke-none', 'border-top-width'), '1px', 'width');
  expect(await css(page, 'stroke-none', 'border-top-style'), 'solid', 'style');
  expect(await css(page, 'stroke-none', 'border-top-color'), 'rgb(0, 0, 0)', 'color');
  await closePicker(page, 'Edit stroke color');
  await undo(page);
  expect(await css(page, 'stroke-none', 'border-top-width'), '0px', 'one undo removes the whole stroke');
});

check('Fill: hex written in CSS stays hex', async page => {
  await select(page, 'fill-hex');
  await typeColor(page, '000000');
  expect(await changesText(page), /lab-hex-fill \(#0ea5e9\) → #000000/, 'Changes tab');
  await closePicker(page, 'Edit fill');
});

check('Fill: token is kept as var()', async page => {
  await select(page, 'fill-token');
  await typeColor(page, '000000');
  expect(await changesText(page), /var\(--brand\)\) → #000000/, 'Changes tab');
  await closePicker(page, 'Edit fill');
});

check('Fill: hide is preview only and comes back', async page => {
  await select(page, 'fill-inline');
  await label(page, 'Hide fill').click();
  expect(await css(page, 'fill-inline', 'background-color'), 'rgba(0, 0, 0, 0)', 'hidden');
  await label(page, 'Show fill').click();
  expect(await css(page, 'fill-inline', 'background-color'), 'rgb(34, 197, 94)', 'shown again');
  expect(await changesText(page), /^(?!.*rgb\(34)/, 'hiding is not a change');
});

check('Pseudo-element: hide ::before and show it again', async page => {
  await select(page, 'pseudo');
  const hide = panel(page).getByRole('button', { name: /^Hide .*before/i }).first();
  await hide.click();
  expect(await css(page, 'pseudo', 'background-color', '::before'), 'rgba(0, 0, 0, 0)', '::before hidden');
  expect(await css(page, 'pseudo', 'background-color', '::after'), 'rgb(20, 184, 166)', '::after untouched');
  await panel(page).getByRole('button', { name: /^Show .*before/i }).first().click();
  expect(await css(page, 'pseudo', 'background-color', '::before'), 'rgb(244, 63, 94)', '::before back');
});

check('Text color: From names the Tailwind class in hex', async page => {
  await select(page, 'text-tailwind');
  await typeColor(page, 'DC2626', 'Edit text color');
  expect(await css(page, 'text-tailwind', 'color'), 'rgb(220, 38, 38)', 'page color');
  expect(await changesText(page), /text-gray-900 \(#111827\) → #dc2626/, 'Changes tab');
  await closePicker(page, 'Edit text color');
});

check('Prompt: copied text uses class names and hex', async page => {
  const prompt = await copiedPrompt(page);
  expect(prompt, /text-gray-900 \(#111827\)/, 'prompt names the class');
  expect(prompt, /#dc2626/, 'prompt has the new color in hex');
  expect(prompt, /^(?![\s\S]*\brgba?\()/, 'prompt has no rgb() colors');
});

// ── Run ──────────────────────────────────────────────────────────────────────

if (!existsSync(join(EXT, 'manifest.json'))) {
  console.error('No test build. Run: pnpm build:test');
  process.exit(1);
}

const server = await startLab();
const profile = mkdtempSync(join(tmpdir(), 'redlyne-e2e-'));
let failed = 0;
try {
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: findChromium(),
    headless: !process.env.HEADED,
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
  const page = await openPanel(ctx);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  for (const { name, fn } of checks) {
    try {
      await fn(page);
      console.log(`  ✓ ${name}`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${name}\n      ${e.message.split('\n')[0]}`);
      await page.keyboard.press('Escape').catch(() => {});
    }
  }
  if (errors.length) { failed++; console.log(`  ✗ page errors:\n      ${errors.join('\n      ')}`); }
  await ctx.close();
} finally {
  stopLab(server);
  rmSync(profile, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} of ${checks.length} checks failed` : `\nAll ${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
