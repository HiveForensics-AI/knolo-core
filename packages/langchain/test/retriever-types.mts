import type { BaseRetrieverInterface } from '@langchain/core/retrievers';
import type { DocumentInterface } from '@langchain/core/documents';
import type { KnoLoDocumentMetadata } from '@knolo/langchain';
import { KnoLoLangChainRetriever } from '@knolo/langchain/retriever';

const retriever = new KnoLoLangChainRetriever({
  packPath: './policy.knolo',
  topK: 2,
  tags: ['policy'],
});
retriever satisfies BaseRetrieverInterface;

const documents: DocumentInterface<KnoLoDocumentMetadata>[] =
  await retriever.invoke('refunds');
documents[0].metadata.source satisfies string | null;
const sources: string[] = await retriever
  .pipe((found) => found.map((document) => document.pageContent))
  .invoke('refunds');
sources satisfies string[];

// @ts-expect-error topK is a number.
new KnoLoLangChainRetriever({ topK: '2' });
