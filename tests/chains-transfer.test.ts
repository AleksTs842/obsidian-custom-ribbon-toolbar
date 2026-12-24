import assert from 'node:assert/strict';
import type { ChainConfig } from '../src/chains/types';
import { MAX_CHAINS, MAX_CHAIN_STEPS } from '../src/chains/constants';
import {
  CHAINS_EXPORT_FORMAT,
  CHAINS_FORMAT_VERSION,
  MAX_CHAINS_IMPORT_SIZE,
  chainsFileName,
  parseChainsFile,
  serializeChains,
  summarizeChains,
} from '../src/chains/transfer';

const sampleChains: ChainConfig[] = [{
  id: 'chain-1',
  name: 'Cleanup notes',
  scope: 'selection-or-block',
  preview: true,
  steps: [
    { id: 'step-1', builtinId: 'normalize-dates', params: { format: 'yyyy-MM-dd' } },
    { id: 'step-2', builtinId: 'transliterate', params: {} },
  ],
}];

const serialized = serializeChains(sampleChains, '0.9.0');
const raw = JSON.parse(serialized);
assert.equal(raw.format, CHAINS_EXPORT_FORMAT);
assert.equal(raw.formatVersion, CHAINS_FORMAT_VERSION);
assert.equal(raw.pluginVersion, '0.9.0');
assert.equal(typeof raw.exportedAt, 'string');
assert.equal(raw.chains[0].id, undefined);
assert.equal(raw.chains[0].steps[0].id, undefined);
assert.equal(raw.chains[0].steps[0].builtinId, 'normalize-dates');
assert.deepEqual(raw.chains[0].steps[0].params, { format: 'yyyy-MM-dd' });
assert.equal(chainsFileName(new Date(2026, 11, 15)), 'custom-ribbon-toolbar-chains-2026-12-15.json');

const parsed = parseChainsFile(serialized);
assert.equal(parsed.ok, true);
if (parsed.ok) {
  assert.equal(parsed.chains.length, 1);
  assert.notEqual(parsed.chains[0].id, 'chain-1');
  assert.notEqual(parsed.chains[0].steps[0].id, 'step-1');
  assert.equal(parsed.chains[0].name, 'Cleanup notes');
  assert.equal(parsed.chains[0].scope, 'selection-or-block');
  assert.equal(parsed.chains[0].preview, true);
  assert.deepEqual(parsed.chains[0].steps[0].params, { format: 'yyyy-MM-dd' });
  assert.deepEqual(parsed.summary, { chains: 1, steps: 2 });
  assert.equal(parsed.repaired, false);
  assert.equal(parsed.pluginVersion, '0.9.0');
  assert.equal(typeof parsed.exportedAt, 'string');
}

function payload(chains: unknown): Record<string, unknown> {
  return {
    format: CHAINS_EXPORT_FORMAT,
    formatVersion: CHAINS_FORMAT_VERSION,
    pluginVersion: '0.9.0',
    exportedAt: '2026-12-15T10:30:00.000Z',
    chains,
  };
}

function expectError(value: unknown, error: string): void {
  assert.deepEqual(parseChainsFile(JSON.stringify(value)), { ok: false, error });
}

assert.deepEqual(parseChainsFile('{'), { ok: false, error: 'invalid-json' });
assert.deepEqual(parseChainsFile('[]'), { ok: false, error: 'invalid-data' });
assert.deepEqual(parseChainsFile('x'.repeat(MAX_CHAINS_IMPORT_SIZE + 1)), {
  ok: false,
  error: 'too-large',
});
expectError({ ...payload([]), format: 'other' }, 'wrong-format');
expectError({ ...payload([]), formatVersion: 2 }, 'unsupported-version');
expectError({ ...payload([]), chains: 'nope' }, 'invalid-data');
expectError(payload([]), 'empty');
expectError(payload(Array.from({ length: MAX_CHAINS + 1 }, (_, index) => ({
  name: `Chain ${index}`,
  scope: 'selection-or-block',
  steps: [],
}))), 'too-many-chains');
expectError(payload([{
  name: 'Too many steps',
  scope: 'selection-or-block',
  steps: Array.from({ length: MAX_CHAIN_STEPS + 1 }, () => ({
    builtinId: 'normalize-dates',
    params: {},
  })),
}]), 'too-many-steps');
expectError(payload([null, 42]), 'invalid-data');

