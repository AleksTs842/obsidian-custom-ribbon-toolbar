import assert from 'node:assert/strict';
import {
  DEFAULT_PROTECTION,
  fail,
  noChange,
  noMatches,
  ok,
} from '../src/actions/transform';

{
  const result = ok('a', 'b', { count: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.text, 'b');
  assert.equal(result.changed, true);
  assert.equal(result.stats.count, 2);
  assert.equal(result.error, undefined);
}

{
  const result = ok('same', 'same');
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.stats.count, 0);
}

{
  const result = noChange('same', { removedLines: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.text, 'same');
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
  assert.equal(result.stats.count, 0);
  assert.equal(result.stats.removedLines, 2);
}

{
  const result = noMatches('same');
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const result = fail('invalid-params', 'notice.invalidParams');
  assert.equal(result.ok, false);
  assert.equal(result.text, '');
  assert.equal(result.changed, false);
  assert.equal(result.stats.count, 0);
  assert.deepEqual(result.error, {
    code: 'invalid-params',
    messageKey: 'notice.invalidParams',
  });
}

{
  const result = fail('unsupported-content', 'notice.invalidParams', 'step-1');
  assert.equal(result.error?.stepId, 'step-1');
}

assert.equal(DEFAULT_PROTECTION.frontmatter, true);
assert.equal(DEFAULT_PROTECTION.fencedCode, true);
assert.equal(DEFAULT_PROTECTION.inlineCode, true);
assert.equal(DEFAULT_PROTECTION.math, true);
assert.equal(DEFAULT_PROTECTION.comments, true);
assert.equal(DEFAULT_PROTECTION.links, true);
assert.equal(DEFAULT_PROTECTION.tableRows, true);

console.log('ALL TRANSFORM TESTS PASS');
