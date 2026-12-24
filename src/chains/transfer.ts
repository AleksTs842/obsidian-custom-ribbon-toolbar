import type { ChainConfig } from './types';
import { MAX_CHAINS, MAX_CHAIN_STEPS } from './constants';
import { newId, normalizeChains } from '../config/store';

export const CHAINS_EXPORT_FORMAT = 'custom-ribbon-toolbar-chains';
export const CHAINS_FORMAT_VERSION = 1;
export const MAX_CHAINS_IMPORT_SIZE = 2_000_000;

export interface ChainsSummary {
  chains: number;
  steps: number;
}

export type ChainsImportError =
  | 'too-large'
  | 'invalid-json'
  | 'wrong-format'
  | 'unsupported-version'
  | 'invalid-data'
  | 'empty'
  | 'too-many-chains'
  | 'too-many-steps';

export type ChainsImportResult =
  | {
    ok: true;
    chains: ChainConfig[];
    summary: ChainsSummary;
    repaired: boolean;
    pluginVersion: string;
    exportedAt: string;
  }
  | {
    ok: false;
    error: ChainsImportError;
  };

interface PortableChainStep {
  builtinId: string;
  params: ChainConfig['steps'][number]['params'];
}

interface PortableChain {
  name: string;
  scope: ChainConfig['scope'];
  preview: boolean;
  steps: PortableChainStep[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function portableChain(chain: ChainConfig): PortableChain {
  return {
    name: chain.name,
    scope: chain.scope,
    preview: chain.preview === true,
    steps: chain.steps.map(step => ({
      builtinId: step.builtinId,
      params: { ...step.params },
    })),
  };
}

export function summarizeChains(chains: ChainConfig[]): ChainsSummary {
  let steps = 0;
  for (const chain of chains) steps += chain.steps.length;
  return { chains: chains.length, steps };
}

export function serializeChains(chains: ChainConfig[], pluginVersion: string): string {
  return JSON.stringify({
    format: CHAINS_EXPORT_FORMAT,
    formatVersion: CHAINS_FORMAT_VERSION,
    pluginVersion,
    exportedAt: new Date().toISOString(),
    chains: chains.map(portableChain),
  }, null, 2);
}

export function chainsFileName(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `custom-ribbon-toolbar-chains-${year}-${month}-${day}.json`;
}

function withFreshIds(chains: unknown[]): unknown[] {
  return chains.map(item => {
    if (!isObject(item)) return item;
    const steps = Array.isArray(item.steps)
      ? item.steps.map((step: unknown) => (isObject(step) ? { ...step, id: newId('step') } : step))
      : item.steps;
    return { ...item, id: newId('chain'), steps };
  });
}

export function parseChainsFile(text: string): ChainsImportResult {
  if (text.length > MAX_CHAINS_IMPORT_SIZE) return { ok: false, error: 'too-large' };

  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'invalid-json' };
  }
  if (!isObject(raw)) return { ok: false, error: 'invalid-data' };
  if (raw.format !== CHAINS_EXPORT_FORMAT) return { ok: false, error: 'wrong-format' };
  if (raw.formatVersion !== CHAINS_FORMAT_VERSION) {
    return { ok: false, error: 'unsupported-version' };
  }
  if (!Array.isArray(raw.chains)) return { ok: false, error: 'invalid-data' };
  if (raw.chains.length === 0) return { ok: false, error: 'empty' };
  if (raw.chains.length > MAX_CHAINS) return { ok: false, error: 'too-many-chains' };
  for (const item of raw.chains) {
    if (isObject(item) && Array.isArray(item.steps) && item.steps.length > MAX_CHAIN_STEPS) {
      return { ok: false, error: 'too-many-steps' };
    }
  }

  const repaired = { value: false };
  const chains = normalizeChains(withFreshIds(raw.chains), repaired);
  if (chains.length === 0) return { ok: false, error: 'invalid-data' };

  return {
    ok: true,
    chains,
    summary: summarizeChains(chains),
    repaired: repaired.value,
    pluginVersion: typeof raw.pluginVersion === 'string' ? raw.pluginVersion : '',
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
  };
}
