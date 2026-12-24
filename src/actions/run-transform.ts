import { Notice } from 'obsidian';
import type { Editor, EditorPosition } from 'obsidian';
import type { BuiltinContext } from './builtin';
import { captureEditorOperation, type EditorOperation } from './editor-operation';
import { resolveScope } from './scope';
import type { I18nKey } from '../i18n';
import {
  MAX_INPUT_LENGTH,
  MAX_OUTPUT_LENGTH,
  type ParamSpec,
  type ParamValidationError,
  type ParamValues,
  type ProtectionOptions,
  type ScopePolicy,
  type TransformFn,
  type TransformResult,
  type TransformScope,
  type TransformStats,
} from './transform';
import { openParamModal } from '../modals/params';
import { t } from '../i18n';

export interface TransformActionDefinition {
  builtinId: string;
  labelKey: I18nKey;
  /** Dialog title, separate from the action label and its ellipsis. */
  titleKey?: I18nKey;
  descriptionKey: I18nKey;
  icon: string;
  commandId: string;
  params: ParamSpec[];
  defaults: ParamValues;
  scope: ScopePolicy;
  protection: ProtectionOptions;
  transform: TransformFn;
  /** Context-aware variant used by toolbar commands; chains keep using `transform`. */
  contextTransform?: (
    ctx: BuiltinContext,
    scope: TransformScope,
    params: ParamValues,
  ) => TransformResult;
  validate?: (params: ParamValues) => ParamValidationError[];
  /** Initial dialog values used only when running an individual command. */
  prefill?: (ctx: BuiltinContext, scope: TransformScope) => ParamValues;
  successNoticeKey?: I18nKey;
  emptyScopeNoticeKey?: I18nKey;
  apply?: TransformApplyFn;
}

export type TransformApplyFn = (
  ctx: BuiltinContext,
  scope: TransformScope,
  result: TransformResult,
  params: ParamValues,
  operation: EditorOperation,
) => void | Promise<void>;

function statsVars(stats: TransformStats): Record<string, string | number> {
  const vars: Record<string, string | number> = { count: stats.count };
  if (stats.removedLines !== undefined) vars.removedLines = stats.removedLines;
  if (stats.addedLines !== undefined) vars.addedLines = stats.addedLines;
  if (stats.links !== undefined) vars.links = stats.links;
  if (stats.skipped !== undefined) vars.skipped = stats.skipped;
  if (stats.tags !== undefined) vars.tags = stats.tags;
  return vars;
}

export async function runTransform(
  ctx: BuiltinContext,
  definition: TransformActionDefinition,
): Promise<void> {
  const editor = ctx.editor;
  if (!editor) {
    new Notice(t('notice.noEditor'));
    return;
  }

  editor.focus();
  const scope = resolveScope(editor, definition.scope);
  if (!scope) {
    new Notice(t(definition.emptyScopeNoticeKey
      ?? (definition.scope === 'selection-or-block' ? 'notice.blockRequired' : 'notice.selectionRequired')));
    return;
  }

  if (scope.text.length > MAX_INPUT_LENGTH) {
    new Notice(t('notice.inputTooLarge'));
    return;
  }

  const operation = captureEditorOperation(ctx);
  if (!operation) return;

  let params = definition.defaults;
  if (definition.params.length > 0) {
    const initialValues = {
      ...definition.defaults,
      ...(definition.prefill?.(ctx, scope) ?? {}),
    };
    const values = await openParamModal({
      app: ctx.app,
      signal: operation.signal,
      titleKey: definition.titleKey ?? definition.labelKey,
      specs: definition.params,
      values: initialValues,
      ...(definition.validate ? { validate: definition.validate } : {}),
    });
    if (!values) return;
    params = values;
  }

  if (!operation.canApply()) return;

  let result: TransformResult;
  try {
    result = definition.contextTransform
      ? definition.contextTransform(ctx, scope, params)
      : await definition.transform(scope, params, operation.signal);
  } catch (error) {
    console.error('Custom Ribbon Toolbar: transform failed', definition.builtinId, error);
    if (operation.canApply()) new Notice(t('notice.operationFailed'));
    return;
  }

  if (!operation.canApply()) return;
  if (!result.ok) {
    new Notice(t(result.error?.messageKey ?? 'notice.invalidParams', result.error?.stepId
      ? { step: result.error.stepId }
      : undefined));
    return;
  }

  if (result.text.length > MAX_OUTPUT_LENGTH) {
    new Notice(t('notice.outputTooLarge'));
    return;
  }

  if (!result.changed) {
    new Notice(t(result.emptyReason === 'no-matches' ? 'notice.noMatches' : 'notice.noChanges'));
    return;
  }

  if (definition.apply) {
    try {
      await definition.apply(ctx, scope, result, params, operation);
    } catch (error) {
      console.error('Custom Ribbon Toolbar: transform apply failed', definition.builtinId, error);
      if (operation.canApply()) new Notice(t('notice.operationFailed'));
      return;
    }
  } else if (!applyTransformResult(editor, scope, result.text)) {
    return;
  }

  if (definition.successNoticeKey && !operation.signal.aborted) {
    new Notice(t(definition.successNoticeKey, statsVars(result.stats)));
  }
}

export function applyTransformResult(
  editor: Editor,
  scope: TransformScope,
  text: string,
): boolean {
  if (text === scope.text) return false;
  if (editor.getValue() !== scope.fullText) {
    new Notice(t('notice.editCancelled'));
    return false;
  }

  const cursorOffset = editor.posToOffset(editor.getCursor());
  editor.replaceRange(
    text,
    editor.offsetToPos(scope.from),
    editor.offsetToPos(scope.to),
  );

  if (scope.kind === 'selection') {
    editor.setSelection(
      editor.offsetToPos(scope.from),
      editor.offsetToPos(scope.from + text.length),
    );
  } else {
    const nextCursor = cursorOffset < scope.from
      ? cursorOffset
      : Math.min(cursorOffset, scope.from + text.length);
    editor.setCursor(editor.offsetToPos(nextCursor));
  }

  editor.focus();
  return true;
}

export function insertTextAtCursor(
  editor: Editor,
  text: string,
  pos: EditorPosition = editor.getCursor('to'),
): boolean {
  if (!text) return false;
  editor.replaceRange(text, pos, pos);
  editor.focus();
  return true;
}
