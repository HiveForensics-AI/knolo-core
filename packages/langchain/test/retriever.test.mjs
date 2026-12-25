import assert from 'node:assert/strict';
import test from 'node:test';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { Document } from '@langchain/core/documents';
import { BaseRetriever } from '@langchain/core/retrievers';
import { RunnableSequence } from '@langchain/core/runnables';
import { buildPack, createKnowledgeImageV5, mountPack } from '@knolo/core';
import { KnoLoLangChainRetriever } from '../src/retriever.js';

const text = 'Annual refunds are available for 30 days.';
const pack = await mountPack({
  src: await buildPack([
    { id: 'refunds', namespace: 'support', text },
    { id: 'shipping', namespace: 'support', text: 'Parcels leave on Monday.' },
  ]),
});
const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} }],
});

test('a V4 pack answers through invoke with LangChain documents', async () => {
  const retriever = new KnoLoLangChainRetriever({ pack, topK: 1 });
  assert.ok(retriever instanceof BaseRetriever);
  const documents = await retriever.invoke('annual refunds');
  assert.equal(documents.length, 1);
  assert.ok(documents[0] instanceof Document);
  assert.equal(documents[0].pageContent, text);
  assert.equal(documents[0].metadata.source, 'refunds');
  assert.equal(documents[0].metadata.namespace, 'support');
  // A V4 block number is not unique outside its pack, so it is not the id.
  assert.equal(documents[0].id, undefined);
  assert.equal(typeof documents[0].metadata.id, 'number');
});

test('a V5 image keeps its roots and gives each document its object id', async () => {
  const retriever = new KnoLoLangChainRetriever({ image });
  const [document] = await retriever.invoke('annual refunds');
  assert.equal(document.pageContent, text);
  assert.equal(document.id, image.objects[0].id);
  assert.equal(document.metadata.v5Query.stateRoot, image.stateRoot);
});

test('the retriever composes with other runnables', async () => {
  const retriever = new KnoLoLangChainRetriever({ pack, topK: 1 });
  const first = (documents) => documents[0].metadata.source;
  assert.equal(await retriever.pipe(first).invoke('refunds'), 'refunds');
  assert.equal(
    await RunnableSequence.from([retriever, first]).invoke('refunds'),
    'refunds'
  );
  const batches = await retriever.batch(['refunds', 'parcels']);
  assert.deepEqual(batches.map(first), ['refunds', 'shipping']);
});

test('callbacks and tags given to the constructor see each retrieval', async () => {
  const events = [];
  const retriever = new KnoLoLangChainRetriever({
    pack,
    topK: 1,
    tags: ['policy'],
    callbacks: [
      BaseCallbackHandler.fromMethods({
        handleRetrieverStart: (_retriever, query, _run, _parent, tags) =>
          events.push(['start', query, tags]),
        handleRetrieverEnd: (documents) =>
          events.push(['end', documents.length]),
      }),
    ],
  });
  await retriever.invoke('refunds');
  assert.deepEqual(events, [
    ['start', 'refunds', ['policy']],
    ['end', 1],
  ]);
});

test('option errors are the ones KnoLoRetriever reports', async () => {
  assert.throws(
    () => new KnoLoLangChainRetriever({ pack, topK: 0 }),
    /topK must be a positive safe integer/
  );
  await assert.rejects(
    new KnoLoLangChainRetriever().invoke('refunds'),
    /requires either pack or packPath/
  );
});
