import type { TransformResult, TransformScope } from './transform';
import type { ChainableCapability } from '../chains/types';
import { sortBlockLines, sortBlockLinesDesc } from './lines';
import { transformLineRuns } from './line-transform';

export function sortLinesText(scope: TransformScope): TransformResult {
  return transformLineRuns(scope, sortBlockLines);
}

export function sortLinesDescText(scope: TransformScope): TransformResult {
  return transformLineRuns(scope, sortBlockLinesDesc);
}

export const sortLinesChainable: ChainableCapability = {
  params: [],
  defaults: {},
  transform: sortLinesText,
};

export const sortLinesDescChainable: ChainableCapability = {
  params: [],
  defaults: {},
  transform: sortLinesDescText,
};
