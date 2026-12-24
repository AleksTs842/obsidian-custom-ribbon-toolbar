import assert from 'node:assert/strict';
import { insertBlockAtCursor } from '../src/actions/insert';
import {
  applyTransformResult,
  insertTextAtCursor,
} from '../src/actions/run-transform';
import { resolveScope } from '../src/actions/scope';
import { asEditor, MockEditor, select } from './editor-stub';

{
  const mock = new MockEditor('hello');
  mock.setCursor({ line: 0, ch: 5 });
  insertBlockAtCursor(asEditor(mock), '## X');
  assert.equal(mock.text, 'hello\n\n## X\n');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('hello');
  mock.setCursor({ line: 0, ch: 0 });
  insertBlockAtCursor(asEditor(mock), '## X');
  assert.equal(mock.text, '## X\n\nhello');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('');
  insertBlockAtCursor(asEditor(mock), '## X');
  assert.equal(mock.text, '## X\n');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('hello');
  mock.setCursor({ line: 0, ch: 0 });
  assert.equal(insertTextAtCursor(asEditor(mock), ''), false);
  assert.equal(mock.replaceCalls, 0);
}

{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  const scope = resolveScope(asEditor(mock), 'selection');
  assert.ok(scope);
  assert.equal(applyTransformResult(asEditor(mock), scope, 'hi'), true);
  assert.equal(mock.text, 'hi world');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  const scope = resolveScope(asEditor(mock), 'selection');
  assert.ok(scope);
  mock.text = 'NEW hello world';
  assert.equal(applyTransformResult(asEditor(mock), scope, 'hi'), false);
  assert.equal(mock.text, 'NEW hello world');
  assert.equal(mock.replaceCalls, 0);
}

console.log('ALL RUN TRANSFORM TESTS PASS');
