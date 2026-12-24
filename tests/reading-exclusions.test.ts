import assert from 'node:assert/strict';
import type { App, TFile } from 'obsidian';
import {
  CUSTOM_RIBBON_TOOLBAR_PROPERTY,
  isNoteExcluded,
  isPathInExcludedFolder,
  isReadingBarExcluded,
  listExcludedNotes,
  normalizeExcludedFolder,
  renameExcludedFolder,
  toggleNoteExclusion,
} from '../src/utils/reading-exclusions';

async function main(): Promise<void> {
  assert.equal(normalizeExcludedFolder('\\Dashboards\\'), 'Dashboards');
  assert.equal(normalizeExcludedFolder('/A//B/'), 'A/B');
  assert.equal(normalizeExcludedFolder(''), '');
  assert.equal(normalizeExcludedFolder('..'), '');
  assert.equal(normalizeExcludedFolder('A/../B'), '');
  assert.equal(normalizeExcludedFolder('A\\..\\B'), '');
  assert.equal(normalizeExcludedFolder('/'), '');
  assert.equal(normalizeExcludedFolder('  /Cafe\u0301//My\u00a0notes/  '), 'Café/My notes');

  const folders = ['Dashboards', 'Projects/Home'];
  assert.equal(isPathInExcludedFolder('Dashboards/Home.md', folders), true);
  assert.equal(isPathInExcludedFolder('Dashboards2/Home.md', folders), false);
  assert.equal(isPathInExcludedFolder('Projects/Home/Sub/Note.md', folders), true);
  assert.equal(isPathInExcludedFolder('Projects/Home.md', folders), false);
  assert.equal(isPathInExcludedFolder('Dashboards\\Home.md', folders), true);
  assert.equal(isPathInExcludedFolder('Other/Note.md', folders), false);
  assert.equal(isPathInExcludedFolder('Cafe\u0301/My\u00a0notes/Note.md', ['Café/My notes']), true);
  assert.equal(isPathInExcludedFolder('Café/My notes/Note.md', ['Cafe\u0301/My\u00a0notes']), true);

  assert.deepEqual(renameExcludedFolder(folders, 'Dashboards', 'Board'), ['Board', 'Projects/Home']);
  assert.deepEqual(renameExcludedFolder(folders, 'Projects', 'Work'), ['Dashboards', 'Work/Home']);
  assert.equal(renameExcludedFolder(folders, 'Other', 'X'), null);
  assert.deepEqual(renameExcludedFolder(['Cafe\u0301/My\u00a0notes'], 'Café', 'Work\\Notes'), ['Work/Notes/My notes']);

  const makeApp = (value: unknown): App => ({
    metadataCache: {
      getFileCache: () => ({
        frontmatter: value === undefined ? {} : { 'custom-ribbon-toolbar': value },
      }),
    },
    vault: { getMarkdownFiles: () => [] },
  }) as unknown as App;
  const file = { path: 'Dashboards/Home.md' } as TFile;

  assert.equal(isNoteExcluded(makeApp(false), file), true);
  assert.equal(isNoteExcluded(makeApp('false'), file), true);
  assert.equal(isNoteExcluded(makeApp(true), file), false);
  assert.equal(isNoteExcluded(makeApp(undefined), file), false);

  assert.equal(isReadingBarExcluded(makeApp(true), ['Dashboards'], file), true);
  assert.equal(isReadingBarExcluded(makeApp(false), [], file), true);
  assert.equal(isReadingBarExcluded(makeApp(false), ['Other'], file), true);
  assert.equal(isReadingBarExcluded(makeApp(undefined), ['Other'], file), false);

  const first = { path: 'B.md' } as TFile;
  const second = { path: 'A.md' } as TFile;
  const listApp = {
    metadataCache: {
      getFileCache: (item: TFile) => ({
        frontmatter: item === second ? { 'custom-ribbon-toolbar': false } : {},
      }),
    },
    vault: { getMarkdownFiles: () => [first, second] },
  } as unknown as App;
  assert.deepEqual(listExcludedNotes(listApp).map(item => item.path), ['A.md']);

  // metadataCache intentionally keeps the original snapshot and never sees either write.
  const originalFrontmatter: Record<string, unknown> = { title: 'Toggle' };
  const frontmatter: Record<string, unknown> = { ...originalFrontmatter };
  let callbacks = 0;
  const toggleApp = {
    metadataCache: {
      getFileCache: () => ({ frontmatter: originalFrontmatter }),
    },
    fileManager: {
      processFrontMatter: async (_target: TFile, callback: (fm: Record<string, unknown>) => void) => {
        callbacks += 1;
        callback(frontmatter);
      },
    },
  } as unknown as App;
  const toggleFile = { path: 'Toggle.md' } as TFile;

  assert.equal(await toggleNoteExclusion(toggleApp, toggleFile), true);
  assert.equal(callbacks, 1);
  assert.equal(frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY], false);
  assert.equal(frontmatter.title, 'Toggle');
  assert.equal(await toggleNoteExclusion(toggleApp, toggleFile), false);
  assert.equal(callbacks, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(frontmatter, CUSTOM_RIBBON_TOOLBAR_PROPERTY), false);
  assert.equal(frontmatter.title, 'Toggle');
  assert.deepEqual(frontmatter, originalFrontmatter);

  const stringFrontmatter: Record<string, unknown> = {
    title: 'Toggle',
    [CUSTOM_RIBBON_TOOLBAR_PROPERTY]: ' FALSE ',
  };
  const stringToggleApp = {
    fileManager: {
      processFrontMatter: async (_target: TFile, callback: (fm: Record<string, unknown>) => void) => {
        callback(stringFrontmatter);
      },
    },
  } as unknown as App;
  assert.equal(await toggleNoteExclusion(stringToggleApp, toggleFile), false);
  assert.deepEqual(stringFrontmatter, { title: 'Toggle' });

  console.log('ALL READING EXCLUSION TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
