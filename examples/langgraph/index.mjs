import { buildPack, mountPack } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';
import { createRetrievalGraph } from './graph.mjs';

const bytes = await buildPack([
  {
    id: 'intro',
    namespace: 'docs',
    text: 'KnoLo is a local-first retrieval engine for LLM applications.',
  },
  {
    id: 'adapter',
    namespace: 'docs',
    text: 'The LangChain adapter exposes KnoLoRetriever for document retrieval.',
  },
  {
    id: 'receipts',
    namespace: 'docs',
    text: 'Knolo receipts record what a query returned and stay on the machine that ran it.',
  },
]);
const pack = await mountPack({ src: bytes });
const retriever = new KnoLoRetriever({ pack, topK: 2 });
const graph = createRetrievalGraph(retriever);

for (const question of [
  'What adapter does KnoLo expose for LangChain-style integration?',
  'What is the boiling point of unobtanium?',
]) {
  const result = await graph.invoke({ question });
  console.log(`\nQuestion: ${question}`);
  console.log(`Steps: ${result.steps.join(' -> ')}`);
  console.log(`Grade: ${result.grade}`);
  console.log(`Answer: ${result.answer.text}`);
  console.log(`Citations: ${result.answer.citations.join(', ') || '(none)'}`);
}
