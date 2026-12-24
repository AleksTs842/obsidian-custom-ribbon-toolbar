import assert from 'node:assert/strict';
import {
  collapseSpacesText,
  hyphenToEmDashText,
  normalizeEmDashText,
  spaceAfterPunctuationText,
  spaceBeforePunctuationText,
  tabsToSpacesText,
  typographySpaceAfterPunctuationAction,
  typographyQuotesAction,
  typographyHyphenToEmDashAction,
  typographyTabsToSpacesAction,
  typographyNormalizeEmDashAction,
} from '../src/actions/typography';
import { convertQuotesText, QUOTE_PROFILES } from '../src/actions/quotes';
import { getBuiltin } from '../src/actions/builtin';
import { BUILTIN_IDS } from '../src/actions/builtin-ids';

// Tabs: only tabs inside lines are replaced; indentation and code are preserved.
{
  const result = tabsToSpacesText('\tindent\n  \tindent2\na\tb\t\tc');
  assert.equal(result.text, '\tindent\n  \tindent2\na b c');
  assert.equal(result.count, 2);
}
{
  const result = tabsToSpacesText('---\na:\t1\n---\n> a\tb\n- c\td\n`e\tf`');
  assert.equal(result.text, '---\na:\t1\n---\n> a b\n- c d\n`e\tf`');
  assert.equal(result.count, 2);
}

// Space after punctuation: insertion, guards for numbers and Latin abbreviations.
{
  const result = spaceAfterPunctuationText('Привет,мир!Как дела?Да');
  assert.equal(result.text, 'Привет, мир! Как дела? Да');
  assert.equal(result.count, 3);
}
{
  const result = spaceAfterPunctuationText('Привет.Как дела');
  assert.equal(result.text, 'Привет. Как дела');
  assert.equal(result.count, 1);
}
{
  const result = spaceAfterPunctuationText('Привет.Как дела', false);
  assert.equal(result.text, 'Привет.Как дела');
  assert.equal(result.count, 0);
}
{
  const result = spaceAfterPunctuationText(
    '3,14 и 1,000 и 3.14 и 12:30 и e.g. и example.com и Dr.Smith',
  );
  assert.equal(result.text, '3,14 и 1,000 и 3.14 и 12:30 и e.g. и example.com и Dr.Smith');
  assert.equal(result.count, 0);
}
{
  const result = spaceAfterPunctuationText('Цена:100. т.е. да');
  assert.equal(result.text, 'Цена: 100. т. е. да');
  assert.equal(result.count, 2);
}
{
  const result = spaceAfterPunctuationText('«Привет!»Он сказал:«Да»');
  assert.equal(result.text, '«Привет!»Он сказал: «Да»');
  assert.equal(result.count, 1);
}
{
  const result = spaceAfterPunctuationText('слово!**важно** Что…да ...a');
  assert.equal(result.text, 'слово!**важно** Что… да ...a');
  assert.equal(result.count, 1);
}
{
  const result = spaceAfterPunctuationText('---\na: 1,b: 2\n---\na,b `c,d`');
  assert.equal(result.text, '---\na: 1,b: 2\n---\na, b `c,d`');
  assert.equal(result.count, 1);
}

// Space before punctuation: punctuation, closing quotes and brackets.
{
  const result = spaceBeforePunctuationText('Привет ,мир ! Как дела ?');
  assert.equal(result.text, 'Привет,мир! Как дела?');
  assert.equal(result.count, 3);
}
{
  const result = spaceBeforePunctuationText('слово  ,\tслово . «цитата » (скобка )');
  assert.equal(result.text, 'слово,\tслово. «цитата» (скобка)');
  assert.equal(result.count, 4);
}
{
  const result = spaceBeforePunctuationText('  ,\nслово\n ,');
  assert.equal(result.text, '  ,\nслово\n ,');
  assert.equal(result.count, 0);
}
{
  const result = spaceBeforePunctuationText('word , `code ,` [link ](url)');
  assert.equal(result.text, 'word, `code ,` [link ](url)');
  assert.equal(result.count, 1);
}

// Hyphen to em dash: only a spaced hyphen between words.
{
  const result = hyphenToEmDashText('слово - слово и слово  -  слово');
  assert.equal(result.text, 'слово — слово и слово  —  слово');
  assert.equal(result.count, 2);
}
{
  const result = hyphenToEmDashText('кто-то, 2020-2024,\n- пункт, ---, слово -слово, слово- слово');
  assert.equal(result.text, 'кто-то, 2020-2024,\n- пункт, ---, слово -слово, слово- слово');
  assert.equal(result.count, 0);
}
{
  const result = hyphenToEmDashText('---\na: x - y\n---\n`a - b`\n| a - b | c |\n| --- | --- |');
  assert.equal(result.text, '---\na: x - y\n---\n`a - b`\n| a — b | c |\n| --- | --- |');
  assert.equal(result.count, 1);
}

