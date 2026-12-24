import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { normalizeDatesText } from '../src/actions/dates';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

{
  const result = normalizeDatesText(doc('2026-01-12'), { format: 'dd.MM.yyyy' });
  assert.equal(result.ok, true);
  assert.equal(result.text, '12.01.2026');
  assert.equal(result.changed, true);
  assert.equal(result.stats.count, 1);
}

{
  const result = normalizeDatesText(doc('12.01.2026'), { format: 'yyyy-MM-dd' });
  assert.equal(result.text, '2026-01-12');
}

{
  const result = normalizeDatesText(doc('1.2.2026'), { format: 'yyyy-MM-dd' });
  assert.equal(result.text, '2026-02-01');
}

{
  const result = normalizeDatesText(doc('31.02.2026'), { format: 'yyyy-MM-dd' });
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
}

{
  const result = normalizeDatesText(doc('29.02.2024'), { format: 'yyyy-MM-dd' });
  assert.equal(result.text, '2024-02-29');
}

{
  const result = normalizeDatesText(doc('29.02.2023'), { format: 'yyyy-MM-dd' });
  assert.equal(result.changed, false);
}

{
  const result = normalizeDatesText(doc('0001-01-01'), { format: 'dd.MM.yyyy' });
  assert.equal(result.changed, false);
}

{
  const result = normalizeDatesText(doc('no dates here'), { format: 'dd.MM.yyyy' });
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const result = normalizeDatesText(doc('2026-01-12'), { format: 'nope' });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'notice.invalidParams');
}

{
  const result = normalizeDatesText(
    doc('---\ndate: 2026-01-12\n---\n2026-01-12'),
    { format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '---\ndate: 2026-01-12\n---\n12.01.2026');
}

{
  const result = normalizeDatesText(
    doc('```\n2026-01-12\n```\n`2026-01-12`\n2026-01-12'),
    { format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '```\n2026-01-12\n```\n`2026-01-12`\n12.01.2026');
}

{
  const result = normalizeDatesText(
    doc('[[2026-01-12]] [2026-01-12](https://example.com/2026-01-12)'),
    { format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '[[2026-01-12]] [2026-01-12](https://example.com/2026-01-12)');
}

{
  const result = normalizeDatesText(
    doc('| 2026-01-12 | x |\n| --- | --- |'),
    { format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '| 12.01.2026 | x |\n| --- | --- |');
  assert.equal(result.stats.count, 1);
}

{
  const text = [
    'Before 2026-01-12',
    '> [!note] Meeting 2026-01-12',
    '> Date: 2026-01-12',
    '>',
    '> ```',
    '> 2026-01-12',
    '> ```',
    'After 2026-01-12',
  ].join('\n');
  const result = normalizeDatesText(doc(text), { format: 'dd.MM.yyyy' });
  assert.equal(result.text, [
    'Before 12.01.2026',
    '> [!note] Meeting 12.01.2026',
    '> Date: 12.01.2026',
    '>',
    '> ```',
    '> 2026-01-12',
    '> ```',
    'After 12.01.2026',
  ].join('\n'));
  assert.equal(result.stats.count, 4);
}

{
  const text = [
    'Outside 2026-01-12',
    '> [!note] Meeting 2026-01-12',
    '> Date: 2026-01-12',
    '> ```',
    '> 2026-01-12',
    '> ```',
    'Outside 2026-01-12',
  ].join('\n');
  const result = normalizeDatesText(doc(text), {
    target: 'callouts',
    format: 'dd.MM.yyyy',
  });
  assert.equal(result.text, [
    'Outside 2026-01-12',
    '> [!note] Meeting 12.01.2026',
    '> Date: 12.01.2026',
    '> ```',
    '> 2026-01-12',
    '> ```',
    'Outside 2026-01-12',
  ].join('\n'));
  assert.equal(result.stats.count, 2);
}

{
  const text = [
    'Outside 2026-01-12',
    '',
    '| A | B |',
    '| --- | --- |',
    '| 2026-01-12 | `2026-01-12` |',
    '',
    '> [!note]',
    '> | A |',
    '> | --- |',
    '> | 2026-01-12 |',
  ].join('\n');
  const result = normalizeDatesText(doc(text), {
    target: 'tables',
    format: 'dd.MM.yyyy',
  });
  assert.equal(result.text, [
    'Outside 2026-01-12',
    '',
    '| A | B |',
    '| --- | --- |',
    '| 12.01.2026 | `2026-01-12` |',
    '',
    '> [!note]',
    '> | A |',
    '> | --- |',
    '> | 12.01.2026 |',
  ].join('\n'));
  assert.equal(result.stats.count, 2);
}

{
  const result = normalizeDatesText(
    doc('Outside 2026-01-12\n\n| 2026-01-12 |\n| --- |'),
    { target: 'tables', format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, 'Outside 2026-01-12\n\n| 12.01.2026 |\n| --- |');
}

{
  const result = normalizeDatesText(
    doc('Outside 2026-01-12'),
    { target: 'tables', format: 'dd.MM.yyyy' },
  );
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const result = normalizeDatesText(
    doc('> [!note] 2026-01-12\n> body'),
    { target: 'nope', format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '> [!note] 12.01.2026\n> body');
}

{
  const result = normalizeDatesText(
    doc('```\n> [!note] 2026-01-12\n> body 2026-01-12\n```'),
    { target: 'callouts', format: 'dd.MM.yyyy' },
  );
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const result = normalizeDatesText(
    doc('> [!note]- 2026-01-12\n> body 2026-01-12'),
    { target: 'callouts', format: 'dd.MM.yyyy' },
  );
  assert.equal(result.text, '> [!note]- 12.01.2026\n> body 12.01.2026');
}

{
  const result = normalizeDatesText(
    doc('> [!note] 2026-01-12\n> > [!warning] 2026-01-12\n> > body 2026-01-12'),
    { target: 'callouts', format: 'dd.MM.yyyy' },
  );
  assert.equal(
    result.text,
    '> [!note] 12.01.2026\n> > [!warning] 12.01.2026\n> > body 12.01.2026',
  );
}

for (const fullText of ['```\n12.01.2026\n```', '---\ndate: 12.01.2026\n---', '`12.01.2026`', '    12.01.2026']) {
  const from = fullText.indexOf('12.01.2026');
  const result = normalizeDatesText({kind:'selection', fullText, from, to:from+10, text:'12.01.2026'}, {format:'yyyy-MM-dd'});
  assert.equal(result.text, '12.01.2026', fullText);
}
for (const [fullText, target] of [
  ['| Date |\n| --- |\n| 12.01.2026 |', 'tables'],
  ['> [!note]\n> 12.01.2026', 'callouts'],
]) {
  const from = fullText.indexOf('12.01.2026');
  assert.equal(normalizeDatesText({kind:'selection', fullText, from, to:from+10, text:'12.01.2026'}, {target, format:'yyyy-MM-dd'}).text, '2026-01-12');
}

console.log('ALL DATES TESTS PASS');
