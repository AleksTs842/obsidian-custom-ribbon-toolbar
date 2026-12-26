import esbuild from 'esbuild';
import process from 'process';
import { readFileSync } from 'node:fs';
import { workerSourcePlugin } from './build/worker-source.mjs';

const production = process.argv[2] === 'production';
const normalizeNotice = value => value.replace(/\r\n/g, '\n').trim();
const license = ['LICENSE', 'THIRD_PARTY_NOTICES.md']
  .map(file => normalizeNotice(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')))
  .join('\n\n---\n\n');

const context = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  plugins: [workerSourcePlugin],
  external: [
    'obsidian',
    'electron',
    '@codemirror/autocomplete',
    '@codemirror/collab',
    '@codemirror/commands',
    '@codemirror/language',
    '@codemirror/lint',
    '@codemirror/search',
    '@codemirror/state',
    '@codemirror/view',
    '@lezer/common',
    '@lezer/highlight',
    '@lezer/lr',
  ],
  format: 'cjs',
  banner: { js: `/*!\n${license}\n*/` },
  target: 'es2018',
  logLevel: 'info',
  sourcemap: production ? false : 'inline',
  treeShaking: true,
  outfile: 'main.js',
  minify: production,
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
