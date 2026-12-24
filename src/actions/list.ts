import { BUILTIN_IDS } from './builtin-ids';
import {
  noChange,
  ok,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import { collectProtectedRanges, protectedLineFlags } from '../utils/markdown-ranges';
import {
  joinScopeLines,
  parseListItem,
  renumberListLines,
  splitScopeLines,
  type ListItemInfo,
} from './lines';

export type ListKind = 'bullet' | 'number';

const LIST_PROTECTION = {
  frontmatter: true,
  fencedCode: true,
  tableRows: true,
  inlineCode: false,
  math: false,
  comments: false,
  links: false,
};

function isActionable(
  line: string,
  item: ListItemInfo | null,
  protectedLine: boolean,
): boolean {
  if (protectedLine || line.trim() === '') return false;
  if (item) return true;
  // Indented non-item lines are continuations of the previous list item.
  return !/^\s/u.test(line);
}

function isTarget(item: ListItemInfo, kind: ListKind): boolean {
  return kind === 'bullet' ? !item.ordered : item.ordered;
}

function stripListItem(item: ListItemInfo): string {
  let text = item.text;
  if (/^\[[ xX]\][ \t]+/u.test(text)) {
    text = text.replace(/^\[[ xX]\][ \t]+/u, '');
  }
  return `${item.indent}${text}`;
}

function convertLine(line: string, item: ListItemInfo | null, kind: ListKind): string {
  const marker = kind === 'bullet' ? '-' : '1.';
  if (item) return `${item.indent}${marker}${item.spacing || ' '}${item.text}`;

  const match = /^(\s*)(.*)$/u.exec(line);
  const indent = match?.[1] ?? '';
  const text = match?.[2] ?? line;
  return `${indent}${marker} ${text}`;
}

export function toggleListText(scope: TransformScope, kind: ListKind): TransformResult {
  const { lines, trailingNewline } = splitScopeLines(scope.text);
  const ranges = collectProtectedRanges(scope, LIST_PROTECTION);
  const flags = protectedLineFlags(scope.text, ranges);
  const items = lines.map(line => parseListItem(line));
  const actionable = lines.map((line, index) =>
    isActionable(line, items[index], flags[index]));

  if (!actionable.some(Boolean)) return noChange(scope.text, { count: 0 });

  const allTarget = items.every((item, index) => {
    if (!actionable[index]) return true;
    return item !== null && isTarget(item, kind);
  });

  let next = lines.map((line, index) => {
    if (!actionable[index]) return line;
    const item = items[index];
    if (allTarget && item) return stripListItem(item);
    return convertLine(line, item, kind);
  });

  if (!allTarget && kind === 'number') next = renumberListLines(next, flags);

  const count = next.reduce(
    (total, line, index) => total + (line !== lines[index] ? 1 : 0),
    0,
  );
  if (count === 0) return noChange(scope.text, { count: 0 });

  return ok(scope.text, joinScopeLines(next, trailingNewline), { count });
}

export function bulletedListText(scope: TransformScope): TransformResult {
  return toggleListText(scope, 'bullet');
}

export function numberedListText(scope: TransformScope): TransformResult {
  return toggleListText(scope, 'number');
}

export const bulletedListAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.bulletedList,
  labelKey: 'button.bulletedList',
  descriptionKey: 'desc.bulletedList',
  icon: 'list',
  commandId: BUILTIN_IDS.bulletedList,
  params: [],
  defaults: {},
  scope: 'selection-or-block',
  protection: LIST_PROTECTION,
  transform: bulletedListText,
};

export const numberedListAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.numberedList,
  labelKey: 'button.numberedList',
  descriptionKey: 'desc.numberedList',
  icon: 'list-ordered',
  commandId: BUILTIN_IDS.numberedList,
  params: [],
  defaults: {},
  scope: 'selection-or-block',
  protection: LIST_PROTECTION,
  transform: numberedListText,
};
