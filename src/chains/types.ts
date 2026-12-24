import type { I18nKey } from '../i18n';
import type {
  ParamSpec,
  ParamValidationError,
  ParamValues,
  TransformError,
  TransformFn,
  TransformStats,
} from '../actions/transform';

export type ChainScope = 'selection-or-block' | 'selection-or-document-body';

export interface ChainStepConfig {
  id: string;
  builtinId: string;
  params: ParamValues;
}

export interface ChainConfig {
  id: string;
  name: string;
  scope: ChainScope;
  steps: ChainStepConfig[];
  /** Показывать preview перед запуском. По умолчанию false. */
  preview?: boolean;
}

export interface ChainStepResult {
  stepId: string;
  builtinId: string;
  ok: boolean;
  changed: boolean;
  stats: TransformStats;
  error?: TransformError;
}

export interface ChainRunResult {
  ok: boolean;
  text: string;
  changed: boolean;
  steps: ChainStepResult[];
  stats: TransformStats;
  errorStepId?: string;
  error?: TransformError;
}

/** Чистая текстовая трансформация, доступная конструктору цепочек. */
export interface ChainableCapability {
  /** Title for the step parameter dialog. */
  titleKey?: I18nKey;
  params: ParamSpec[];
  defaults: ParamValues;
  transform: TransformFn;
  /** Дополнительная проверка параметров шага. */
  validate?: (params: ParamValues) => ParamValidationError[];
}

/** Производное представление BuiltinAction для picker'а и runner'а. */
export interface ChainTransform {
  builtinId: string;
  labelKey: I18nKey;
  titleKey?: I18nKey;
  descKey: I18nKey;
  icon: string;
  params: ParamSpec[];
  defaults: ParamValues;
  transform: TransformFn;
  validate?: (params: ParamValues) => ParamValidationError[];
}