// Normalize em dash spacing: spaced Russian style.
{
  const result = normalizeEmDashText('слово—слово, слово —слово, слово— слово, слово   —   слово');
  assert.equal(result.text, 'слово — слово, слово — слово, слово — слово, слово — слово');
  assert.equal(result.count, 4);
}
{
  const result = normalizeEmDashText('— Привет\n  — Привет\n«— Привет!»\n« — Привет!»\n> — Привет\n>— Привет');
  assert.equal(result.text, '— Привет\n  — Привет\n«— Привет!»\n«— Привет!»\n> — Привет\n> — Привет');
  assert.equal(result.count, 2);
}
{
  const result = normalizeEmDashText('слово —\nслово—слово 2020–2024 кто-то `a—b`');
  assert.equal(result.text, 'слово —\nслово — слово 2020–2024 кто-то `a—b`');
  assert.equal(result.count, 1);
}

// Normalize em dash spacing: closed English style.
{
  const result = normalizeEmDashText('слово — слово, слово— слово, слово —слово, слово  —  слово', 'none');
  assert.equal(result.text, 'слово—слово, слово—слово, слово—слово, слово—слово');
  assert.equal(result.count, 4);
}
{
  const result = normalizeEmDashText('— Привет\nслово —\n2020–2024 `a — b`', 'none');
  assert.equal(result.text, '—Привет\nслово—\n2020–2024 `a — b`');
  assert.equal(result.count, 2);
}

// Collapse multiple spaces in the middle of lines only.
{
  const result = collapseSpacesText('  indent   text  here\nnext    line');
  assert.equal(result.text, '  indent text here\nnext line');
  assert.equal(result.count, 3);
}
{
  const result = collapseSpacesText('---\na:   b\n---\n`a   b`\n-   item\n[a](url)   b\na\u00a0\u00a0b');
  assert.equal(result.text, '---\na:   b\n---\n`a   b`\n-   item\n[a](url) b\na\u00a0\u00a0b');
  assert.equal(result.count, 1);
}

// Quotes: straight source to profiles.
{
  const result = convertQuotesText('"Привет, мир!"', 'straight', 'guillemets');
  assert.equal(result.text, '«Привет, мир!»');
  assert.equal(result.count, 2);
}
{
  const result = convertQuotesText('"Он сказал: "Привет""', 'straight', 'guillemets');
  assert.equal(result.text, '«Он сказал: „Привет“»');
}
{
  const result = convertQuotesText('"outer \'inner\' outer"', 'straight', 'en-US');
  assert.equal(result.text, '“outer ‘inner’ outer”');
}
{
  const result = convertQuotesText('""', 'straight', 'guillemets');
  assert.equal(result.text, '«»');
}
{
  const result = convertQuotesText("'the dogs' toys' and 'the cats' beds'", 'straight', 'guillemets');
  assert.equal(result.text, '«the dogs’ toys» and «the cats’ beds»');
}
{
  const result = convertQuotesText('"Hello" and "bye"', 'straight', 'en-US');
  assert.equal(result.text, '“Hello” and “bye”');
}
{
  const result = convertQuotesText('"Hello" and "bye"', 'straight', 'en-GB');
  assert.equal(result.text, '‘Hello’ and ‘bye’');
}
{
  const result = convertQuotesText('"Hallo" und "Tschüss"', 'straight', 'de-DE');
  assert.equal(result.text, '„Hallo“ und „Tschüss“');
}
{
  const result = convertQuotesText('"Hallo" und "Tschüss"', 'straight', 'de-CH');
  assert.equal(result.text, '«Hallo» und «Tschüss»');
}
{
  const result = convertQuotesText('"Hallo" und "Tschüss"', 'straight', 'guillemets-in');
  assert.equal(result.text, '»Hallo« und »Tschüss«');
}
{
  const result = convertQuotesText('"Cześć" i "hej"', 'straight', 'central');
  assert.equal(result.text, '„Cześć” i „hej”');
}
{
  const result = convertQuotesText('"Hej" och "hej då"', 'straight', 'scandinavian');
  assert.equal(result.text, '”Hej” och ”hej då”');
}
{
  const result = convertQuotesText('"Bonjour"', 'straight', 'fr-FR');
  assert.equal(result.text, '«\u00A0Bonjour\u00A0»');
}
{
  const result = convertQuotesText('"Bonjour"', 'straight', 'fr-CH');
  assert.equal(result.text, '«\u202FBonjour\u202F»');
}

