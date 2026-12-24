import assert from 'node:assert/strict';
import type { App } from 'obsidian';
import {
  convertMarkdownLinks,
  convertWikiLinks,
  createVaultLinkResolver,
  markdownLinksToWikiAction,
  wikiLinksToMarkdownAction,
  type LinkResolver,
} from '../src/actions/link-convert';
import type { TransformScope } from '../src/actions/transform';
import type { BuiltinContext } from '../src/actions/builtin';

function scope(text: string): TransformScope {
  return {
    kind: 'document-body',
    fullText: text,
    from: 0,
    to: text.length,
    text,
  };
}

// Markdown links to wiki links
async function main(): Promise<void> {
assert.equal(convertMarkdownLinks('[Note](Note.md)').text, '[[Note]]');
assert.equal(
  convertMarkdownLinks('[text](folder/Note.md)').text,
  '[[folder/Note|text]]',
);
assert.equal(
  convertMarkdownLinks('[Heading](Note.md#Heading)').text,
  '[[Note#Heading|Heading]]',
);
assert.equal(convertMarkdownLinks('[Heading](#Heading)').text, '[[#Heading]]');
assert.equal(
  convertMarkdownLinks('[Block](Note.md#^abc)').text,
  '[[Note#^abc|Block]]',
);
assert.equal(
  convertMarkdownLinks('[My Note](My%20Note.md)').text,
  '[[My Note]]',
);
assert.equal(
  convertMarkdownLinks('[a|b](Note.md)').text,
  '[[Note|a\\|b]]',
);
assert.equal(
  convertMarkdownLinks('![alt](pic.png)').text,
  '![[pic.png]]',
);

// External links, titles and escaped brackets are left alone
assert.equal(
  convertMarkdownLinks('[site](https://example.com)').text,
  '[site](https://example.com)',
);
const titled = convertMarkdownLinks('[text](Note.md "title")');
assert.equal(titled.text, '[text](Note.md "title")');
assert.equal(titled.converted, 0);
assert.equal(titled.skipped, 1);
assert.equal(convertMarkdownLinks('\\[text](Note.md)').text, '\\[text](Note.md)');

// Nested syntaxes are not converted inside each other
assert.equal(
  convertWikiLinks('[label [[Note]]](Outer.md)').text,
  '[label [[Note]]](Outer.md)',
);

// Wiki links to Markdown links
assert.equal(convertWikiLinks('[[Note]]').text, '[Note](Note.md)');
assert.equal(convertWikiLinks('[[Note|Alias]]').text, '[Alias](Note.md)');
assert.equal(
  convertWikiLinks('[[Note#Heading]]').text,
  '[Note > Heading](Note.md#Heading)',
);
assert.equal(convertWikiLinks('[[#Heading]]').text, '[Heading](#Heading)');
assert.equal(
  convertWikiLinks('[[folder/Note]]').text,
  '[folder/Note](folder/Note.md)',
);
assert.equal(convertWikiLinks('[[Note.md]]').text, '[Note](Note.md)');
assert.equal(convertWikiLinks('![[pic.png]]').text, '![pic.png](pic.png)');
assert.equal(convertWikiLinks('![[Note]]').text, '[Note](Note.md)');
assert.equal(
  convertWikiLinks('[[My Note]]').text,
  '[My Note](My%20Note.md)',
);
assert.equal(
  convertWikiLinks('[[My Note]]', { markdownPathStyle: 'angle' }).text,
  '[My Note](<My Note.md>)',
);
assert.equal(
  convertWikiLinks('[[Note#Heading]]', { headingText: 'path' }).text,
  '[Note](Note.md#Heading)',
);
assert.equal(
  convertWikiLinks('[[Note#Heading]]', { headingText: 'heading' }).text,
  '[Heading](Note.md#Heading)',
);

// Markdown and wiki links in table rows keep pipes escapable
assert.equal(
  convertMarkdownLinks('| [Text](Note.md) |').text,
  '| [[Note\\|Text]] |',
);
assert.equal(
  convertWikiLinks('| [[Note\\|Alias]] |').text,
  '| [Alias](Note.md) |',
);

// Vault resolver: canonical headings, relative paths and skipped unresolved links
const resolver: LinkResolver = {
  resolve(path) {
    if (path === 'Note') {
      return {
        wikiPath: 'Note',
        markdownPath: '../folder/Note.md',
        isNote: true,
        headings: ['Real Heading'],
      };
    }
    if (path === 'folder/Target') {
      return {
        wikiPath: 'Target',
        markdownPath: '../folder/Target.md',
        isNote: true,
        headings: [],
      };
    }
    return null;
  },
};
assert.equal(
  convertWikiLinks('[[Note#real heading]]', { resolver }).text,
  '[Note > Real Heading](../folder/Note.md#Real%20Heading)',
);
assert.equal(
  convertMarkdownLinks('[Text](folder/Target.md)', { resolver }).text,
  '[[Target|Text]]',
);
const unresolved = convertWikiLinks('[[Missing]] and [[Note]]', { resolver });
assert.equal(unresolved.text, '[[Missing]] and [Note](../folder/Note.md)');
assert.equal(unresolved.converted, 1);
assert.equal(unresolved.skipped, 1);

// createVaultLinkResolver uses the metadata cache
const fakeApp = {
  metadataCache: {
    getFirstLinkpathDest(linkpath: string, sourcePath: string) {
      assert.equal(linkpath, 'Note');
      assert.equal(sourcePath, 'notes/source.md');
      return { path: 'folder/Note.md', extension: 'md' };
    },
    fileToLinktext(file: { path: string }, sourcePath: string, omitMd: boolean) {
      assert.equal(file.path, 'folder/Note.md');
      assert.equal(sourcePath, 'notes/source.md');
      assert.equal(omitMd, true);
      return 'Note';
    },
    getFileCache() {
      return { headings: [{ heading: 'Real Heading', level: 2 }] };
    },
  },
} as unknown as App;
assert.deepEqual(createVaultLinkResolver(fakeApp, 'notes/source.md').resolve('Note'), {
  wikiPath: 'Note',
  markdownPath: '../folder/Note.md',
  isNote: true,
  headings: ['Real Heading'],
});

const lookedUp: Array<[string, string]> = [];
const unicodeApp = {
  metadataCache: {
    getFirstLinkpathDest(linkpath: string, sourcePath: string) {
      lookedUp.push([linkpath, sourcePath]);
      return null;
    },
  },
} as unknown as App;
const unicodeResolver = createVaultLinkResolver(unicodeApp, 'notes\\Cafe\u0301\u00a0source.md');
unicodeResolver.resolve('folder\\Cafe\u0301\u00a0note.md');
unicodeResolver.resolve('');
assert.deepEqual(lookedUp, [
  ['folder/Café note', 'notes/Café source.md'],
  ['', 'notes/Café source.md'],
]);

// Toolbar commands use the link settings and the vault resolver
function contextFor(useVault: boolean): BuiltinContext {
  return {
    app: fakeApp,
    plugin: {
      settings: {
        links: {
          useVault,
          markdownPathStyle: 'angle',
          headingText: 'path',
        },
      },
    },
    view: { file: { path: 'notes/source.md' } },
  } as unknown as BuiltinContext;
}

const contextual = wikiLinksToMarkdownAction.contextTransform!(
  contextFor(true),
  scope('[[Note#real heading]]'),
  {},
);
assert.equal(contextual.text, '[Note](<../folder/Note.md#Real Heading>)');

const plainContext = wikiLinksToMarkdownAction.contextTransform!(
  contextFor(false),
  scope('[[Note#real heading]]'),
  {},
);
assert.equal(plainContext.text, '[Note](<Note.md#real heading>)');

// Scope transforms protect code, frontmatter, math and comments
const markdownText = [
  '---',
  'related: "[Front](Front.md)"',
  '---',
  '`[inline](Inline.md)`',
  '',
  '```',
  '[fenced](Fenced.md)',
  '```',
  '',
  '%%[comment](Comment.md)%%',
  '',
  '$[math](Math.md)$',
  '',
  '[Real](Real.md)',
].join('\n');
const markdownResult = await markdownLinksToWikiAction.transform(scope(markdownText), {});
assert.equal(markdownResult.ok, true);
assert.equal(markdownResult.changed, true);
assert.equal(markdownResult.stats.links, 1);
assert.equal(
  markdownResult.text,
  markdownText.replace('[Real](Real.md)', '[[Real]]'),
);

const wikiText = [
  '`[[Inline]]`',
  '',
  '```',
  '[[Fenced]]',
  '```',
  '',
  '%%[[Comment]]%%',
  '',
  '[[Real]]',
].join('\n');
const wikiResult = await wikiLinksToMarkdownAction.transform(scope(wikiText), {});
assert.equal(wikiResult.ok, true);
assert.equal(wikiResult.changed, true);
assert.equal(wikiResult.stats.links, 1);
assert.equal(
  wikiResult.text,
  wikiText.replace('[[Real]]', '[Real](Real.md)'),
);

// No matches are reported without changes
const emptyResult = await markdownLinksToWikiAction.transform(scope('plain text'), {});
assert.equal(emptyResult.ok, true);
assert.equal(emptyResult.changed, false);
assert.equal(emptyResult.stats.count, 0);

console.log('ALL LINK CONVERT TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
