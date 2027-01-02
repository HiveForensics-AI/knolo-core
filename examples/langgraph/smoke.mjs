// Offline smoke test for the LangGraph example graph over KnoLoRetriever.
// Builds a small pack, runs the graph for a relevant and an unrelated
// question, and checks the conditional edge, the citations and determinism.
// Usage: node examples/langgraph/smoke.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';
import { createRetrievalGraph } from './graph.mjs';

test('the retrieval graph answers a relevant question with citations', async () => {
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
  ]);
  const pack = await mountPack({ src: bytes });
  const graph = createRetrievalGraph(new KnoLoRetriever({ pack, topK: 2 }));

  const result = await graph.invoke({
    question: 'What adapter does KnoLo expose for LangChain-style integration?',
  });
  assert.deepEqual(result.steps, ['retrieve', 'grade', 'generate']);
  assert.equal(result.grade, 'yes');
  assert.ok(result.documents.length >= 1, 'retrieve must return documents');
  assert.ok(
    result.answer.citations.length >= 1,
    'the answer must cite retrieved documents'
  );
  for (const citation of result.answer.citations) {
    assert.ok(
      result.documents.some((doc) => doc.metadata.id === citation),
      `citation ${citation} must name a retrieved document`
    );
  }
});

test('the conditional edge routes an unmatched question to giveUp', async () => {
  const bytes = await buildPack([
    {
      id: 'intro',
      namespace: 'docs',
      text: 'KnoLo is a local-first retrieval engine for LLM applications.',
    },
  ]);
  const pack = await mountPack({ src: bytes });
  const graph = createRetrievalGraph(new KnoLoRetriever({ pack, topK: 2 }));

  const result = await graph.invoke({
    question: 'zzzz wwww qqqq vvvv',
  });
  assert.deepEqual(result.steps, ['retrieve', 'grade', 'giveUp']);
  assert.equal(result.grade, 'no');
  assert.deepEqual(result.answer.citations, []);
  assert.match(result.answer.text, /No relevant documents/);
});

test('the graph is deterministic for the same input', async () => {
  const bytes = await buildPack([
    {
      id: 'receipts',
      namespace: 'docs',
      text: 'Knolo receipts record what a query returned and stay local.',
    },
  ]);
  const pack = await mountPack({ src: bytes });
  const graph = createRetrievalGraph(new KnoLoRetriever({ pack, topK: 1 }));

  const question = 'Where do Knolo receipts record what a query returned?';
  const first = await graph.invoke({ question });
  const second = await graph.invoke({ question });
  assert.deepEqual(first, second);
  assert.equal(first.grade, 'yes');
});
