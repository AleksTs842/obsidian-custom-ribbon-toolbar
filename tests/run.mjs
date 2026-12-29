import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workerSourcePlugin } from '../build/worker-source.mjs';
import './i18n-source.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const testsDir = join(root, 'tests');
const outdir = join(testsDir, '.build');
mkdirSync(outdir, { recursive: true });

const entries = [
  'format.test',
  'color.test',
  'color-picker.test',
  'availability.test',
  'span.test',
  'fonts.test',
  'font-picker.test',
  'case.test',
  'insert.test',
  'insert-link.test',
  'code-block-remove.test',
  'callouts.test',
  'lines.test',
  'transform.test',
  'markdown-ranges.test',
  'scope.test',
  'params.test',
  'run-transform.test',
  'editor-safety.test',
  'regex-worker.test',
  'line-helpers.test',
  'dates.test',
  'extract.test',
  'replace.test',
  'wrap.test',
  'dedupe.test',
  'join-split.test',
  'transliterate.test',
  'link-convert.test',
  'link-cleanup.test',
  'link-at-cursor.test',
  'link-context-menu.test',
  'chain-registry.test',
  'typography.test',
  'chains-examples.test',
  'chains-run.test',
  'chains-transfer.test',
  'chain-picker.test',
  'chains-ui.test',
  'table.test',
  'table-context.test',
  'table-sort.test',
  'cleanup.test',
  'config.test',
  'config-safety.test',
  'reading-exclusions.test',
  'floating.test',
  'palette.test',
  'search-settings.test',
  'dom.test',
  'main.test',
  'lifecycle.test',
  'multi-window.test',
  'editor-updates.test',
  'settings-save.test',
  'localization-ui.test',
];

for (const entry of entries) {
  const outfile = join(outdir, `${entry}.cjs`);
  await build({
    entryPoints: [join(testsDir, `${entry}.ts`)],
    bundle: true,
    plugins: [workerSourcePlugin],
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile,
    external: ['obsidian', 'jsdom'],
    alias: {
      obsidian: join(testsDir, 'obsidian-stub.ts'),
    },
    logLevel: 'info',
  });

  const result = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
