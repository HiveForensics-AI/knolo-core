import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  inspectPackV4,
  mountPackFromBuffer,
  serializePackV4,
} from '../dist/index.js';
import { buildIndex, buildIndexWithTokenLens } from '../dist/indexer.js';
import { tokenize } from '../dist/tokenize.js';

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

function makeFixtureDocs() {
  return [
    {
      id: 'doc-1',
      heading: 'Overview',
      namespace: 'core',
      text: '# Overview\nKnolo is a portable knowledge pack runtime.\nSee [Architecture](arch.md) and [[ClaimGraph]].\n```ts\nexport function runPack(x: number) { return x + 1; }\n```',
    },
    {
      id: 'doc-2',
      heading: 'Metrics',
      namespace: 'ops',
      text: '| Metric | Value |\n| --- | --- |\n| Latency | 12ms |\n\nPackV4 is a self-verifying container format. Check ./src/pack.v4.ts for details.',
    },
    {
      text: 'Plain document without id, heading, or namespace. Search uses BM25 and postings.',
    },
  ];
}

function makeEmbeddings(count, dims = 16) {
  return Array.from({ length: count }, (_, i) => {
    const vec = new Float32Array(dims);
    for (let j = 0; j < dims; j++) {
      vec[j] = Math.sin((i + 1) * (j + 1) * 0.37);
    }
    return vec;
  });
}

function makeAgents() {
  return [
    {
      id: 'agent-search',
      version: 1,
      name: 'Search Agent',
      description: 'Answers queries from pack',
      systemPrompt: ['Cite pack blocks concisely.'],
      retrievalDefaults: { namespace: ['core'], topK: 5 },
    },
  ];
}

async function assertDirectMatchesLegacyRoundTrip(docs, opts) {
  const directV4 = await buildPack(docs, opts);
  const v3Bytes = await buildPack(docs, { ...opts, format: 3 });
  const roundTrippedV4 = serializePackV4(
    mountPackFromBuffer(toArrayBuffer(v3Bytes)),
    docs
  );

  assert.equal(directV4.byteLength, roundTrippedV4.byteLength);
  assert.deepEqual(directV4, roundTrippedV4);

  const inspected = inspectPackV4(toArrayBuffer(directV4));
  assert.equal(inspected.format, 4);
  const mounted = mountPackFromBuffer(toArrayBuffer(directV4));
  assert.equal(mounted.blocks.length, docs.length);
  return { directV4, inspected, mounted };
}

test('direct V4 buildPack is byte-for-byte identical to V3->mount->V4 across plain, semantic, agents, and claim-graph packs', async () => {
  const docs = makeFixtureDocs();
  const embeddings = makeEmbeddings(docs.length);
  const agents = makeAgents();

  // Plain pack
  await assertDirectMatchesLegacyRoundTrip(docs, {
    graph: { enabled: false },
  });

  // Semantic pack
  const { mounted: semMounted } = await assertDirectMatchesLegacyRoundTrip(
    docs,
    {
      graph: { enabled: false },
      semantic: {
        enabled: true,
        modelId: 'test-embed-v1',
        embeddings,
        quantization: { type: 'int8_l2norm', perVectorScale: true },
      },
    }
  );
  assert.equal(semMounted.semantic?.modelId, 'test-embed-v1');
  assert.equal(semMounted.semantic?.dims, 16);

  // Agents pack
  const { mounted: agentMounted } = await assertDirectMatchesLegacyRoundTrip(
    docs,
    {
      graph: { enabled: false },
      agents,
    }
  );
  assert.equal(agentMounted.meta.agents?.agents.length, 1);
  assert.equal(agentMounted.meta.agents?.agents[0]?.id, 'agent-search');

  // Claim-graph pack
  const { mounted: graphMounted } = await assertDirectMatchesLegacyRoundTrip(
    docs,
    {
      graph: { enabled: true },
    }
  );
  assert.ok((graphMounted.claimGraph?.nodes.length ?? 0) > 0);
  assert.ok((graphMounted.claimGraph?.edges.length ?? 0) > 0);

  // Combined pack (semantic + agents + claim-graph)
  await assertDirectMatchesLegacyRoundTrip(docs, {
    graph: { enabled: true, maxEdgesPerDoc: 20 },
    agents,
    semantic: {
      enabled: true,
      modelId: 'test-embed-v1',
      embeddings,
      quantization: { type: 'int8_l2norm', perVectorScale: true },
    },
  });

  // Empty pack
  await assertDirectMatchesLegacyRoundTrip([], {
    graph: { enabled: true },
  });
});

test('buildIndex preserves exact public return shape and matches buildIndexWithTokenLens', () => {
  const docs = makeFixtureDocs();
  const blocks = docs.map((d, i) => ({
    id: i,
    text: d.text,
    heading: d.heading,
  }));

  const publicResult = buildIndex(blocks);
  assert.deepEqual(Object.keys(publicResult).sort(), ['lexicon', 'postings']);

  const withLens = buildIndexWithTokenLens(blocks);
  assert.deepEqual(withLens.lexicon, publicResult.lexicon);
  assert.deepEqual(withLens.postings, publicResult.postings);
  assert.deepEqual(
    withLens.blockTokenLens,
    blocks.map((b) => tokenize(b.text).length)
  );
});
