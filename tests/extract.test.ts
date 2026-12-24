import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { installRegexWorkerHost } from './regex-worker-host';
import {
  DEFAULT_EXTRACT_PARAMS,
  extractMatchesText,
  extractMatchesAction,
} from '../src/actions/extract';
import { isParamVisible } from '../src/modals/params';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

function run(text: string, params: Record<string, string | number | boolean> = {}) {
  return extractMatchesText(doc(text), { ...DEFAULT_EXTRACT_PARAMS, ...params });
}

async function main(): Promise<void> {
installRegexWorkerHost();
{
  const result = await run('[[A]] ![[B]] [[C|alias]]');
  assert.equal(result.text, '[[A]]\n![[B]]\n[[C|alias]]');
  assert.equal(result.stats.count, 3);
}

{
  const result = await run('#tag #tag-2 #tag/sub #123', { preset: 'tags' });
  assert.equal(result.text, '#tag\n#tag-2\n#tag/sub');
}

{
  const result = await run('See https://example.com/a, and https://example.com/b.', { preset: 'urls' });
  assert.equal(result.text, 'https://example.com/a\nhttps://example.com/b');
}

{
  const result = await run('- [ ] todo one\n- [x] done two', { preset: 'tasks' });
  assert.equal(result.text, '- [ ] todo one\n- [x] done two');
}

{
  const result = await run('cat dog cat', {
    preset: 'custom',
    pattern: 'cat',
    dedupe: false,
  });
  assert.equal(result.text, 'cat\ncat');
}

{
  const result = await run('cat dog cat', {
    preset: 'custom',
    pattern: 'cat',
    dedupe: true,
  });
  assert.equal(result.text, 'cat');
}

{
  const result = await run('Cat cat', {
    preset: 'custom',
    pattern: 'cat',
    ignoreCase: true,
    dedupe: false,
  });
  assert.equal(result.text, 'Cat\ncat');
}

{
  const result = await run('cat concatenate', {
    preset: 'custom',
    pattern: 'cat',
    wholeWord: true,
    dedupe: false,
  });
  assert.equal(result.text, 'cat');
}

{
  const result = await run('abc123', {
    preset: 'custom',
    pattern: '\\d+',
    regex: true,
    dedupe: false,
  });
  assert.equal(result.text, '123');
}

{
  const result = await run('abc', {
    preset: 'custom',
    pattern: '[',
    regex: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error?.messageKey, 'notice.invalidRegex');
}

{
  const result = await run('---\nlink: [[A]]\n---\n[[B]]');
  assert.equal(result.text, '[[B]]');
}

{
  const result = await run('`[[A]]`\n[[B]]');
  assert.equal(result.text, '[[B]]');
}

{
  const result = await run('no matches');
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-matches');
}

{
  const scope: TransformScope = {
    kind: 'selection',
    fullText: '[[A]]',
    from: 0,
    to: 5,
    text: '[[A]]',
  };
  const result = await extractMatchesText(scope, { ...DEFAULT_EXTRACT_PARAMS, output: 'copy' });
  assert.equal(result.text, '[[A]]');
  assert.equal(result.changed, true);
}

{
  const result = await run('кот котик КОТ кот_2 2кот кот\u0301', {
    preset: 'custom', pattern: 'кот', wholeWord: true, ignoreCase: true, dedupe: false,
  });
  assert.equal(result.text, 'кот\nКОТ');
}
{
  const field = extractMatchesAction.params.find(spec => spec.name === 'wholeWord')!;
  assert.equal(isParamVisible(field, {preset:'custom', regex:false}), true);
  assert.equal(isParamVisible(field, {preset:'custom', regex:true}), false);
  assert.equal(isParamVisible(field, {preset:'urls', regex:false}), false);
  // A previously checked but hidden whole-word option must not affect a regex.
  assert.equal((await run('cat catch', {preset:'custom', pattern:'cat', regex:true, wholeWord:true, dedupe:false})).text, 'cat\ncat');
}
{
  const fullText = '```\n[[Secret]]\n```';
  const result = await extractMatchesText({kind:'selection', fullText, from:4, to:14, text:'[[Secret]]'}, DEFAULT_EXTRACT_PARAMS);
  assert.equal(result.changed, false);
}

console.log('ALL EXTRACT TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
