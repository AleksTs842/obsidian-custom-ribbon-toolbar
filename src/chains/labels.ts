import { t } from '../i18n';
import type { ChainScope } from './types';

export function chainScopeLabel(scope: ChainScope): string {
  return t(scope === 'selection-or-document-body'
    ? 'chain.scope.selectionOrDocumentBody'
    : 'chain.scope.selectionOrBlock');
}
