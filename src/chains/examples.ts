import { BUILTIN_IDS } from '../actions/builtin-ids';
import type { ParamValues } from '../actions/transform';
import { newId } from '../config/store';
import { t, type I18nKey } from '../i18n';
import type { ChainConfig, ChainStepConfig } from './types';

export type ChainExampleId = 'ru-typography' | 'en-typography';

export interface ChainExample {
  id: ChainExampleId;
  nameKey: I18nKey;
  descKey: I18nKey;
  icon: string;
  create(): ChainConfig;
}

function step(builtinId: string, params: ParamValues = {}): ChainStepConfig {
  return { id: newId('step'), builtinId, params };
}

function createRuTypography(): ChainConfig {
  return {
    id: newId('chain'),
    name: t('example.ruTypography.name'),
    scope: 'selection-or-block',
    preview: true,
    steps: [
      step(BUILTIN_IDS.typographyTabsToSpaces),
      step(BUILTIN_IDS.typographyQuotes, { from: 'straight', to: 'guillemets' }),
      step(BUILTIN_IDS.typographySpaceAfterPunctuation, { period: true }),
      step(BUILTIN_IDS.typographySpaceBeforePunctuation),
      step(BUILTIN_IDS.typographyHyphenToEmDash),
      step(BUILTIN_IDS.typographyNormalizeEmDash, { spacing: 'spaces' }),
      step(BUILTIN_IDS.typographyCollapseSpaces),
      step(BUILTIN_IDS.cleanupTrailingSpaces),
    ],
  };
}

function createEnTypography(): ChainConfig {
  return {
    id: newId('chain'),
    name: t('example.enTypography.name'),
    scope: 'selection-or-block',
    preview: true,
    steps: [
      step(BUILTIN_IDS.typographyTabsToSpaces),
      step(BUILTIN_IDS.typographyQuotes, { from: 'straight', to: 'en-US' }),
      step(BUILTIN_IDS.typographySpaceAfterPunctuation, { period: false }),
      step(BUILTIN_IDS.typographySpaceBeforePunctuation),
      step(BUILTIN_IDS.typographyHyphenToEmDash),
      step(BUILTIN_IDS.typographyNormalizeEmDash, { spacing: 'none' }),
      step(BUILTIN_IDS.typographyCollapseSpaces),
      step(BUILTIN_IDS.cleanupTrailingSpaces),
    ],
  };
}

export function getChainExamples(): ChainExample[] {
  return [
    {
      id: 'ru-typography',
      nameKey: 'example.ruTypography.name',
      descKey: 'example.ruTypography.desc',
      icon: 'languages',
      create: createRuTypography,
    },
    {
      id: 'en-typography',
      nameKey: 'example.enTypography.name',
      descKey: 'example.enTypography.desc',
      icon: 'type',
      create: createEnTypography,
    },
  ];
}
