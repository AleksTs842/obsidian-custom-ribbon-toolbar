import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { dedupeLinesText } from '../src/actions/dedupe';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

{
  const result = dedupeLinesText(doc('a\nb\na\nc'), { ignoreCase: false });
  assert.equal(result.text, 'a\nb\nc');
  assert.equal(result.stats.removedLines, 1);
}

{
  const result = dedupeLinesText(doc('A\na\nb'), { ignoreCase: true });
  assert.equal(result.text, 'A\nb');
}

{
  const result = dedupeLinesText(doc('A\na\nb'), { ignoreCase: false });
  assert.equal(result.text, 'A\na\nb');
}

{
  const result = dedupeLinesText(
    doc('- a\n  - a1\n- b\n  - b1\n- a'),
    { ignoreCase: false },
  );
  assert.equal(result.text, '- a\n  - a1\n- b\n  - b1\n- a');
}

{
  const result = dedupeLinesText(
    doc('a\na\n\nb\nb\n```\nc\nc\n```\n'),
    { ignoreCase: false },
  );
  assert.equal(result.text, 'a\n\nb\n```\nc\nc\n```\n');
}

{
  const result = dedupeLinesText(doc('a\nb\nc'), { ignoreCase: false });
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
}

{
  const result = dedupeLinesText(doc('| a |\n| a |'), { ignoreCase: false });
  assert.equal(result.text, '| a |\n| a |');
}

// Equal parents with different children or continuation text are distinct items.
for (const text of [
  '- Same\n  - First\n- Same\n  - Second',
  '- Same\n  First\n- Same\n  Second',
  '- Same\n  - Child\n- Same\n    - Child',
  '- [ ] Same\n- [x] Same',
]) assert.equal(dedupeLinesText(doc(text)).text, text);

{
  const result = dedupeLinesText(doc('1. Same\n   - Child\n2. Same\n   - Child\n3. Other'));
  assert.equal(result.text, '1. Same\n   - Child\n3. Other');
  assert.equal(result.stats.removedLines, 2);
}
{
  const text = '- Same\n  - CHILD\n- same\n  - child';
  assert.equal(dedupeLinesText(doc(text)).text, text);
  assert.equal(dedupeLinesText(doc(text), { ignoreCase: true }).text, '- Same\n  - CHILD');
}

console.log('ALL DEDUPE TESTS PASS');
