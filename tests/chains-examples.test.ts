import assert from 'node:assert/strict';
import type { TransformScope } from '../src/actions/transform';
import '../src/actions/builtin';
import { getChainExamples } from '../src/chains/examples';
import { chainIssue } from '../src/chains/validate';
import { runChainSteps } from '../src/chains/run';
import { createDefaultConfig } from '../src/config/defaults';
import { setLanguage } from '../src/i18n';

function doc(text: string): TransformScope {
  return { kind: 'selection', fullText: text, from: 0, to: text.length, text };
}

async function main(): Promise<void> {
{
  setLanguage('en');
  const examples = getChainExamples();
  assert.deepEqual(examples.map(example => example.id), ['ru-typography', 'en-typography']);
  assert.deepEqual(
    examples.map(example => example.create().name),
    ['Russian typography (example)', 'English typography (example)'],
  );

  for (const example of examples) {
    const first = example.create();
    const second = example.create();
    assert.equal(chainIssue(first), null, `${example.id}: valid chain`);
    assert.equal(first.scope, 'selection-or-block');
    assert.equal(first.preview, true);
    assert.equal(first.steps.length, 8);
    assert.notEqual(first.id, second.id);
    assert.equal(first.steps.length, second.steps.length);
    assert.equal(
      new Set(first.steps.map(step => step.id)).size,
      first.steps.length,
    );
    assert.equal(first.steps.every(step => step.id !== '' && step.builtinId !== ''), true);
  }

  const ru = examples[0].create();
  const ruResult = await runChainSteps(
    doc([
      'Привет ,мир!Как дела? Это\tтекст с   пробелами - и дефисом.',
      'Кто-то (он же - коллега) сказал:"Привет!"',
      '3,14 и e.g. и 2020-2024 и `код - с   пробелами`',
    ].join('\n')),
    ru,
  );
  assert.equal(ruResult.ok, true);
  assert.equal(
    ruResult.text,
    [
      'Привет, мир! Как дела? Это текст с пробелами — и дефисом.',
      'Кто-то (он же — коллега) сказал: «Привет!»',
      '3,14 и e.g. и 2020-2024 и `код - с   пробелами`',
    ].join('\n'),
  );

  const en = examples[1].create();
  const enResult = await runChainSteps(
    doc(
      '"Hello ,world!" She said:"It\'s   fine - isn\'t it ?"  '
      + 'It costs $1,000.50 in 2024. Dr.Smith wrote e.g. this.',
    ),
    en,
  );
  assert.equal(enResult.ok, true);
  assert.equal(
    enResult.text,
    '“Hello, world!” She said: “It’s fine—isn’t it?” '
    + 'It costs $1,000.50 in 2024. Dr.Smith wrote e.g. this.',
  );

  setLanguage('ru');
  assert.deepEqual(
    getChainExamples().map(example => example.create().name),
    ['Русская типографика (пример)', 'Английская типографика (пример)'],
  );
  setLanguage('auto');
}

assert.deepEqual(createDefaultConfig().chains, []);

console.log('ALL CHAIN EXAMPLE TESTS PASS');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
