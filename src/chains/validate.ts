import type { I18nKey } from '../i18n';
import { validateParams } from '../modals/params';
import { MAX_CHAIN_STEPS } from './constants';
import { getChainableTransform } from './registry';
import type { ChainConfig } from './types';

export type ChainIssue = 'empty' | 'too-many-steps' | 'unknown-step' | 'invalid-params';

export const CHAIN_ISSUE_KEYS: Record<ChainIssue, I18nKey> = {
  empty: 'chain.issue.empty',
  'too-many-steps': 'chain.issue.tooManySteps',
  'unknown-step': 'chain.issue.unknownStep',
  'invalid-params': 'chain.issue.invalidParams',
};

/**
 * Check whether a chain can run with the currently registered transforms.
 * Returns the first blocking issue, or null when the chain is runnable.
 */
export function chainIssue(chain: ChainConfig): ChainIssue | null {
  if (chain.steps.length === 0) return 'empty';
  if (chain.steps.length > MAX_CHAIN_STEPS) return 'too-many-steps';

  for (const step of chain.steps) {
    const transform = getChainableTransform(step.builtinId);
    if (!transform) return 'unknown-step';

    const params = { ...transform.defaults, ...step.params };
    if (validateParams(transform.params, params).length > 0) return 'invalid-params';
    if ((transform.validate?.(params) ?? []).length > 0) return 'invalid-params';
  }

  return null;
}
