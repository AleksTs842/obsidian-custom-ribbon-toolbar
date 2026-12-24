import { BUILTIN_IDS } from './builtin-ids';
import {
  noChange,
  ok,
  type TransformResult,
  type TransformScope,
} from './transform';
import type { TransformActionDefinition } from './run-transform';
import { collectProtectedRanges, mapUnprotected } from '../utils/markdown-ranges';

const UPPER_MAP: Readonly<Record<string, string>> = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'Yo', Ж: 'Zh', З: 'Z',
  И: 'I', Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R',
  С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'H', Ц: 'Ts', Ч: 'Ch', Ш: 'Sh',
  Щ: 'Sch', Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'Yu', Я: 'Ya',
};

const LOWER_MAP: Readonly<Record<string, string>> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function transliterateText(scope: TransformScope): TransformResult {
  const ranges = collectProtectedRanges(scope, {
    frontmatter: true,
    fencedCode: true,
    inlineCode: true,
    math: true,
    comments: true,
    links: true,
    tableRows: false,
  });

  let count = 0;
  const text = mapUnprotected(scope.text, ranges, chunk => {
    let result = '';
    for (const char of chunk) {
      const mapped = UPPER_MAP[char] ?? LOWER_MAP[char];
      if (mapped === undefined) {
        result += char;
        continue;
      }
      result += mapped;
      count += 1;
    }
    return result;
  });

  if (count === 0) return noChange(scope.text, { count: 0 });
  return ok(scope.text, text, { count });
}

export const transliterateAction: TransformActionDefinition = {
  builtinId: BUILTIN_IDS.transliterate,
  labelKey: 'button.transliterate',
  descriptionKey: 'desc.transliterate',
  icon: 'languages',
  commandId: 'transliterate',
  params: [],
  defaults: {},
  scope: 'selection',
  protection: {
    frontmatter: true,
    fencedCode: true,
    inlineCode: true,
    math: true,
    comments: true,
    links: true,
    tableRows: false,
  },
  transform: transliterateText,
  successNoticeKey: 'notice.transliterateDone',
  emptyScopeNoticeKey: 'notice.selectionRequired',
};
