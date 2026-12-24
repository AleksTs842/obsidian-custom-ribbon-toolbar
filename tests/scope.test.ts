import assert from 'node:assert/strict';
import { resolveScope } from '../src/actions/scope';
import {
  applyTransformResult,
  insertTextAtCursor,
} from '../src/actions/run-transform';
import { asEditor, MockEditor, select } from './editor-stub';

{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  const scope = resolveScope(asEditor(mock), 'selection');
  assert.equal(scope?.kind, 'selection');
  assert.equal(scope?.text, 'hello');
  assert.equal(scope?.from, 0);
  assert.equal(scope?.to, 5);
}

{
  const mock = new MockEditor('hello world');
  assert.equal(resolveScope(asEditor(mock), 'selection'), null);
}

{
  const mock = new MockEditor('a\nb\n\nc');
  mock.setCursor({ line: 1, ch: 0 });
  const scope = resolveScope(asEditor(mock), 'selection-or-block');
  assert.equal(scope?.kind, 'block');
  assert.equal(scope?.text, 'a\nb');
}

{
  const mock = new MockEditor('a\n\nb');
  mock.setCursor({ line: 1, ch: 0 });
  assert.equal(resolveScope(asEditor(mock), 'selection-or-block'), null);
}

{
  const mock = new MockEditor('a\n```\ncode\n```\nb');
  mock.setCursor({ line: 2, ch: 0 });
  assert.equal(resolveScope(asEditor(mock), 'selection-or-block'), null);
}

{
  const mock = new MockEditor('hello');
  const scope = resolveScope(asEditor(mock), 'selection-or-document-body');
  assert.equal(scope?.kind, 'document-body');
  assert.equal(scope?.text, 'hello');
}

{
  const mock = new MockEditor('hello world');
  select(mock, 6, 11);
  const scope = resolveScope(asEditor(mock), 'selection-or-document-body');
  assert.equal(scope?.kind, 'selection');
  assert.equal(scope?.text, 'world');
}

{
  const mock = new MockEditor('hello world');
  select(mock, 6, 11);
  const scope = resolveScope(asEditor(mock), 'selection');
  assert.ok(scope);
  assert.equal(applyTransformResult(asEditor(mock), scope, 'there'), true);
  assert.equal(mock.text, 'hello there');
  assert.equal(mock.getSelection(), 'there');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('a\nb\n\nc');
  mock.setCursor({ line: 1, ch: 1 });
  const scope = resolveScope(asEditor(mock), 'selection-or-block');
  assert.ok(scope);
  assert.equal(applyTransformResult(asEditor(mock), scope, 'x'), true);
  assert.equal(mock.text, 'x\n\nc');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('hello');
  const scope = resolveScope(asEditor(mock), 'selection-or-document-body');
  assert.ok(scope);
  assert.equal(applyTransformResult(asEditor(mock), scope, 'bye'), true);
  assert.equal(mock.text, 'bye');
  assert.equal(mock.replaceCalls, 1);
}

{
  const mock = new MockEditor('hello');
  const scope = resolveScope(asEditor(mock), 'selection-or-document-body');
  assert.ok(scope);
  assert.equal(applyTransformResult(asEditor(mock), scope, 'hello'), false);
  assert.equal(mock.replaceCalls, 0);
}

{
  const mock = new MockEditor('hello');
  mock.setCursor({ line: 0, ch: 5 });
  assert.equal(insertTextAtCursor(asEditor(mock), '!'), true);
  assert.equal(mock.text, 'hello!');
  assert.equal(mock.replaceCalls, 1);
}

console.log('ALL SCOPE TESTS PASS');
