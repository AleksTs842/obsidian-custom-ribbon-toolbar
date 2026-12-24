import assert from 'node:assert/strict';
import {
  alignTableColumn,
  findTablesInLines,
  findTableInLines,
  formatTable,
  insertTable,
  isTableLine,
  removeDuplicateRows,
  sortTableRows,
  splitTableRow,
  tableToText,
  textToTable,
  transposeTable,
} from '../src/actions/table';
import { MockEditor, asEditor, select } from './editor-stub';

// Parser: escaped pipes, optional outer pipes, and alignments
{
  const source = [
    '| Name | Value \\| note | Count |',
    '| :--- | :---: | ---: |',
    '| A | one \\| two | 2 |',
  ].join('\n');
  const parsed = findTableInLines(source.split('\n'), 0);
  assert.ok(parsed);
  assert.deepEqual(parsed?.header, ['Name', 'Value \\| note', 'Count']);
  assert.deepEqual(parsed?.alignments, ['left', 'center', 'right']);
  assert.deepEqual(parsed?.rows, [['A', 'one \\| two', '2']]);
  assert.deepEqual(splitTableRow('a \\| b | c'), ['a \\| b', 'c']);
  assert.deepEqual(splitTableRow('| a | b |'), ['a', 'b']);
}

// Tables inside code fences are ignored
{
  const fenced = ['```', '| A |', '| --- |', '| 1 |', '```'].join('\n');
  assert.equal(findTableInLines(fenced.split('\n'), 2), null);
}

// Fast line probe and cached table discovery
assert.equal(isTableLine('| A | B |'), true);
assert.equal(isTableLine('A | B'), true);
assert.equal(isTableLine('plain text'), false);
assert.equal(isTableLine('![[note|alias]]'), false);
{
  const lines = [
    '| A |',
    '| --- |',
    '| 1 |',
    '',
    '```',
    '| B |',
    '| --- |',
    '```',
    '',
    '| C |',
    '| --- |',
    '| 3 |',
  ];
  const tables = findTablesInLines(lines);
  assert.deepEqual(tables.map(table => [table.startLine, table.endLine]), [[0, 2], [9, 11]]);
}

// Formatting keeps cell content but normalizes spacing
{
  const mock = new MockEditor('|a|b \\| c|\n|---|---|\n|1|2|');
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(formatTable(asEditor(mock)), true);
  assert.equal(
    mock.text,
    '| a | b \\| c |\n| --- | --- |\n| 1 | 2 |',
  );
  assert.equal(mock.replaceCalls, 1);
}

// Insert a table with the chosen dimensions
{
  const mock = new MockEditor('');
  mock.cursor = { line: 0, ch: 0 };
  assert.equal(insertTable(asEditor(mock), 3, 2), true);
  assert.equal(
    mock.text,
    '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n',
  );
  assert.equal(mock.cursor.line, 0);
  assert.equal(mock.cursor.ch, 2);
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('Intro.');
  mock.cursor = mock.offsetToPos(mock.text.length);
  assert.equal(insertTable(asEditor(mock), 2, 3), true);
  assert.equal(
    mock.text,
    'Intro.\n\n|  |  |\n| --- | --- |\n|  |  |\n|  |  |\n',
  );
}

// Default alignment resets only the current column
{
  const mock = new MockEditor('| H1 | H2 |\n| :---: | --- |\n| a | 1 |\n| b | 2 |');
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(alignTableColumn(asEditor(mock), 'default'), true);
  assert.equal(mock.text, '| H1 | H2 |\n| --- | --- |\n| a | 1 |\n| b | 2 |');
  assert.equal(alignTableColumn(asEditor(mock), 'default'), false);
  assert.equal(mock.replaceCalls, 1);
}

// Sorting rows by the column under the cursor
{
  const mock = new MockEditor('| Name | Value |\n| --- | --- |\n| c | 3 |\n| a | 1 |\n| b | 2 |');
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(sortTableRows(asEditor(mock), 'asc'), true);
  assert.equal(mock.text, '| Name | Value |\n| --- | --- |\n| a | 1 |\n| b | 2 |\n| c | 3 |');
}
{
  const mock = new MockEditor('| Name | Value |\n| --- | --- |\n| c | 3 |\n| a | 1 |\n| b | 2 |');
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(sortTableRows(asEditor(mock), 'desc'), true);
  assert.equal(mock.text, '| Name | Value |\n| --- | --- |\n| c | 3 |\n| b | 2 |\n| a | 1 |');
}

