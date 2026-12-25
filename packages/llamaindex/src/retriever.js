import { BaseRetriever } from '@llamaindex/core/retriever';
import { TextNode } from '@llamaindex/core/schema';
import { extractText } from '@llamaindex/core/utils';
import { KnoLoRetriever } from './index.js';

/** KnoLoRetriever as a LlamaIndex retriever, for query and chat engines. */
export class KnoLoLlamaIndexRetriever extends BaseRetriever {
  constructor(options = {}) {
    super();
    this.knolo = new KnoLoRetriever(options);
  }

  async _retrieve({ query }) {
    const results = await this.knolo.retrieve(extractText(query));
    return results.map(({ node: { text, metadata }, score }) => {
      // Prompts and embeddings get the source and namespace. Scores, ids and
      // roots stay in the metadata for the application.
      const excluded = Object.keys(metadata).filter(
        (key) =>
          !['source', 'namespace'].includes(key) || metadata[key] === null
      );
      return {
        node: new TextNode({
          text,
          metadata,
          excludedLlmMetadataKeys: excluded,
          excludedEmbedMetadataKeys: excluded,
          // A V5 object id is a content hash. A V4 block number repeats in
          // every pack, so it stays in the metadata only.
          ...(typeof metadata.id === 'string' ? { id_: metadata.id } : {}),
        }),
        score,
      };
    });
  }
}
