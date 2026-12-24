import { Notice } from 'obsidian';
import type { BuiltinContext } from './builtin';
import {
  MAX_INPUT_LENGTH,
  fail,
  noChange,
  ok,
  type ParamSpec,
  type ParamValidationError,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import { resolveScope } from './scope';
import { applyTransformResult } from './run-transform';
import { captureEditorOperation } from './editor-operation';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import { joinScopeLines, splitScopeLines } from './lines';
import { t } from '../i18n';
import { openWrapModal } from '../modals/wrap';
import type { WrapRecentEntry } from '../types';
import type { ChainableCapability } from '../chains/types';

export interface WrapLinesParams {
  prefix: string;
  suffix: string;
}

export const MAX_WRAP_RECENT = 10;

const prefixSpec: ParamSpec = {
  name: 'prefix',
  type: 'text',
  labelKey: 'param.prefix',
  defaultValue: '',
  maxLength: 64,
  forbidNewlines: true,
};

const suffixSpec: ParamSpec = {
  name: 'suffix',
  type: 'text',
  labelKey: 'param.suffix',
  defaultValue: '',
  maxLength: 64,
  forbidNewlines: true,
};

export const wrapChainable: ChainableCapability = {
  titleKey: 'dialog.wrapLinesTitle',
  params: [prefixSpec, suffixSpec],
  defaults: { prefix: '', suffix: '' },
  transform: wrapLinesText,
  validate: (params): ParamValidationError[] => {
    const prefix = typeof params.prefix === 'string' ? params.prefix : '';
    const suffix = typeof params.suffix === 'string' ? params.suffix : '';
    if (prefix === '' && suffix === '') {
      return [{ name: 'prefix', messageKey: 'param.error.wrapEmpty' }];
    }
    if (prefix.length > 64 || suffix.length > 64) {
      return [{ name: 'prefix', messageKey: 'param.error.tooLong' }];
    }
    if (/[\r\n]/u.test(prefix) || /[\r\n]/u.test(suffix)) {
      return [{ name: 'prefix', messageKey: 'param.error.newline' }];
    }
    return [];
  },
};

function getString(params: ParamValues, name: string, fallback: string): string {
  const value = params[name];
  return typeof value === 'string' ? value : fallback;
}

export function wrapLinesText(
  scope: TransformScope,
  params: ParamValues = {},
): TransformResult {
  const prefix = getString(params, 'prefix', '');
  const suffix = getString(params, 'suffix', '');

  if (prefix === '' && suffix === '') {
    return fail('invalid-params', 'notice.invalidParams');
  }
  if (/[\r\n]/u.test(prefix) || /[\r\n]/u.test(suffix)) {
    return fail('invalid-params', 'notice.invalidParams');
  }

  const { lines, trailingNewline } = splitScopeLines(scope.text);
  const ranges = collectProtectedRanges(scope, {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    inlineCode: false,
    math: false,
    comments: false,
    links: false,
  });
  const flags = protectedLineFlags(scope.text, ranges);
  let wrapped = 0;

  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === '' || flags[index]) continue;
    lines[index] = prefix + lines[index] + suffix;
    wrapped += 1;
  }

  if (wrapped === 0) return noChange(scope.text, { count: 0 });
  return ok(scope.text, joinScopeLines(lines, trailingNewline), { count: wrapped });
}

export function promoteWrapRecent(
  recent: readonly WrapRecentEntry[],
  prefix: string,
  suffix: string,
): WrapRecentEntry[] {
  const key = `${prefix}\u0000${suffix}`;
  const next = [
    { prefix, suffix },
    ...recent.filter(entry => `${entry.prefix}\u0000${entry.suffix}` !== key),
  ];
  return next.slice(0, MAX_WRAP_RECENT);
}

export async function runWrap(ctx: BuiltinContext): Promise<void> {
  const editor = ctx.editor;
  if (!editor) {
    new Notice(t('notice.noEditor'));
    return;
  }

  editor.focus();
  const scope = resolveScope(editor, 'selection-or-block');
  if (!scope) {
    new Notice(t('notice.blockRequired'));
    return;
  }
  if (scope.text.length > MAX_INPUT_LENGTH) {
    new Notice(t('notice.inputTooLarge'));
    return;
  }

  const operation = captureEditorOperation(ctx);
  if (!operation) return;
  const recent = ctx.plugin.settings.wrap?.recent ?? [];
  const initial = recent[0] ?? { prefix: '', suffix: '' };
  const values = await openWrapModal({
    app: ctx.app,
    signal: operation.signal,
    prefix: initial.prefix,
    suffix: initial.suffix,
    recent,
    onClearRecent: async () => {
      if (operation.signal.aborted) return false;
      const previous = ctx.plugin.settings.wrap;
      const next = { recent: [] };
      ctx.plugin.settings.wrap = next;
      const saved = await ctx.plugin.saveSettings();
      if (!saved && ctx.plugin.settings.wrap === next) ctx.plugin.settings.wrap = previous;
      return saved;
    },
  });
  if (!values || !operation.canApply()) return;

  const result = wrapLinesText(scope, { prefix: values.prefix, suffix: values.suffix });
  if (!result.ok) {
    new Notice(t(result.error?.messageKey ?? 'notice.invalidParams'));
    return;
  }
  if (!result.changed) {
    new Notice(t('notice.noChanges'));
    return;
  }

  if (!applyTransformResult(editor, scope, result.text)) return;

  ctx.plugin.settings.wrap = {
    recent: promoteWrapRecent(
      ctx.plugin.settings.wrap?.recent ?? [],
      values.prefix,
      values.suffix,
    ),
  };
  await ctx.plugin.saveSettings();

  if (!operation.signal.aborted) {
    new Notice(t('notice.wrapLinesDone', { count: result.stats.count }));
  }
}
