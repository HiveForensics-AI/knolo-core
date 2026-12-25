import type { QueryBundle } from '@llamaindex/core/query-engine';
import { BaseRetriever } from '@llamaindex/core/retriever';
import type { NodeWithScore } from '@llamaindex/core/schema';
import type { KnoLoRetrieverOptions } from './index.js';

export declare class KnoLoLlamaIndexRetriever extends BaseRetriever {
  constructor(options?: KnoLoRetrieverOptions);
  _retrieve(params: QueryBundle): Promise<NodeWithScore[]>;
}
