import type { TransformResult, TransformScope } from './transform';
import type { ChainableCapability } from '../chains/types';
import { reverseBlockLines } from './lines';
import { transformLineRuns } from './line-transform';

export function reverseLinesText(scope: TransformScope): TransformResult {
  return transformLineRuns(scope, reverseBlockLines);
}

export const reverseLinesChainable: ChainableCapability = {
  params: [],
  defaults: {},
  transform: reverseLinesText,
};