// Quotes: apostrophes, inches, protection, and multiple pairs.
{
  const result = convertQuotesText(
    'It\'s John\'s dogs\' toys from the \'90s and 5" pipe.',
    'straight',
    'en-US',
  );
  assert.equal(result.text, 'It’s John’s dogs’ toys from the ’90s and 5″ pipe.');
}
{
  const result = convertQuotesText(
    'It\'s "quoted `code"` text" and 5" pipe.',
    'straight',
    'en-US',
  );
  assert.equal(result.text, 'It’s “quoted `code"` text” and 5″ pipe.');
}
{
  const result = convertQuotesText(
    '---\ntitle: "Test"\n---\n"Text"',
    'straight',
    'guillemets',
  );
  assert.equal(result.text, '---\ntitle: "Test"\n---\n«Text»');
}
{
  const result = convertQuotesText('"unmatched', 'straight', 'guillemets');
  assert.equal(result.text, '"unmatched');
  assert.equal(result.count, 0);
}

// Feet, inches, arcminutes, and arcseconds are converted to primes, not quotes.
{
  const result = convertQuotesText(
    'Рост 5\'11", координаты 60°10\'15"N.\nТруба диаметром 1/2" и длиной 3\'.',
    'straight',
    'guillemets',
  );
  assert.equal(
    result.text,
    'Рост 5′11″, координаты 60°10′15″N.\nТруба диаметром 1/2″ и длиной 3′.',
  );
}
{
  const result = convertQuotesText('"The pipe is 5" long" and "version 5" is old', 'straight', 'en-US');
  assert.equal(result.text, '“The pipe is 5″ long” and “version 5” is old');
}
{
  const result = convertQuotesText("'Version 5' and 'one' of 5'x7' boards", 'straight', 'en-US');
  assert.equal(result.text, '“Version 5” and “one” of 5′x7′ boards');
}
{
  const result = convertQuotesText('90\'s "size 5"x8""', 'straight', 'en-US');
  assert.equal(result.text, '90’s “size 5″x8″”');
}
{
  const result = convertQuotesText('„5\'11"“', 'de-DE', 'guillemets');
  assert.equal(result.text, '«5′11″»');
}

// Apostrophes and elisions in straight source.
{
  const input = [
    "It's a dog's life, don't you think?",
    "'Tis the season, rock 'n' roll, '90s music.",
    "Students' \"books\" and James's car.",
  ].join('\n');
  const en = convertQuotesText(input, 'straight', 'en-US');
  assert.equal(
    en.text,
    [
      'It’s a dog’s life, don’t you think?',
      '’Tis the season, rock ’n’ roll, ’90s music.',
      'Students’ “books” and James’s car.',
    ].join('\n'),
  );
  const ru = convertQuotesText(input, 'straight', 'guillemets');
  assert.equal(
    ru.text,
    [
      'It’s a dog’s life, don’t you think?',
      '’Tis the season, rock ’n’ roll, ’90s music.',
      'Students’ «books» and James’s car.',
    ].join('\n'),
  );
}
{
  const result = convertQuotesText(
    "'He said rock 'n' roll' and 'hello'",
    'straight',
    'en-US',
  );
  assert.equal(result.text, '“He said rock ’n’ roll” and “hello”');
}
{
  const result = convertQuotesText('‘He said rock ’n’ roll’', 'en-GB', 'guillemets');
  assert.equal(result.text, '«He said rock ’n’ roll»');
}

// Quotes: conversions between typographic profiles.
{
  const result = convertQuotesText('„Hallo“', 'de-DE', 'guillemets');
  assert.equal(result.text, '«Hallo»');
}
{
  const result = convertQuotesText('„Er sagte: ‚Hallo‘“', 'de-DE', 'guillemets');
  assert.equal(result.text, '«Er sagte: „Hallo“»');
}
{
  const result = convertQuotesText('«Он сказал: „Привет“»', 'guillemets', 'de-DE');
  assert.equal(result.text, '„Он сказал: ‚Привет‘“');
}
{
  const result = convertQuotesText('‘He said “hi”’', 'en-GB', 'guillemets');
  assert.equal(result.text, '«He said „hi“»');
}
{
  const result = convertQuotesText('“He said ‘hi’”', 'en-US', 'guillemets');
  assert.equal(result.text, '«He said „hi“»');
}
{
  const result = convertQuotesText('‘don’t’', 'en-GB', 'guillemets');
  assert.equal(result.text, '«don’t»');
}
{
  const result = convertQuotesText('‘the dogs’ toys’ and ‘two’', 'en-GB', 'guillemets');
  assert.equal(result.text, '«the dogs’ toys» and «two»');
}
{
  const result = convertQuotesText('»Hej«', 'guillemets-in', 'guillemets');
  assert.equal(result.text, '«Hej»');
}
{
  const result = convertQuotesText('„Cześć”', 'central', 'de-DE');
  assert.equal(result.text, '„Cześć“');
}
{
  const result = convertQuotesText('«\u00A0Bonjour\u00A0»', 'fr-FR', 'guillemets');
  assert.equal(result.text, '«Bonjour»');
}
{
  const result = convertQuotesText('«Bonjour»', 'guillemets', 'fr-FR');
  assert.equal(result.text, '«\u00A0Bonjour\u00A0»');
}
{
  const result = convertQuotesText('”Hej ’där’”', 'scandinavian', 'guillemets');
  assert.equal(result.text, '«Hej „där“»');
}
{
  const result = convertQuotesText('„Hallo“', 'de-DE', 'de-DE');
  assert.equal(result.text, '„Hallo“');
  assert.equal(result.count, 0);
}
{
  const result = convertQuotesText('---\ntitle: „Test“\n---\n`„Hallo“`', 'de-DE', 'guillemets');
  assert.equal(result.text, '---\ntitle: „Test“\n---\n`„Hallo“`');
}
{
  for (const profile of QUOTE_PROFILES) {
    assert.ok(profile.levels.length >= 2, profile.id);
    assert.ok(profile.labelKey.includes('quoteProfile.'), profile.id);
  }
}

