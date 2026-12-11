import { defineConfig } from 'wxt';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * `pnpm build:test` makes a side-by-side test build in output/test/chrome-mv3:
 * yellow TEST icon, the git branch in its name, its own shortcut, and a badge
 * in the panel, so it can't be mistaken for an installed Redlyne.
 */
const TEST = process.env.REDLYNE_TEST === '1';

function git(cmd: string): string {
  try { return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return ''; }
}

const branch = TEST ? git('rev-parse --abbrev-ref HEAD') || 'unknown' : '';
const sha = TEST ? git('rev-parse --short HEAD') : '';
const dirty = TEST && git('status --porcelain') !== '';
/** e.g. "fix/prompt-from-values @ 7059937*" (* = built with uncommitted changes) */
const testLabel = TEST ? `${branch} @ ${sha}${dirty ? '*' : ''}` : '';
const TEST_ICONS = resolve(__dirname, 'scripts/test-icons');

export default defineConfig({
  extensionApi: 'chrome',
  manifest: {
    name: TEST ? `Redlyne TEST · ${branch}`.slice(0, 75) : 'Redlyne',
    ...(TEST && { version_name: `test ${testLabel}` }),
    description: 'Edit any web page with Figma-style controls, then copy every change as one prompt for Claude Code or Codex.',
    version: '0.0.4',
    // Note: the `key` field is intentionally omitted here — CWS rejects uploads containing it.
    // For local developer installs with a stable ID, add the key back manually or use a separate config.
    permissions: ['clipboardWrite'],
    host_permissions: ['<all_urls>'],
    icons: {
      '16':  'icon-16.png',
      '32':  'icon-32.png',
      '48':  'icon-48.png',
      '128': 'icon-128.png',
    },
    action: {
      default_title: TEST ? `Redlyne TEST · ${testLabel} (Alt+Shift+T)` : 'Toggle Redlyne (Alt+Shift+D)',
      default_icon: {
        '16':  'icon-16.png',
        '32':  'icon-32.png',
        '48':  'icon-48.png',
        '128': 'icon-128.png',
      },
    },
    commands: {
      '_execute_action': {
        suggested_key: TEST
          ? { default: 'Alt+Shift+T', mac: 'Alt+Shift+T' }
          : { default: 'Alt+Shift+D', mac: 'Alt+Shift+D' },
        description: 'Toggle Redlyne panel',
      },
    },
  },
  srcDir: 'src',
  outDir: TEST ? 'output/test' : 'output',
  imports: false,
  vite: () => ({
    define: { __REDLYNE_TEST_LABEL__: JSON.stringify(testLabel) },
  }),
  hooks: {
    // Swap in the yellow TEST icons for test builds only.
    'build:publicAssets': (_wxt, files) => {
      if (!TEST) return;
      for (const f of files) {
        const m = /^icon-(\d+)\.png$/.exec(f.relativeDest);
        if (m && 'absoluteSrc' in f) f.absoluteSrc = `${TEST_ICONS}/icon-${m[1]}.png`;
      }
    },
  },
});
