import assert from 'node:assert/strict';
import type { App } from 'obsidian';
import {
  humanizeCalloutType,
  isStandardCalloutType,
  parseCalloutCss,
  scanCustomCallouts,
  standardCalloutChoices,
} from '../src/utils/callouts';

async function main(): Promise<void> {
  const parsed = parseCalloutCss(`
    /* [data-callout="commented"] { --callout-icon: lucide-x; } */
    .callout[data-callout="book-card"] {
      --callout-icon: lucide-book;
    }
    .callout[data-callout=poem],
    .callout[data-callout='film-strip'] {
      --callout-color: red;
    }
    .callout[data-callout="note"] {
      --callout-icon: lucide-pencil;
    }
    .callout[data-callout^="caption"] {
      --callout-icon: lucide-image;
    }
  `);
  assert.equal(parsed.get('book-card'), 'book');
  assert.equal(parsed.has('poem'), true);
  assert.equal(parsed.get('poem'), undefined);
  assert.equal(parsed.has('film-strip'), true);
  assert.equal(parsed.get('film-strip'), undefined);
  assert.equal(parsed.has('note'), true);
  assert.equal(parsed.has('commented'), false);
  assert.equal(parsed.has('caption-blue'), false);

  assert.equal(humanizeCalloutType('book-card'), 'Book Card');
  assert.equal(isStandardCalloutType('note'), true);
  assert.equal(isStandardCalloutType('summary'), true);
  assert.equal(isStandardCalloutType('book-card'), false);
  assert.deepEqual(
    standardCalloutChoices().map(choice => choice.type),
    [
      'note', 'abstract', 'info', 'todo', 'tip', 'success', 'question',
      'warning', 'failure', 'danger', 'bug', 'example', 'quote',
    ],
  );

  const enabledCss = `
    .callout[data-callout="book-card"] { --callout-icon: lucide-book; }
    .callout[data-callout="poem"] { }
    .callout[data-callout="note"] { }
  `;
  const disabledCss = '.callout[data-callout="hidden-card"] { }';
  const readPaths: string[] = [];
  const app = {
    vault: {
      configDir: '.obsidian',
      getConfig: () => 'snippets',
      adapter: {
        list: async () => ({
          files: [
            '.obsidian/snippets/enabled.css',
            '.obsidian/snippets/disabled.css',
          ],
          folders: [],
        }),
        read: async (path: string) => {
          readPaths.push(path);
          return path.endsWith('enabled.css') ? enabledCss : disabledCss;
        },
      },
    },
    customCss: {
      enabledSnippets: new Set(['enabled']),
    },
  } as unknown as App;

  const choices = await scanCustomCallouts(app, true);
  assert.deepEqual(
    choices.map(choice => [choice.type, choice.label, choice.icon]),
    [
      ['book-card', 'Book Card', 'book'],
      ['poem', 'Poem', 'paintbrush'],
    ],
  );
  assert.deepEqual(readPaths, ['.obsidian/snippets/enabled.css']);

  // A renamed configuration directory and user-defined snippet folders are normalized.
  for (const configured of ['custom\\Cafe\u0301\u00a0notes', '.config\\custom\\Cafe\u0301\u00a0notes']) {
    const listed: string[] = [];
    const read: string[] = [];
    const customApp = {
      vault: {
        configDir: '//.config//',
        getConfig: () => configured,
        adapter: {
          list: async (path: string) => {
            listed.push(path);
            return { files: ['.config\\custom\\Cafe\u0301\u00a0notes\\enabled.css'], folders: [] };
          },
          read: async (path: string) => { read.push(path); return enabledCss; },
        },
      },
      customCss: { enabledSnippets: new Set(['enabled']) },
    } as unknown as App;
    assert.equal((await scanCustomCallouts(customApp, true)).length, 2);
    assert.deepEqual(listed, ['.config/custom/Café notes']);
    assert.deepEqual(read, ['.config/custom/Café notes/enabled.css']);
  }

  for (const configured of [undefined, '../outside', '..\\outside']) {
    const listed: string[] = [];
    const customApp = {
      vault: {
        configDir: '.custom-config',
        getConfig: () => configured,
        adapter: {
          list: async (path: string) => { listed.push(path); return { files: [], folders: [] }; },
          read: async () => '',
        },
      },
      customCss: { enabledSnippets: new Set(['enabled']) },
    } as unknown as App;
    assert.deepEqual(await scanCustomCallouts(customApp, true), []);
    assert.deepEqual(listed, ['.custom-config/snippets']);
  }

  const fallbackFolders: string[] = [];
  const fallback = {
    vault: {
      configDir: '.custom-config',
      getConfig: () => 'missing',
      adapter: {
        list: async (path: string) => {
          fallbackFolders.push(path);
          if (path.endsWith('/missing')) throw new Error('Missing folder');
          return { files: [], folders: [] };
        },
        read: async () => '',
      },
    },
    customCss: { enabledSnippets: new Set(['enabled']) },
  } as unknown as App;
  assert.deepEqual(await scanCustomCallouts(fallback, true), []);
  assert.deepEqual(fallbackFolders, ['.custom-config/missing', '.custom-config/snippets']);

  const makeAdapterApp = (): { app: Record<string, unknown>; calls: { list: number; read: number } } => {
    const calls = { list: 0, read: 0 };
    const adapterApp: Record<string, unknown> = {
      vault: {
        configDir: '.obsidian',
        getConfig: () => 'snippets',
        adapter: {
          list: async () => {
            calls.list += 1;
            return { files: ['.obsidian/snippets/enabled.css'], folders: [] };
          },
          read: async () => {
            calls.read += 1;
            return enabledCss;
          },
        },
      },
    };
    return { app: adapterApp, calls };
  };

  // Unknown or empty enabled snippet lists return no custom choices without scanning.
  {
    const { app: noCssApp, calls } = makeAdapterApp();
    assert.deepEqual(await scanCustomCallouts(noCssApp as unknown as App, true), []);
    assert.deepEqual(calls, { list: 0, read: 0 });
    noCssApp['customCss'] = { enabledSnippets: new Set(['enabled']) };
    assert.deepEqual(await scanCustomCallouts(noCssApp as unknown as App), []);
    assert.deepEqual(calls, { list: 0, read: 0 }, 'the empty result is cached with the existing TTL');
  }
  {
    const { app: getterApp, calls } = makeAdapterApp();
    Object.defineProperty(getterApp, 'customCss', {
      get() {
        throw new Error('Private API unavailable');
      },
    });
    assert.deepEqual(await scanCustomCallouts(getterApp as unknown as App, true), []);
    assert.deepEqual(calls, { list: 0, read: 0 });
  }
  {
    const { app: enabledGetterApp, calls } = makeAdapterApp();
    Object.defineProperty(enabledGetterApp, 'customCss', {
      value: {
        get enabledSnippets() {
          throw new Error('enabledSnippets getter failed');
        },
      },
    });
    assert.deepEqual(await scanCustomCallouts(enabledGetterApp as unknown as App, true), []);
    assert.deepEqual(calls, { list: 0, read: 0 });
  }
  {
    const { app: iterableApp, calls } = makeAdapterApp();
    iterableApp['customCss'] = {
      enabledSnippets: {
        [Symbol.iterator]() {
          throw new Error('Iterable failed');
        },
      },
    };
    assert.deepEqual(await scanCustomCallouts(iterableApp as unknown as App, true), []);
    assert.deepEqual(calls, { list: 0, read: 0 });
  }
  {
    const { app: emptySetApp, calls } = makeAdapterApp();
    emptySetApp['customCss'] = { enabledSnippets: new Set() };
    assert.deepEqual(await scanCustomCallouts(emptySetApp as unknown as App, true), []);
    assert.deepEqual(calls, { list: 0, read: 0 });
  }
}

main().then(
  () => console.log('ALL CALLOUT TESTS PASS'),
  error => {
    console.error(error);
    process.exitCode = 1;
  },
);
