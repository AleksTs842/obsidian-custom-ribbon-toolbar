import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceRoot = join(root, 'src');
const parse = file => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
const visit = (node, callback) => {
  callback(node);
  ts.forEachChild(node, child => visit(child, callback));
};

function dictionary(language) {
  const file = parse(join(sourceRoot, 'i18n', `${language}.ts`));
  const result = new Map();
  visit(file, node => {
    if (!ts.isPropertyAssignment(node) || !ts.isStringLiteral(node.name)) return;
    const key = node.name.text;
    assert.ok(ts.isStringLiteral(node.initializer), `${language}:${key}: translation must be a string`);
    assert.ok(!result.has(key), `${language}:${key}: duplicate key`);
    assert.ok(node.initializer.text.trim(), `${language}:${key}: empty translation`);
    result.set(key, node.initializer.text);
  });
  return result;
}

const en = dictionary('en');
const ru = dictionary('ru');
assert.deepEqual([...en.keys()].sort(), [...ru.keys()].sort(), 'RU/EN keys must match');
const placeholders = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
for (const [key, value] of en) {
  assert.deepEqual(placeholders(value), placeholders(ru.get(key)), `${key}: placeholders must match`);
}

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? files(file) : file.endsWith('.ts') ? [file] : [];
  });
}

const used = new Set();
const sources = files(sourceRoot).filter(file => !['en.ts', 'ru.ts'].some(name => file === join(sourceRoot, 'i18n', name)));
for (const file of sources) {
  const source = parse(file);
  const location = node => `${relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  visit(source, node => {
    if (ts.isStringLiteralLike(node) && en.has(node.text)) used.add(node.text);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
      const [key, vars] = node.arguments;
      if (!key || !ts.isStringLiteral(key)) return;
      assert.ok(en.has(key.text), `${location(node)}: unknown translation ${key.text}`);
      const required = new Set(placeholders(en.get(key.text)));
      if (required.size) assert.ok(vars, `${location(node)}: missing interpolation values for ${key.text}`);
      if (vars && ts.isObjectLiteralExpression(vars) && !vars.properties.some(ts.isSpreadAssignment)) {
        const names = new Set(vars.properties.map(property => property.name?.getText(source).replace(/^['"]|['"]$/g, '')));
        for (const name of required) assert.ok(names.has(name), `${location(node)}: missing {${name}} for ${key.text}`);
        for (const name of names) assert.ok(required.has(name), `${location(node)}: unexpected {${name}} for ${key.text}`);
      }
    }
    // Validate declared metadata even when it is passed indirectly to t().
    if (ts.isPropertyAssignment(node) && node.name && /^(?:labelKey|buttonLabelKey|hintKey|descKey|descriptionKey|titleKey|commandNameKey|successNoticeKey|emptyScopeNoticeKey|placeholderKey|messageKey)$/.test(node.name.getText(source))
      && ts.isStringLiteral(node.initializer)) {
      assert.ok(en.has(node.initializer.text), `${location(node)}: unknown metadata key ${node.initializer.text}`);
    }
  });
}

// These keys are constructed as template strings. Derive them from the actual
// option lists so adding/removing an option cannot silently break its translation.
const extract = parse(join(sourceRoot, 'actions', 'extract.ts'));
for (const [constant, prefix] of [['EXTRACT_PRESETS', 'param.preset.'], ['EXTRACT_OUTPUTS', 'param.output.']]) {
  let values;
  visit(extract, node => {
    if (!ts.isVariableDeclaration(node) || node.name.getText(extract) !== constant) return;
    let value = node.initializer;
    if (value && ts.isAsExpression(value)) value = value.expression;
    assert.ok(value && ts.isArrayLiteralExpression(value), `${constant}: expected literal option list`);
    values = value.elements.map(item => {
      assert.ok(ts.isStringLiteral(item));
      return item.text;
    });
  });
  assert.ok(values?.length, `${constant}: option list missing`);
  for (const value of values) {
    const key = prefix + value;
    assert.ok(en.has(key), `${constant}: missing ${key}`);
    used.add(key);
  }
}

assert.deepEqual([...en.keys()].filter(key => !used.has(key)), [], 'Unused translations: remove them or account for their dynamic use');
console.log(`ALL I18N SOURCE CHECKS PASS (${en.size} keys per language, ${sources.length} source files)`);
