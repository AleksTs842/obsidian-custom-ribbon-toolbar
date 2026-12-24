import assert from 'node:assert/strict';
import {
  isParamVisible,
  paramDescriptionKey,
  validateParams,
} from '../src/modals/params';
import type { ParamSpec } from '../src/actions/transform';

const preset: ParamSpec = {
  name: 'preset',
  type: 'select',
  labelKey: 'param.preset',
  defaultValue: 'wikilinks',
  options: [
    { value: 'wikilinks', labelKey: 'param.preset.wikilinks' },
    { value: 'custom', labelKey: 'param.preset.custom' },
  ],
};

const pattern: ParamSpec = {
  name: 'pattern',
  type: 'text',
  labelKey: 'param.pattern',
  defaultValue: '',
  maxLength: 10,
  visibleWhen: { name: 'preset', equals: 'custom' },
  requiredWhen: { name: 'preset', equals: 'custom' },
};

assert.equal(isParamVisible(pattern, { preset: 'wikilinks', pattern: '' }), false);
assert.equal(isParamVisible(pattern, { preset: 'custom', pattern: '' }), true);

assert.deepEqual(validateParams([pattern], { preset: 'wikilinks', pattern: '' }), []);
assert.deepEqual(validateParams([pattern], { preset: 'custom', pattern: '' }), [
  { name: 'pattern', messageKey: 'param.error.required' },
]);
assert.deepEqual(validateParams([pattern], { preset: 'custom', pattern: 'ok' }), []);
assert.deepEqual(validateParams([pattern], { preset: 'custom', pattern: '12345678901' }), [
  { name: 'pattern', messageKey: 'param.error.tooLong' },
]);

const separator: ParamSpec = {
  name: 'separator',
  type: 'text',
  labelKey: 'param.separator',
  defaultValue: ', ',
  required: true,
  forbidNewlines: true,
};

assert.deepEqual(validateParams([separator], { separator: '' }), [
  { name: 'separator', messageKey: 'param.error.required' },
]);
assert.deepEqual(validateParams([separator], { separator: 'a\nb' }), [
  { name: 'separator', messageKey: 'param.error.newline' },
]);

const whitespaceSeparator: ParamSpec = {
  name: 'separator',
  type: 'text',
  labelKey: 'param.separator',
  defaultValue: ',',
  required: true,
  allowWhitespace: true,
};
assert.deepEqual(validateParams([whitespaceSeparator], { separator: ' ' }), []);
assert.deepEqual(validateParams([whitespaceSeparator], { separator: '   ' }), []);
assert.deepEqual(validateParams([whitespaceSeparator], { separator: '' }), [
  { name: 'separator', messageKey: 'param.error.required' },
]);

const count: ParamSpec = {
  name: 'count',
  type: 'integer',
  labelKey: 'param.format',
  defaultValue: 1,
  required: true,
  min: 1,
  max: 5,
};

assert.deepEqual(validateParams([count], { count: 3 }), []);
assert.deepEqual(validateParams([count], {}), []);
assert.deepEqual(validateParams([count], { count: 0 }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: 6 }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: 'abc' }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: '3' }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: 3.5 }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: Number.NaN }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
assert.deepEqual(validateParams([count], { count: '' }), [
  { name: 'count', messageKey: 'param.error.range' },
]);
const optionalCount: ParamSpec = { ...count, required: false };
assert.deepEqual(validateParams([optionalCount], { count: '' }), []);
assert.deepEqual(validateParams([optionalCount], { count: 2 }), []);
assert.deepEqual(validateParams([optionalCount], { count: '2' }), [
  { name: 'count', messageKey: 'param.error.range' },
]);

const textarea: ParamSpec = {
  name: 'replacement',
  type: 'textarea',
  labelKey: 'param.replaceWith',
  defaultValue: '',
};
assert.deepEqual(validateParams([separator], { separator: 42 }), [
  { name: 'separator', messageKey: 'notice.invalidParams' },
]);
assert.deepEqual(validateParams([textarea], { replacement: 42 }), [
  { name: 'replacement', messageKey: 'notice.invalidParams' },
]);
assert.deepEqual(validateParams([textarea], { replacement: false }), [
  { name: 'replacement', messageKey: 'notice.invalidParams' },
]);

const bool: ParamSpec = {
  name: 'flag',
  type: 'boolean',
  labelKey: 'param.dedupe',
  defaultValue: true,
};
assert.deepEqual(validateParams([bool], { flag: false }), []);
assert.deepEqual(validateParams([bool], {}), []);
assert.deepEqual(validateParams([bool], { flag: 'true' }), [
  { name: 'flag', messageKey: 'notice.invalidParams' },
]);
assert.deepEqual(validateParams([bool], { flag: 1 }), [
  { name: 'flag', messageKey: 'notice.invalidParams' },
]);
const hiddenFlag: ParamSpec = {
  ...bool,
  name: 'hiddenFlag',
  visibleWhen: { name: 'preset', equals: 'custom' },
};
assert.deepEqual(
  validateParams([preset, hiddenFlag], { preset: 'wikilinks', hiddenFlag: 'invalid' }),
  [],
);

assert.deepEqual(validateParams([preset], { preset: 'nope' }), [
  { name: 'preset', messageKey: 'param.error.option' },
]);
assert.deepEqual(validateParams([preset], { preset: 42 }), [
  { name: 'preset', messageKey: 'param.error.option' },
]);

const dynamicDescription: ParamSpec = {
  ...preset,
  descriptionByValue: {
    name: 'preset',
    values: {
      wikilinks: 'param.replaceTargetHint.text',
      custom: 'param.replaceTargetHint.code',
    },
  },
};
assert.equal(
  paramDescriptionKey(dynamicDescription, { preset: 'wikilinks' }),
  'param.replaceTargetHint.text',
);
assert.equal(
  paramDescriptionKey(dynamicDescription, { preset: 'custom' }),
  'param.replaceTargetHint.code',
);
assert.equal(paramDescriptionKey(dynamicDescription, { preset: 'unknown' }), undefined);
assert.equal(
  paramDescriptionKey({ ...preset, descriptionKey: 'param.pattern' }, {}),
  'param.pattern',
);

console.log('ALL PARAMS TESTS PASS');
