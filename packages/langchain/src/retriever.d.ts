import {
  BaseRetriever,
  type BaseRetrieverInput,
} from '@langchain/core/retrievers';
import type { KnoLoDocumentMetadata, KnoLoRetrieverOptions } from './index.js';

export type KnoLoLangChainRetrieverOptions = KnoLoRetrieverOptions &
  BaseRetrieverInput;

export declare class KnoLoLangChainRetriever extends BaseRetriever<KnoLoDocumentMetadata> {
  constructor(options?: KnoLoLangChainRetrieverOptions);
  lc_namespace: string[];
}
