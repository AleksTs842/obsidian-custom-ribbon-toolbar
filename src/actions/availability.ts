import type { Editor } from 'obsidian';
import { canRunBuiltin, getBuiltin } from './builtin';

export type DisabledReason = 'editor' | 'table' | 'selection' | 'text' | null;

export interface AvailabilityContext {
  editor: Editor | null;
  hasText: boolean;
  hasSelection: boolean;
  inTable?: boolean;
}

export interface AvailabilityResult {
  available: boolean;
  reason: DisabledReason;
}

/** Shared availability rules for toolbar buttons and the toolbar search. */
export function evaluateAvailability(
  builtinId: string | undefined,
  requiresText: boolean,
  context: AvailabilityContext,
): AvailabilityResult {
  const action = builtinId ? getBuiltin(builtinId) : undefined;
  let available = true;
  let reason: DisabledReason = null;

  if (action) {
    available = canRunBuiltin(action, context.editor, {
      hasText: context.hasText,
      hasSelection: context.hasSelection,
      inTable: context.inTable,
    });
    if (!available) {
      if (action.needsEditor !== false && !context.editor) reason = 'editor';
      else if (action.requiresTable && context.inTable === false) reason = 'table';
      else if (action.requiresSelection && !context.hasSelection) reason = 'selection';
      else if (action.requiresTextTarget && !context.hasText) reason = 'text';
    }
  }

  if (requiresText && !context.hasText) {
    available = false;
    if (!reason) reason = 'text';
  }

  return { available, reason };
}
