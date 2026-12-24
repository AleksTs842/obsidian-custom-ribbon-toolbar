import { Notice } from 'obsidian';
import type { BuiltinContext } from '../actions/builtin';
import {
  MAX_INPUT_LENGTH,
  MAX_OUTPUT_LENGTH,
  type TransformResult,
  type TransformError,
  type TransformScope,
  type TransformStats,
} from '../actions/transform';
import { resolveScope } from '../actions/scope';
import { applyTransformResult } from '../actions/run-transform';
import { captureEditorOperation } from '../actions/editor-operation';
import { validateParams } from '../modals/params';
import { showPreview } from '../modals/preview';
import { ChainPickerModal } from '../modals/chain-picker';
import { t } from '../i18n';
import { getChainableTransform } from './registry';
import type {
  ChainConfig,
  ChainRunResult,
  ChainStepResult,
} from './types';
import { MAX_CHAIN_STEPS } from './constants';

function mergeStats(target: TransformStats, source: TransformStats): void {
  target.count += source.count;
  if (source.removedLines !== undefined) {
    target.removedLines = (target.removedLines ?? 0) + source.removedLines;
  }
  if (source.addedLines !== undefined) {
    target.addedLines = (target.addedLines ?? 0) + source.addedLines;
  }
  if (source.links !== undefined) {
    target.links = (target.links ?? 0) + source.links;
  }
  if (source.skipped !== undefined) {
    target.skipped = (target.skipped ?? 0) + source.skipped;
  }
  if (source.tags !== undefined) {
    target.tags = (target.tags ?? 0) + source.tags;
  }
}

function failChain(
  scope: TransformScope,
  steps: ChainStepResult[],
  stats: TransformStats,
  error: TransformError,
): ChainRunResult {
  return {
    ok: false,
    text: scope.text,
    changed: false,
    steps,
    stats,
    errorStepId: error.stepId,
    error,
  };
}

export async function runChainSteps(
  scope: TransformScope,
  chain: ChainConfig,
  signal?: AbortSignal,
): Promise<ChainRunResult> {
  const stats: TransformStats = { count: 0 };
  const steps: ChainStepResult[] = [];

  if (scope.text.length > MAX_INPUT_LENGTH) {
    return failChain(scope, steps, stats, {
      code: 'input-too-large',
      messageKey: 'notice.inputTooLarge',
    });
  }

  if (chain.steps.length > MAX_CHAIN_STEPS) {
    return failChain(scope, steps, stats, {
      code: 'invalid-params',
      messageKey: 'notice.invalidParams',
    });
  }

  let current = scope.text;
  let changed = false;

  const plan = chain.steps.map(step => ({ ...step, params: { ...step.params } }));
  for (const step of plan) {
    if (signal?.aborted) {
      return failChain(scope, steps, stats, { code: 'cancelled', messageKey: 'notice.editCancelled', stepId: step.id });
    }
    const transform = getChainableTransform(step.builtinId);
    if (!transform) {
      return failChain(scope, steps, stats, {
        code: 'unsupported-content',
        messageKey: 'notice.chainFailed',
        stepId: step.id,
      });
    }

    const params = { ...transform.defaults, ...step.params };
    const validationErrors = validateParams(transform.params, params);
    const extraErrors = transform.validate?.(params) ?? [];
    const firstError = validationErrors[0] ?? extraErrors[0];
    if (firstError) {
      return failChain(scope, steps, stats, {
        code: 'invalid-params',
        messageKey: firstError.messageKey,
        stepId: step.id,
      });
    }

    let result: TransformResult;
    try {
      result = await transform.transform({ ...scope, text: current }, params, signal);
    } catch (error) {
      console.error('Custom Ribbon Toolbar: chain step failed', step.builtinId, error);
      return failChain(scope, steps, stats, {
        code: 'operation-failed',
        messageKey: 'notice.operationFailed',
        stepId: step.id,
      });
    }

    if (result.ok && result.text.length > MAX_OUTPUT_LENGTH) {
      return failChain(scope, steps, stats, { code: 'output-too-large', messageKey: 'notice.outputTooLarge', stepId: step.id });
    }
    const stepResult: ChainStepResult = {
      stepId: step.id,
      builtinId: step.builtinId,
      ok: result.ok,
      changed: result.changed,
      stats: result.stats,
      error: result.error,
    };
    steps.push(stepResult);

    if (!result.ok) {
      const error = result.error ?? {
        code: 'unsupported-content',
        messageKey: 'notice.chainFailed',
      };
      return failChain(scope, steps, stats, { ...error, stepId: step.id });
    }

    current = result.text;
    changed = changed || result.changed;
    mergeStats(stats, result.stats);
  }

  if (signal?.aborted) {
    return failChain(scope, steps, stats, { code: 'cancelled', messageKey: 'notice.editCancelled' });
  }
  return {
    ok: true,
    text: current,
    changed,
    steps,
    stats,
  };
}

function builtinLabel(builtinId: string): string {
  const transform = getChainableTransform(builtinId);
  return transform ? t(transform.labelKey) : builtinId;
}

export function chainStepLabel(chain: ChainConfig, stepId: string | undefined): string {
  if (!stepId) return '?';
  const index = chain.steps.findIndex(step => step.id === stepId);
  if (index < 0) return '?';
  return `${index + 1}: ${builtinLabel(chain.steps[index].builtinId)}`;
}

export async function runChain(ctx: BuiltinContext, chain: ChainConfig): Promise<void> {
  const editor = ctx.editor;
  if (!editor) {
    new Notice(t('notice.noEditor'));
    return;
  }

  editor.focus();
  const scope = resolveScope(editor, chain.scope);
  if (!scope) {
    new Notice(t('notice.blockRequired'));
    return;
  }

  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const result = await runChainSteps(scope, chain, operation.signal);
  if (!operation.canApply()) return;
  if (!result.ok) {
    if (result.errorStepId) {
      new Notice(t('notice.chainFailed', {
        step: chainStepLabel(chain, result.errorStepId),
      }) + (result.error && result.error.messageKey !== 'notice.chainFailed'
        ? ` ${t(result.error.messageKey)}` : ''));
    } else {
      new Notice(t(result.error?.messageKey === 'notice.chainFailed'
        ? 'notice.operationFailed' : result.error?.messageKey ?? 'notice.operationFailed'));
    }
    return;
  }

  if (!result.changed) {
    new Notice(t('notice.noChanges'));
    return;
  }

  if (chain.preview) {
    const confirmed = await showPreview({
      app: ctx.app,
      signal: operation.signal,
      titleKey: 'preview.title',
      before: scope.text,
      after: result.text,
      stats: result.stats,
    });
    if (!confirmed) return;
  }

  if (!operation.canApply() || !applyTransformResult(editor, scope, result.text)) return;
  new Notice(t('notice.chainDone', { count: result.steps.length }));
}

export function runChainPicker(ctx: BuiltinContext): void {
  const chains = ctx.plugin.settings.chains;
  if (chains.length === 0) {
    new Notice(t('notice.chainEmpty'));
    return;
  }
  const operation = captureEditorOperation(ctx);
  if (!operation) return;

  new ChainPickerModal(ctx.app, {
    chains,
    signal: operation.signal,
    onSelect: chain => {
      if (operation.canApply()) void runChain(ctx, chain);
    },
  }).open();
}
