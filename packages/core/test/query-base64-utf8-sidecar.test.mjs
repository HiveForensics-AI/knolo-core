import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createPackFingerprint,
  mountPack,
  query,
  serializeSidecar,
} from '../dist/index.js';

function encodeUtf8Base64DataUri(text, withWhitespace = false) {
  const b64 = Buffer.from(text, 'utf8').toString('base64');
  const payload = withWhitespace ? `${b64.slice(0, 16)}\n  ${b64.slice(16)}` : b64;
  return `data:application/json;base64,${payload}`;
}

async function makePackAndSidecarUri(modelId, withWhitespace = false) {
  const docs = [
    { id: 'a', text: 'alpha beta alpha beta alpha beta river stone' },
    { id: 'b', text: 'alpha beta solar wind' },
  ];
  const pack = await mountPack({ src: await buildPack(docs) });
  const sidecar = {
    version: 1,
    packFingerprint: createPackFingerprint(pack),
    modelId,
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-24T00:00:00.000Z',
    blocks: [
      { blockId: 0, vector: [1, 0] },
      { blockId: 1, vector: [0, 1] },
    ],
  };
  return {
    pack,
    sidecarPath: encodeUtf8Base64DataUri(serializeSidecar(sidecar), withWhitespace),
  };
}

function runSemanticQuery(pack, sidecarPath) {
  return query(pack, 'alpha beta', {
    topK: 2,
    queryExpansion: { enabled: false },
    semantic: {
      enabled: true,
      sidecarPath,
      queryEmbedding: new Float32Array([0, 1]),
      force: true,
      blend: { enabled: false },
    },
  });
}

function withHiddenGlobal(prop, fn) {
  const desc = Object.getOwnPropertyDescriptor(globalThis, prop);
  Object.defineProperty(globalThis, prop, {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    if (desc) {
      Object.defineProperty(globalThis, prop, desc);
    } else {
      delete globalThis[prop];
    }
  }
}

test('base64 data URI sidecar decodes non-ASCII UTF-8 modelId via atob with Buffer present and absent', async () => {
  for (const modelId of ['bge-中文-v1', 'embed-🚀-v2', 'modèle-café-v3']) {
    const { pack, sidecarPath } = await makePackAndSidecarUri(modelId, true);

    // 1. Default Node runtime (atob + Buffer both present; exercises atob branch).
    assert.equal(typeof globalThis.atob, 'function');
    const hitsDefault = runSemanticQuery(pack, sidecarPath);
    assert.equal(hitsDefault[0]?.source, 'b');
    assert.equal(hitsDefault[0]?.evidence?.retrieval, 'hybrid');
    assert.equal(hitsDefault[0]?.evidence?.modelId, modelId);

    // 2. Pure browser/edge runtime without Buffer (exercises atob + TextDecoder).
    const hitsNoBuffer = withHiddenGlobal('Buffer', () =>
      runSemanticQuery(pack, sidecarPath)
    );
    assert.equal(hitsNoBuffer[0]?.source, 'b');
    assert.equal(hitsNoBuffer[0]?.evidence?.retrieval, 'hybrid');
    assert.equal(hitsNoBuffer[0]?.evidence?.modelId, modelId);

    // 3. Minimal runtime without Buffer or TextDecoder (exercises atob + pure-JS UTF-8 fallback).
    const hitsPureJsUtf8 = withHiddenGlobal('Buffer', () =>
      withHiddenGlobal('TextDecoder', () => runSemanticQuery(pack, sidecarPath))
    );
    assert.equal(hitsPureJsUtf8[0]?.source, 'b');
    assert.equal(hitsPureJsUtf8[0]?.evidence?.retrieval, 'hybrid');
    assert.equal(hitsPureJsUtf8[0]?.evidence?.modelId, modelId);

    // 4. Node fallback without atob (exercises Buffer.from(..., 'base64').toString('utf8')).
    const hitsBufferFallback = withHiddenGlobal('atob', () =>
      runSemanticQuery(pack, sidecarPath)
    );
    assert.equal(hitsBufferFallback[0]?.source, 'b');
    assert.equal(hitsBufferFallback[0]?.evidence?.retrieval, 'hybrid');
    assert.equal(hitsBufferFallback[0]?.evidence?.modelId, modelId);
  }
});