// Duplicate rows are removed, keeping the first occurrence
{
  const mock = new MockEditor('| H |\n| --- |\n| a |\n| b |\n| a |');
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(removeDuplicateRows(asEditor(mock)), true);
  assert.equal(mock.text, '| H |\n| --- |\n| a |\n| b |');
  assert.equal(mock.replaceCalls, 1);
}

// Transpose keeps the first column as the new header
{
  const source = [
    '| Name | Jan | Feb |',
    '| --- | --- | --- |',
    '| Alice | 1 | 2 |',
    '| Bob | 3 | 4 |',
  ].join('\n');
  const mock = new MockEditor(source);
  mock.cursor = { line: 2, ch: 2 };
  assert.equal(transposeTable(asEditor(mock)), true);
  assert.equal(
    mock.text,
    [
      '| Name | Alice | Bob |',
      '| --- | --- | --- |',
      '| Jan | 1 | 3 |',
      '| Feb | 2 | 4 |',
    ].join('\n'),
  );
  assert.equal(mock.replaceCalls, 1);
}

// Text to table and table to text
{
  const mock = new MockEditor('A\tB\n1\t2');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A | B |\n| --- | --- |\n| 1 | 2 |');
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('A,B\n1,2');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A | B |\n| --- | --- |\n| 1 | 2 |');
}
{
  const mock = new MockEditor('A;B\n1;2');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A | B |\n| --- | --- |\n| 1 | 2 |');
}
{
  const mock = new MockEditor('A B\n1 2');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A B |\n| --- |\n| 1 2 |');
}
{
  const mock = new MockEditor('hello\nworld');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| hello |\n| --- |\n| world |');
}
{
  const mock = new MockEditor('Smith, John\nDoe, Jane');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| Smith, John |\n| --- |\n| Doe, Jane |');
}
{
  const mock = new MockEditor('"a,b",c\nd,e');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| a,b | c |\n| --- | --- |\n| d | e |');
}
{
  const mock = new MockEditor('"hello"\n"world"');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| "hello" |\n| --- |\n| "world" |');
  assert.equal(mock.replaceCalls, 1);
}
{
  const original = 'a,b\nc,d\n"e,f';
  const mock = new MockEditor(original);
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), false);
  assert.equal(mock.text, original);
  assert.equal(mock.replaceCalls, 0);
}
{
  const mock = new MockEditor('a\tb\nc\td\n\t');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| a | b |\n| --- | --- |\n| c | d |');
}
{
  const mock = new MockEditor('a|b\tc\nd\te');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| a\\|b | c |\n| --- | --- |\n| d | e |');
}
{
  const mock = new MockEditor('plain sentence without columns');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), false);
  assert.equal(mock.text, 'plain sentence without columns');
}
{
  const mock = new MockEditor('name,age\nSam,25\nNext paragraph');
  select(mock, 0, mock.text.indexOf('Next paragraph'));
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(
    mock.text,
    '| name | age |\n| --- | --- |\n| Sam | 25 |\nNext paragraph',
  );
  assert.equal(mock.replaceCalls, 1);
}
{
  const mock = new MockEditor('A,B\n1,2\n\n\nTail');
  const afterSecondLine = mock.text.indexOf('1,2') + '1,2'.length + 1;
  select(mock, 0, afterSecondLine);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(
    mock.text,
    '| A | B |\n| --- | --- |\n| 1 | 2 |\n\n\nTail',
  );
}
{
  const mock = new MockEditor('A,B\n1,2\n');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A | B |\n| --- | --- |\n| 1 | 2 |\n');
}
{
  const mock = new MockEditor('A,B\n1,2');
  select(mock, 0, mock.text.length);
  assert.equal(textToTable(asEditor(mock)), true);
  assert.equal(mock.text, '| A | B |\n| --- | --- |\n| 1 | 2 |');
}
{
  const mock = new MockEditor('| A | B |\n| --- | --- |\n| 1 | 2 |');
  mock.cursor = { line: 1, ch: 2 };
  assert.equal(tableToText(asEditor(mock)), true);
  assert.equal(mock.text, 'A\tB\n1\t2');
  assert.equal(mock.replaceCalls, 1);
}

// Operations outside a table do nothing
{
  const mock = new MockEditor('plain text');
  mock.cursor = { line: 0, ch: 2 };
  assert.equal(formatTable(asEditor(mock)), false);
  assert.equal(alignTableColumn(asEditor(mock), 'default'), false);
  assert.equal(tableToText(asEditor(mock)), false);
  assert.equal(mock.replaceCalls, 0);
}

console.log('ALL TABLE TESTS PASS');
