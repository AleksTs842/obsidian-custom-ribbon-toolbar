import assert from 'node:assert/strict';
import {
  applyCase,
  camelCase,
  capitalizeWords,
  kebabCase,
  lowercase,
  pascalCase,
  sentenceCase,
  snakeCase,
  toggleCase,
  transformCase,
  uppercase,
} from '../src/actions/case';
import { MockEditor, asEditor, select } from './editor-stub';

function editorAt(text: string, ch: number): MockEditor {
  const mock = new MockEditor(text);
  mock.cursor = { line: 0, ch };
  return mock;
}

// Pure transforms
assert.equal(uppercase('Hello World'), 'HELLO WORLD');
assert.equal(uppercase('Привет мир'), 'ПРИВЕТ МИР');
assert.equal(lowercase('Hello World'), 'hello world');
assert.equal(lowercase('ПРИВЕТ МИР'), 'привет мир');
assert.equal(sentenceCase('hello. world! what?\nnext'), 'Hello. World! What?\nNext');
assert.equal(sentenceCase('hELLO. wORLD'), 'HELLO. WORLD');
assert.equal(capitalizeWords('hello world'), 'Hello World');
assert.equal(capitalizeWords('well-known'), 'Well-Known');
assert.equal(capitalizeWords("don't stop"), "Don't Stop");
assert.equal(capitalizeWords("'hello' world"), "'Hello' World");
assert.equal(capitalizeWords('привет мир'), 'Привет Мир');
assert.equal(capitalizeWords('**hello** world'), '**Hello** World');
assert.equal(toggleCase('Hello World'), 'hELLO wORLD');
assert.equal(toggleCase('ПрИвЕт'), 'пРиВеТ');
assert.equal(toggleCase('123!?'), '123!?');

// Identifier cases
assert.equal(camelCase('hello world'), 'helloWorld');
assert.equal(camelCase('Hello world'), 'helloWorld');
assert.equal(camelCase('hello_world-test'), 'helloWorldTest');
assert.equal(camelCase('HTTPServer'), 'httpServer');
assert.equal(camelCase('XMLHttpRequest'), 'xmlHttpRequest');
assert.equal(camelCase('get HTTP response'), 'getHttpResponse');
assert.equal(camelCase('привет мир'), 'приветМир');
assert.equal(camelCase('  hello   world  '), 'helloWorld');
assert.equal(camelCase('---'), '---');

assert.equal(pascalCase('hello world'), 'HelloWorld');
assert.equal(pascalCase('hello_world-test'), 'HelloWorldTest');
assert.equal(pascalCase('HTTPServer'), 'HttpServer');
assert.equal(pascalCase('XMLHttpRequest'), 'XmlHttpRequest');
assert.equal(pascalCase('привет мир'), 'ПриветМир');

assert.equal(snakeCase('Hello World'), 'hello_world');
assert.equal(snakeCase('HTTPServer'), 'http_server');
assert.equal(snakeCase('camelCase'), 'camel_case');
assert.equal(snakeCase('kebab-case text'), 'kebab_case_text');
assert.equal(snakeCase('привет мир'), 'привет_мир');
assert.equal(snakeCase("don't stop"), "don't_stop");
assert.equal(snakeCase('---'), '---');

assert.equal(kebabCase('Hello World'), 'hello-world');
assert.equal(kebabCase('HTTPServer'), 'http-server');
assert.equal(kebabCase('snake_case text'), 'snake-case-text');
assert.equal(kebabCase("don't stop"), "don't-stop");
assert.equal(kebabCase('привет мир'), 'привет-мир');

assert.equal(transformCase('Hello', 'uppercase'), 'HELLO');
assert.equal(transformCase('Hello', 'toggle'), 'hELLO');
assert.equal(transformCase('Hello World', 'camel'), 'helloWorld');
assert.equal(transformCase('Hello World', 'pascal'), 'HelloWorld');
assert.equal(transformCase('Hello World', 'snake'), 'hello_world');
assert.equal(transformCase('Hello World', 'kebab'), 'hello-world');

// Selection transform
{
  const mock = new MockEditor('hello world');
  select(mock, 0, 5);
  assert.equal(applyCase(asEditor(mock), 'uppercase'), true);
  assert.equal(mock.text, 'HELLO world');
  assert.equal(mock.getSelection(), 'HELLO');
}

// Word under the cursor
{
  const mock = editorAt('hello world', 2);
  assert.equal(applyCase(asEditor(mock), 'capitalize'), true);
  assert.equal(mock.text, 'Hello world');
  assert.equal(mock.getSelection(), '');
}

// No word under the cursor
{
  const mock = editorAt('   ', 1);
  assert.equal(applyCase(asEditor(mock), 'uppercase'), false);
  assert.equal(mock.text, '   ');
}

// A transform that does not change the text is a no-op
{
  const mock = new MockEditor('HELLO');
  select(mock, 0, 5);
  assert.equal(applyCase(asEditor(mock), 'uppercase'), false);
  assert.equal(mock.text, 'HELLO');
}

// Multi-line selection keeps line breaks
{
  const mock = new MockEditor('hello. world\nnext line');
  select(mock, 0, mock.text.length);
  assert.equal(applyCase(asEditor(mock), 'sentence'), true);
  assert.equal(mock.text, 'Hello. World\nNext line');
}

// Identifier cases work on a selection and keep it selected
{
  const mock = new MockEditor('hello world');
  select(mock, 0, mock.text.length);
  assert.equal(applyCase(asEditor(mock), 'snake'), true);
  assert.equal(mock.text, 'hello_world');
  assert.equal(mock.getSelection(), 'hello_world');
}

// Identifier cases work on the word under the cursor
{
  const mock = editorAt('hello_world test', 3);
  assert.equal(applyCase(asEditor(mock), 'camel'), true);
  assert.equal(mock.text, 'helloWorld test');
  assert.equal(mock.getSelection(), '');
}

{
  const mock = editorAt('hello-world', 3);
  assert.equal(applyCase(asEditor(mock), 'pascal'), true);
  assert.equal(mock.text, 'HelloWorld');
}

console.log('ALL CASE TESTS PASS');
