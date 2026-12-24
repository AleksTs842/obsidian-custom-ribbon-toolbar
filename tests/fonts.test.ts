import assert from 'node:assert/strict';
import {
  collectDocumentFontStacks,
  findFontOption,
  isFontInstalled,
  loadLocalFonts,
  localFonts,
  onLocalFonts,
  resolveFontFamily,
  splitLocalFamilies,
} from '../src/actions/fonts';
import { setLanguage } from '../src/i18n';
import {
  firstFontFamily,
  fontStackLabel,
  isSafeFontFamily,
  isSafeFontStack,
  normalizeFontStack,
} from '../src/utils/font-stack';

async function main(): Promise<void> {
  setLanguage('en');

  // Stack and family helpers
  assert.equal(normalizeFontStack("'Georgia', serif"), 'georgia, serif');
  assert.equal(
    normalizeFontStack('&quot;Times New Roman&quot;, Times, serif'),
    'times new roman, times, serif',
  );
  assert.equal(firstFontFamily("'My Font', sans-serif"), 'My Font');
  assert.equal(fontStackLabel("'My Font', sans-serif"), 'My Font');
  assert.equal(isSafeFontFamily('Times New Roman'), true);
  assert.equal(isSafeFontFamily('Bad;Font'), false);
  assert.equal(isSafeFontFamily("D'Nealian"), false);
  assert.equal(isSafeFontStack('Georgia, serif'), true);
  assert.equal(isSafeFontStack('Georgia; serif'), false);

  // Current font resolution matches both exact and fallback-only stacks
  assert.equal(findFontOption('Georgia')?.label, 'Georgia');
  assert.equal(findFontOption('Georgia, serif')?.label, 'Georgia');
  assert.equal(findFontOption(null)?.labelKey, 'font.default');
  assert.equal(resolveFontFamily(null).label, 'Default');
  assert.equal(resolveFontFamily('My Font').label, 'My Font');
  assert.equal(resolveFontFamily('Georgia').label, 'Georgia');

  // Inline HTML in a note becomes a deduplicated font list
  const note = [
    '<span style="font-family: Georgia, serif">A</span>',
    '<span style="color: red; font-family: My Font, sans-serif">B</span>',
    '<font face="My Font">C</font>',
    '<span style="font-size: 2em">D</span>',
    '<span style="font-family: Georgia, serif">E</span>',
  ].join('\n');
  assert.deepEqual(collectDocumentFontStacks(note), [
    'Georgia, serif',
    'My Font, sans-serif',
    'My Font',
  ]);

  // Local families: unique, curated ones removed, unsafe names dropped, sorted
  const split = splitLocalFamilies([
    'MonoLisa',
    'monolisa',
    'Georgia',
    'Bad;Family',
    'Zebra',
    'Apple',
  ]);
  assert.equal(split.installed.has('georgia'), true);
  assert.equal(split.installed.has('monolisa'), true);
  assert.deepEqual(split.extra, ['Apple', 'MonoLisa', 'Zebra']);

  // The read is lazy: nothing happens until the picker asks for it
  let queries = 0;
  (globalThis as unknown as { window: { queryLocalFonts: () => Promise<Array<{ family: string }>> } }).window = {
    queryLocalFonts: async () => {
      queries += 1;
      return [{ family: 'Georgia' }, { family: 'MonoLisa' }];
    },
  };
  assert.equal(localFonts().kind, 'idle');
  assert.equal(queries, 0);

  let told = 0;
  const stop = onLocalFonts(() => {
    told += 1;
  });
  loadLocalFonts();
  assert.equal(localFonts().kind, 'pending');
  assert.equal(told, 1);
  assert.equal(queries, 1);

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(localFonts().kind, 'ready');
  assert.equal(told, 2);
  assert.equal(isFontInstalled(localFonts(), 'MonoLisa'), true);
  assert.equal(isFontInstalled(localFonts(), 'Garamond'), false);
  assert.equal(isFontInstalled({ kind: 'pending' }, 'Garamond'), null);

  // A second call must not query again
  loadLocalFonts();
  assert.equal(queries, 1);
  stop();
}

main().then(
  () => console.log('ALL FONT TESTS PASS'),
  error => {
    console.error(error);
    process.exitCode = 1;
  },
);
