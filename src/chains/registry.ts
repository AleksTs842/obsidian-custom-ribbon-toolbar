import type { BuiltinAction } from '../actions/builtin';
import type { ChainTransform } from './types';

const chainable = new Map<string, ChainTransform>();

/**
 * Register a built-in action that can be used as a chain step.
 * Registration happens at the end of `builtin.ts`, after BUILTINS is defined.
 */
export function registerChainable(action: BuiltinAction): void {
  const capability = action.chainable;
  if (!capability) return;

  if (chainable.has(action.id)) {
    throw new Error(`Chainable builtin '${action.id}' is already registered.`);
  }

  chainable.set(action.id, {
    builtinId: action.id,
    labelKey: action.labelKey,
    titleKey: capability.titleKey,
    descKey: action.descKey,
    icon: action.icon,
    params: capability.params,
    defaults: capability.defaults,
    transform: capability.transform,
    validate: capability.validate,
  });
}

export function getChainableTransforms(): ChainTransform[] {
  return Array.from(chainable.values());
}

export function getChainableTransform(builtinId: string): ChainTransform | undefined {
  return chainable.get(builtinId);
}