const bomParsed = parseChainsFile(`\uFEFF${JSON.stringify(payload([{
  name: 'BOM chain',
  scope: 'selection-or-block',
  steps: [{ builtinId: 'transliterate', params: {} }],
}])).replace(/,/g, ',\r\n')}`);
assert.equal(bomParsed.ok, true);

const messy = parseChainsFile(JSON.stringify(payload([{
  name: '   ',
  scope: 'nope',
  preview: 'yes',
  steps: [
    {
      builtinId: 'normalize-dates',
      params: {
        format: 'yyyy',
        bad: { nested: true },
        long: 'x'.repeat(1025),
        count: 2,
        flag: true,
      },
    },
    { builtinId: '', params: {} },
    { params: {} },
  ],
}])));
assert.equal(messy.ok, true);
if (messy.ok) {
  assert.equal(messy.repaired, true);
  assert.equal(messy.chains[0].name, 'Chain');
  assert.equal(messy.chains[0].scope, 'selection-or-block');
  assert.equal(messy.chains[0].preview, false);
  assert.equal(messy.chains[0].steps.length, 1);
  assert.deepEqual(messy.chains[0].steps[0].params, {
    format: 'yyyy',
    count: 2,
    flag: true,
  });
}

const unknownStep = parseChainsFile(JSON.stringify(payload([{
  name: 'Future',
  scope: 'selection-or-document-body',
  steps: [{ builtinId: 'future-step', params: { option: 'value' } }],
}])));
assert.equal(unknownStep.ok, true);
if (unknownStep.ok) {
  assert.equal(unknownStep.chains[0].steps[0].builtinId, 'future-step');
  assert.deepEqual(unknownStep.chains[0].steps[0].params, { option: 'value' });
  assert.equal(unknownStep.chains[0].scope, 'selection-or-document-body');
}

const emptyChain = parseChainsFile(JSON.stringify(payload([{
  name: 'Empty',
  scope: 'selection-or-block',
  steps: [],
}])));
assert.equal(emptyChain.ok, true);
if (emptyChain.ok) {
  assert.equal(emptyChain.chains[0].steps.length, 0);
  assert.deepEqual(emptyChain.summary, { chains: 1, steps: 0 });
}

const duplicateIds = parseChainsFile(JSON.stringify(payload([
  {
    id: 'same',
    name: 'One',
    scope: 'selection-or-block',
    steps: [{ id: 'same-step', builtinId: 'transliterate', params: {} }],
  },
  {
    id: 'same',
    name: 'Two',
    scope: 'selection-or-block',
    steps: [{ id: 'same-step', builtinId: 'transliterate', params: {} }],
  },
])));
assert.equal(duplicateIds.ok, true);
if (duplicateIds.ok) {
  assert.equal(duplicateIds.chains.length, 2);
  assert.notEqual(duplicateIds.chains[0].id, duplicateIds.chains[1].id);
  assert.notEqual(
    duplicateIds.chains[0].steps[0].id,
    duplicateIds.chains[1].steps[0].id,
  );
}

const twentyChains = Array.from({ length: MAX_CHAINS }, (_, index) => ({
  name: `Chain ${index}`,
  scope: 'selection-or-block',
  steps: Array.from({ length: MAX_CHAIN_STEPS }, () => ({
    builtinId: 'transliterate',
    params: {},
  })),
}));
const maxParsed = parseChainsFile(JSON.stringify(payload(twentyChains)));
assert.equal(maxParsed.ok, true);
if (maxParsed.ok) {
  assert.deepEqual(maxParsed.summary, { chains: MAX_CHAINS, steps: MAX_CHAINS * MAX_CHAIN_STEPS });
}

assert.deepEqual(
  summarizeChains(sampleChains),
  { chains: 1, steps: 2 },
);

console.log('ALL CHAIN TRANSFER TESTS PASS');
