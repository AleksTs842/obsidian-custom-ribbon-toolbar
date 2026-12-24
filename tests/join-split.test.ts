import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { joinLinesText, splitLinesText } from '../src/actions/join-split';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

{
  const result = joinLinesText(doc('a\nb\nc'), {
    separator: ', ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a, b, c');
  assert.equal(result.stats.count, 3);
}

{
  const result = joinLinesText(doc('a\nb'), {
    separator: ' ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a b');
}

{
  const result = joinLinesText(doc(' a \n\n b '), {
    separator: '|',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a|b');
}

{
  const result = joinLinesText(doc('# H\na\nb'), {
    separator: ', ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'notice.joinUnsupported');
}

{
  const result = joinLinesText(doc('- a\n- b'), {
    separator: ', ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.error?.messageKey, 'notice.joinUnsupported');
}

{
  const result = joinLinesText(doc('a\n```\ncode\n```\nb'), {
    separator: ', ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.error?.messageKey, 'notice.joinUnsupported');
}

{
  const result = joinLinesText(doc('a\nb'), {
    separator: '',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.error?.messageKey, 'notice.separatorEmpty');
}

{
  const result = joinLinesText(doc('a'), {
    separator: ', ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
}

{
  const result = splitLinesText(doc('a b c'), {
    separator: ' ',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a\nb\nc');
}

{
  const result = splitLinesText(doc('a,b,c'), {
    separator: ',',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a\nb\nc');
  assert.equal(result.stats.addedLines, 2);
}

{
  const result = splitLinesText(doc('- a, b'), {
    separator: ',',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, '- a\n  b');
}

{
  const result = splitLinesText(doc('- [ ] a, b'), {
    separator: ',',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, '- [ ] a\n  b');
}

{
  const result = splitLinesText(doc('# H\n```\na,b\n```\n| a,b |'), {
    separator: ',',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, '# H\n```\na,b\n```\n| a,b |');
}

{
  const result = splitLinesText(doc('a, ,b'), {
    separator: ',',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.text, 'a\nb');
}

{
  const result = splitLinesText(doc('a,b'), {
    separator: '',
    trimItems: true,
    skipEmpty: true,
  });
  assert.equal(result.error?.messageKey, 'notice.separatorEmpty');
}

console.log('ALL JOIN SPLIT TESTS PASS');
