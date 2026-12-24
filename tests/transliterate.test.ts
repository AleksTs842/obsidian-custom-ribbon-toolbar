import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import { transliterateText } from '../src/actions/transliterate';

function doc(text: string): TransformScope {
  return { kind: 'document-body', fullText: text, from: 0, to: text.length, text };
}

{
  const result = transliterateText(doc('Привет, мир!'));
  assert.equal(result.text, 'Privet, mir!');
  assert.equal(result.stats.count, 9);
}

{
  const result = transliterateText(doc('Ёлка ЁЖ Х Ц Ч Ш Щ Ю Я Ъ Ь'));
  assert.equal(result.text, 'Yolka YoZh H Ts Ch Sh Sch Yu Ya  ');
}

{
  const result = transliterateText(doc('ёж хц чш щю яъь'));
  assert.equal(result.text, 'yozh hts chsh schyu ya');
}

{
  const result = transliterateText(doc('`Привет` [[Ссылка]] https://пример.рф %%коммент%%'));
  assert.equal(result.text, '`Привет` [[Ссылка]] https://пример.рф %%коммент%%');
}

{
  const result = transliterateText(doc('```\nПривет\n```\nПривет'));
  assert.equal(result.text, '```\nПривет\n```\nPrivet');
}

{
  const result = transliterateText(doc('Already latin 123'));
  assert.equal(result.changed, false);
  assert.equal(result.emptyReason, 'no-changes');
}

console.log('ALL TRANSLITERATE TESTS PASS');
