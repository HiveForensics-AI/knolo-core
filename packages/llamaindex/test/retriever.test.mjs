import assert from 'node:assert/strict';
import test from 'node:test';
import { Settings } from '@llamaindex/core/global';
import { BaseLLM } from '@llamaindex/core/llms';
import { RetrieverQueryEngine } from '@llamaindex/core/query-engine';
import { getResponseSynthesizer } from '@llamaindex/core/response-synthesizers';
import { BaseRetriever } from '@llamaindex/core/retriever';
import { MetadataMode, TextNode } from '@llamaindex/core/schema';
import { buildPack, createKnowledgeImageV5, mountPack } from '@knolo/core';
import { KnoLoLlamaIndexRetriever } from '../src/retriever.js';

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

test('a V4 pack answers with LlamaIndex nodes', async () => {
  const retriever = new KnoLoLlamaIndexRetriever({ pack, topK: 1 });
  assert.ok(retriever instanceof BaseRetriever);
  for (const query of [
    'annual refunds',
    { query: 'annual refunds' },
    { query: [{ type: 'text', text: 'annual refunds' }] },
  ]) {
    const [found, ...rest] = await retriever.retrieve(query);
    assert.equal(rest.length, 0);
    assert.ok(found.node instanceof TextNode);
    assert.equal(found.node.getContent(MetadataMode.NONE), text);
    assert.equal(found.node.metadata.source, 'refunds');
    assert.equal(found.score, found.node.metadata.score);
  }
});

test('a V5 image keeps its roots and gives each node its object id', async () => {
  const retriever = new KnoLoLlamaIndexRetriever({ image });
  const [{ node }] = await retriever.retrieve('annual refunds');
  assert.equal(node.id_, image.objects[0].id);
  assert.equal(node.metadata.v5Query.stateRoot, image.stateRoot);
});

test('the model sees the source and namespace, not scores and roots', async () => {
  const v4 = new KnoLoLlamaIndexRetriever({ pack, topK: 1 });
  const v5 = new KnoLoLlamaIndexRetriever({ image });
  const [fromPack] = await v4.retrieve('refunds');
  const [fromImage] = await v5.retrieve('refunds');
  for (const mode of [MetadataMode.LLM, MetadataMode.EMBED]) {
    assert.equal(
      fromPack.node.getContent(mode),
      `namespace: support\nsource: refunds\n\n${text}`
    );
    assert.equal(fromImage.node.getContent(mode), text);
  }
});

test('a query engine answers from the pack', async () => {
  const prompts = [];
  class EchoLLM extends BaseLLM {
    metadata = {
      model: 'echo',
      temperature: 0,
      topP: 1,
      contextWindow: 4096,
      tokenizer: undefined,
      structuredOutput: false,
    };
    async chat({ messages }) {
      prompts.push(JSON.stringify(messages));
      return { raw: null, message: { role: 'assistant', content: 'done' } };
    }
  }
  await Settings.withLLM(new EchoLLM(), async () => {
    const engine = new RetrieverQueryEngine(
      new KnoLoLlamaIndexRetriever({ pack, topK: 1 }),
      getResponseSynthesizer('compact')
    );
    const response = await engine.query({ query: 'annual refunds' });
    assert.equal(response.toString(), 'done');
    assert.equal(response.sourceNodes?.[0].node.metadata.source, 'refunds');
  });
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].includes(text));
});

test('option errors are the ones KnoLoRetriever reports', async () => {
  assert.throws(
    () => new KnoLoLlamaIndexRetriever({ pack, topK: 0 }),
    /topK must be a positive safe integer/
  );
  await assert.rejects(
    new KnoLoLlamaIndexRetriever().retrieve('refunds'),
    /requires either pack or packPath/
  );
});
