import type { BaseRetriever } from '@llamaindex/core/retriever';
import type { NodeWithScore } from '@llamaindex/core/schema';
import { KnoLoLlamaIndexRetriever } from '@knolo/llamaindex/retriever';

const retriever = new KnoLoLlamaIndexRetriever({
  packPath: './policy.knolo',
  topK: 2,
});
retriever satisfies BaseRetriever;

const nodes: NodeWithScore[] = await retriever.retrieve({ query: 'refunds' });
nodes[0].score satisfies number | undefined;

// @ts-expect-error topK is a number.
new KnoLoLlamaIndexRetriever({ topK: '2' });
