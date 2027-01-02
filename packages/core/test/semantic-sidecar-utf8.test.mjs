import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createPackFingerprint,
  mountPack,
  query,
  serializeSidecar,
} from '../dist/index.js';

const modelId = '검색/café-🌏';
const pack = await mountPack({
  src: await buildPack([
    { id: 'a', text: 'alpha beta alpha beta alpha beta river stone' },
    { id: 'b', text: 'alpha beta solar wind' },
  ]),
});
const json = serializeSidecar({
  version: 1,
  packFingerprint: createPackFingerprint(pack),
  modelId,
  dimension: 2,
  metric: 'cosine',
  createdAt: '2026-12-01T00:00:00.000Z',
  blocks: [
    { blockId: 0, vector: [1, 0] },
    { blockId: 1, vector: [0, 1] },
  ],
});

function search(sidecarPath) {
  return query(pack, 'alpha beta', {
    topK: 2,
    queryExpansion: { enabled: false },
    semantic: {
      enabled: true,
      force: true,
      sidecarPath,
      queryEmbedding: new Float32Array([0, 1]),
      blend: { enabled: false },
    },
  });
}

const prefix = 'data:application/json;charset=utf-8;base64,';
const encoded = Buffer.from(json, 'utf8').toString('base64');

test('base64 sidecars preserve the model ID and rerank like plain and percent-encoded JSON', () => {
  // The plan hash includes the input URL, so compare the observable rerank fields.
  const results = (path) => search(path).map(({ source, score, evidence }) => ({
    source,
    score,
    model: evidence.modelId,
    retrieval: evidence.retrieval,
    semantic: evidence.semanticScore,
  }));
  const expected = results(json);
  assert.equal(expected[0].model, modelId);
  assert.equal(expected[0].retrieval, 'hybrid');
  assert.equal(expected[0].source, 'b');
  assert.deepEqual(results('data:application/json,' + encodeURIComponent(json)), expected);
  assert.deepEqual(results(prefix + encoded), expected);
});

function invalidSidecar() {
  const bytes = Buffer.from(json, 'utf8');
  const index = bytes.indexOf(modelId);
  assert.ok(index > 0);
  bytes[index] = 0xff;
  return prefix + bytes.toString('base64');
}

test('base64 sidecars reject invalid UTF-8 inside an otherwise valid model ID', () => {
  assert.throws(() => search(invalidSidecar()), /utf-?8/i);
});

test('the Buffer fallback preserves UTF-8 and rejects invalid bytes too', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'atob');
  try {
    Object.defineProperty(globalThis, 'atob', { value: undefined, configurable: true });
    assert.equal(search(prefix + encoded)[0].evidence.modelId, modelId);
    assert.throws(() => search(invalidSidecar()), /utf-?8/i);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'atob', descriptor);
    else delete globalThis.atob;
  }
});
