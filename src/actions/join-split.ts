import { BUILTIN_IDS } from './builtin-ids';
import {
  fail,
  noChange,
  ok,
  type ParamValues,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import {
  joinScopeLines,
  parseListItem,
  splitScopeLines,
} from './lines';

const HEADING_LINE = /^[ \t]{0,3}#{1,6}[ \t]/;
const QUOTE_LINE = /^[ \t]{0,3}>/;
const LIST_ITEM_LINE = /^[ \t]*([-*+]|\d+[.)])[ \t]+/;
const TABLE_ROW_LINE = /^[ \t]*\|/;
const FENCE_LINE = /^[ \t]{0,3}(`{3,}|~{3,})/;

function getString(params: ParamValues, name: string, fallback: string): string {
  const value = params[name];
  return typeof value === 'string' ? value : fallback;
}

function getBoolean(params: ParamValues, name: string, fallback: boolean): boolean {
  const value = params[name];
  return typeof value === 'boolean' ? value : fallback;
}

function isBlockLine(line: string): boolean {
  return HEADING_LINE.test(line)
    || QUOTE_LINE.test(line)
    || TABLE_ROW_LINE.test(line)
    || FENCE_LINE.test(line);
}

function validateSeparator(separator: string): TransformResult | null {
  if (separator.length === 0) {
    return fail('invalid-params', 'notice.separatorEmpty');
  }
  if (/[\r\n]/u.test(separator)) {
    return fail('invalid-params', 'notice.invalidParams');
  }
  return null;
}

export function joinLinesText(
  scope: TransformScope,
  params: ParamValues = {},
): TransformResult {
  const separator = getString(params, 'separator', ', ');
  const separatorError = validateSeparator(separator);
  if (separatorError) return separatorError;

  const trimItems = getBoolean(params, 'trimItems', true);
  const skipEmpty = getBoolean(params, 'skipEmpty', true);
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

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '') continue;
    if (flags[index] || isBlockLine(line) || LIST_ITEM_LINE.test(line)) {
      return fail('unsupported-content', 'notice.joinUnsupported');
    }
  }

  let items = lines.filter(line => !skipEmpty || line.trim() !== '');
  if (trimItems) items = items.map(line => line.trim());
  if (items.length <= 1) return noChange(scope.text, { count: 0 });

  const result = items.join(separator) + (trailingNewline ? '\n' : '');
  if (result === scope.text) return noChange(scope.text, { count: 0 });
  return ok(scope.text, result, { count: items.length });
}

export function splitLinesText(
  scope: TransformScope,
  params: ParamValues = {},
): TransformResult {
  const separator = getString(params, 'separator', ',');
  const separatorError = validateSeparator(separator);
  if (separatorError) return separatorError;

  const trimItems = getBoolean(params, 'trimItems', true);
  const skipEmpty = getBoolean(params, 'skipEmpty', true);
  const { lines, trailingNewline } = splitScopeLines(scope.text);
  const ranges = collectProtectedRanges(scope, {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    links: true,
    inlineCode: false,
    math: false,
    comments: false,
  });
  const flags = protectedLineFlags(scope.text, ranges);
  const output: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (flags[index] || isBlockLine(line)) {
      output.push(line);
      continue;
    }

    const item = parseListItem(line);
    if (item) {
      let prefix = line.slice(0, item.contentStart);
      let content = item.text;
      const task = /^\[[ xX]\][ \t]+/.exec(content);
      if (task) {
        prefix += task[0];
        content = content.slice(task[0].length);
      }

      let parts = content.split(separator);
      if (trimItems) parts = parts.map(part => part.trim());
      if (skipEmpty) parts = parts.filter(part => part !== '');
      if (parts.length < 2) {
        output.push(line);
        continue;
      }

      output.push(prefix + parts[0]);
      for (const part of parts.slice(1)) {
        output.push(`${item.indent}  ${part}`);
      }
      continue;
    }

    let parts = line.split(separator);
    if (trimItems) parts = parts.map(part => part.trim());
    if (skipEmpty) parts = parts.filter(part => part !== '');
    if (parts.length < 2) {
      output.push(line);
      continue;
    }
    output.push(...parts);
  }

  const added = output.length - lines.length;
  if (added === 0) return noChange(scope.text, { count: 0, addedLines: 0 });
  return ok(scope.text, joinScopeLines(output, trailingNewline), {
    count: added,
    addedLines: added,
  });
}

const separatorSpec = {
  name: 'separator',
  type: 'text' as const,
  labelKey: 'param.separator' as const,
  descriptionKey: 'param.separatorJoinHint' as const,
  defaultValue: ', ',
  required: true,
  maxLength: 64,
  forbidNewlines: true,
  allowWhitespace: true,
};

const trimItemsSpec = {
  name: 'trimItems',
  type: 'boolean' as const,
  labelKey: 'param.trimItems' as const,
  defaultValue: true,
};

const skipEmptySpec = {
  name: 'skipEmpty',
  type: 'boolean' as const,
  labelKey: 'param.skipEmpty' as const,
  defaultValue: true,
};

export const joinLinesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.joinLines,
  labelKey: 'button.joinLines',
  titleKey: 'dialog.joinLinesTitle',
  descriptionKey: 'desc.joinLines',
  icon: 'combine',
  commandId: 'join-lines',
  params: [separatorSpec, trimItemsSpec, skipEmptySpec],
  defaults: { separator: ', ', trimItems: true, skipEmpty: true },
  scope: 'selection-or-block',
  protection: {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    inlineCode: false,
    math: false,
    comments: false,
    links: false,
  },
  transform: joinLinesText,
  successNoticeKey: 'notice.joinLinesDone',
  emptyScopeNoticeKey: 'notice.blockRequired',
};

export const splitLinesAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.splitLinesBySeparator,
  labelKey: 'button.splitBySeparator',
  titleKey: 'dialog.splitBySeparatorTitle',
  descriptionKey: 'desc.splitBySeparator',
  icon: 'split',
  commandId: 'split-lines-by-separator',
  params: [
    {
      ...separatorSpec,
      descriptionKey: 'param.separatorSplitHint' as const,
      defaultValue: ',',
    },
    trimItemsSpec,
    skipEmptySpec,
  ],
  defaults: { separator: ',', trimItems: true, skipEmpty: true },
  scope: 'selection-or-block',
  protection: {
    frontmatter: true,
    fencedCode: true,
    tableRows: true,
    links: true,
    inlineCode: false,
    math: false,
    comments: false,
  },
  transform: splitLinesText,
  successNoticeKey: 'notice.splitLinesDone',
  emptyScopeNoticeKey: 'notice.blockRequired',
};
