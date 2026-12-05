import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoLoRetriever } from '@knolo/langchain';
import { buildKnoloGraph, createDemoImage } from './index.mjs';

test('the graph searches the pinned image and records the receipt id', async () => {
  const image = createDemoImage();
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  const graph = buildKnoloGraph({ retriever, pin: image.stateRoot });

  const result = await graph.invoke({ query: 'enterprise refunds' });

  assert.equal(result.documents.length, 1);
  assert.match(result.documents[0].pageContent, /Annual enterprise refunds/);
  assert.equal(result.documents[0].metadata.compatibility, 'knowledge-image-v5');
  assert.equal(result.stateRoot, image.stateRoot);
  assert.match(result.planRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(result.receiptId, /^sha256-[0-9a-f]{64}$/);
  assert.equal(result.verified, true);
});

test('the graph fails closed when the image does not match the pin', async () => {
  const image = createDemoImage();
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  const wrongPin = `sha256-${'0'.repeat(64)}`;
  const graph = buildKnoloGraph({ retriever, pin: wrongPin });

  await assert.rejects(graph.invoke({ query: 'enterprise refunds' }), {
    message: `knolo state root ${image.stateRoot} does not match the pin ${wrongPin}.`,
  });
});

test('the graph fails closed when the search finds nothing', async () => {
  const image = createDemoImage();
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  const graph = buildKnoloGraph({ retriever, pin: image.stateRoot });

  await assert.rejects(graph.invoke({ query: 'nonexistenttopic' }), {
    message: 'knolo search returned no documents; nothing to cite.',
  });
});
