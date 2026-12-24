import assert from 'node:assert/strict';
import {
  joinScopeLines,
  listContentStart,
  splitEditableRuns,
  splitScopeLines,
} from '../src/actions/lines';
import {
  collapseBlankLinesText,
  removeInvisibleText,
  trimTrailingSpacesText,
} from '../src/actions/cleanup';

assert.deepEqual(splitScopeLines('a\nb'), {
  lines: ['a', 'b'],
  trailingNewline: false,
});
assert.deepEqual(splitScopeLines('a\nb\n'), {
  lines: ['a', 'b'],
  trailingNewline: true,
});
assert.equal(joinScopeLines(['a', 'b'], false), 'a\nb');
assert.equal(joinScopeLines(['a', 'b'], true), 'a\nb\n');

assert.deepEqual(
  splitEditableRuns(
    ['a', 'b', '', 'c', 'd'],
    [false, false, false, true, false],
  ).map(run => ({ startLine: run.startLine, endLine: run.endLine, lines: run.lines })),
  [
    { startLine: 0, endLine: 1, lines: ['a', 'b'] },
    { startLine: 4, endLine: 4, lines: ['d'] },
  ],
);

assert.equal(listContentStart('- item'), 2);
assert.equal(listContentStart('- [ ] item'), 6);
assert.equal(listContentStart('1. item'), 3);
assert.equal(listContentStart('plain'), 0);

assert.deepEqual(removeInvisibleText('a\u200bb\u00a0c'), {
  text: 'ab c',
  count: 2,
});
assert.deepEqual(collapseBlankLinesText('a\n\n\nb', [false, false, false, false]), {
  text: 'a\n\nb',
  count: 1,
});
assert.deepEqual(trimTrailingSpacesText('a  \nb\t', [false, false]), {
  text: 'a\nb',
  count: 2,
});
assert.deepEqual(trimTrailingSpacesText('```\na  \n```', [true, false, true]), {
  text: '```\na\n```',
  count: 1,
});

console.log('ALL LINE HELPERS TESTS PASS');
