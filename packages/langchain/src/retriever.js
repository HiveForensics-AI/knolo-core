import { Document } from '@langchain/core/documents';
import { BaseRetriever } from '@langchain/core/retrievers';
import { KnoLoRetriever } from './index.js';

/** KnoLoRetriever as a LangChain runnable: invoke, batch, pipe and callbacks. */
export class KnoLoLangChainRetriever extends BaseRetriever {
  static lc_name() {
    return 'KnoLoLangChainRetriever';
  }

  lc_namespace = ['knolo', 'retrievers'];

  constructor(options = {}) {
    super(options);
    this.knolo = new KnoLoRetriever(options);
  }

  async _getRelevantDocuments(queryText) {
    const documents = await this.knolo.getRelevantDocuments(queryText);
    return documents.map(
      ({ pageContent, metadata }) =>
        new Document({
          pageContent,
          metadata,
          // A V5 object id is a content hash. A V4 block number repeats in
          // every pack, so it stays in the metadata only.
          id: typeof metadata.id === 'string' ? metadata.id : undefined,
        })
    );
  }
}