// Typography commands are available in the command palette.
for (const id of [
  BUILTIN_IDS.typographyTabsToSpaces,
  BUILTIN_IDS.typographySpaceAfterPunctuation,
  BUILTIN_IDS.typographySpaceBeforePunctuation,
  BUILTIN_IDS.typographyHyphenToEmDash,
  BUILTIN_IDS.typographyNormalizeEmDash,
  BUILTIN_IDS.typographyCollapseSpaces,
  BUILTIN_IDS.typographyQuotes,
]) {
  const action = getBuiltin(id);
  assert.ok(action, `missing builtin ${id}`);
  assert.equal(action.commandId, id);
  assert.equal(action.commandPalette, true);
  assert.ok(action.chainable, `missing chainable ${id}`);
}

assert.equal(spaceAfterPunctuationText('Hello.World Next.Sentence').text, 'Hello. World Next. Sentence');
assert.equal(spaceAfterPunctuationText('example.com Report.PDF Dr.Smith U.S.A. e.g. file.txt').count, 0);
assert.equal(spaceAfterPunctuationText('hello.world', false).count, 0);
assert.equal(hyphenToEmDashText('10 - 20; 1.5 - 2.5; -10 - -5; word - word').text,
  '10 - 20; 1.5 - 2.5; -10 - -5; word — word');
assert.equal(collapseSpacesText('one  \ntwo   \r\nthree  words  ').text, 'one  \ntwo   \r\nthree words  ');
assert.equal(spaceAfterPunctuationText('    hello,world\n\nhello,world').text, '    hello,world\n\nhello, world');
assert.equal(convertQuotesText('    "code"\n\n"text"', 'straight', 'en-US').text, '    "code"\n\n“text”');
{
  const fullText = '10 - 20';
  const result = typographyHyphenToEmDashAction.transform({kind:'selection', fullText, from:2, to:5, text:' - '}, {});
  assert.ok(!(result instanceof Promise));
  assert.equal(result.text, ' - ', 'numeric neighbors outside selection still protect a range');
}
{
  const fullText = 'word\tword';
  const result = typographyTabsToSpacesAction.transform({kind:'selection', fullText, from:4, to:5, text:'\t'}, {});
  assert.ok(!(result instanceof Promise));
  assert.equal(result.text, ' ', 'a selected tab in the middle of a line is not indentation');
}

for (const fullText of ['```\nhello,world\n```', '---\nvalue: hello,world\n---', '`hello,world`']) {
  const from = fullText.indexOf('hello');
  const result = typographySpaceAfterPunctuationAction.transform({
    kind: 'selection', fullText, from, to: from + 11, text: 'hello,world',
  }, { period: true });
  assert.ok(!(result instanceof Promise));
  assert.equal(result.text, 'hello,world');
}
{
  const fullText = '```\n"code"\n```';
  const result = typographyQuotesAction.transform({kind:'selection', fullText, from:4, to:10, text:'"code"'}, {from:'straight', to:'en-US'});
  assert.ok(!(result instanceof Promise));
  assert.equal(result.text, '"code"');
}

{
  const fullText = 'outside   —   tail';
  const from = fullText.indexOf('—');
  const result = typographyNormalizeEmDashAction.transform({kind:'selection', fullText, from, to:from+1, text:'—'}, {spacing:'none'});
  assert.ok(!(result instanceof Promise));
  assert.equal(result.text, '—', 'spacing outside the selection stays untouched');
}

console.log('ALL TYPOGRAPHY TESTS PASS');
