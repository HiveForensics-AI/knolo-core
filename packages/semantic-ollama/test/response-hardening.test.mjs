import assert from 'node:assert/strict';
import test from 'node:test';
import { OllamaEmbeddingProvider } from '../dist/index.js';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

function withFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

test('rejects inherited embeddings and embedding fields on response objects', async () => {
  const inheritedBatch = Object.create({ embeddings: [[1, 2]] });
  const restoreBatch = withFetch(async () => jsonResponse(inheritedBatch));
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider({ api: 'embed' }).embedTexts(['a']),
      /missing an embeddings array/i
    );
  } finally {
    restoreBatch();
  }

  const inheritedLegacy = Object.create({ embedding: [1, 2] });
  const restoreLegacy = withFetch(async () => jsonResponse(inheritedLegacy));
  try {
    await assert.rejects(
      () =>
        new OllamaEmbeddingProvider({ api: 'embeddings' }).embedTexts(['a']),
      /non-empty numeric array/i
    );
  } finally {
    restoreLegacy();
  }
});

test('rejects sparse embeddings arrays, sparse vector slots, and sparse input texts', async () => {
  const sparseOuter = new Array(1);
  const restoreOuter = withFetch(async () =>
    jsonResponse({ embeddings: sparseOuter })
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider({ api: 'embed' }).embedTexts(['a']),
      /embeddings\[0\] must be a non-empty numeric array/i
    );
  } finally {
    restoreOuter();
  }

  const sparseInner = new Array(2);
  sparseInner[0] = 1;
  const restoreInner = withFetch(async () =>
    jsonResponse({ embeddings: [sparseInner] })
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider({ api: 'embed' }).embedTexts(['a']),
      /embeddings\[0\]\[1\] must be a finite number/i
    );
  } finally {
    restoreInner();
  }

  const sparseTexts = new Array(2);
  sparseTexts[0] = 'ok';
  await assert.rejects(
    () => new OllamaEmbeddingProvider().embedTexts(sparseTexts),
    /text\[1\] must be a string/i
  );

  await assert.rejects(
    () => new OllamaEmbeddingProvider().embedQuery(null),
    /query text must be a string/i
  );
});

test('normalizes negative zero vector components and preserves fetch error cause', async () => {
  const restoreZero = withFetch(async () =>
    jsonResponse({ embeddings: [[-0, 0.5]] })
  );
  try {
    const vec = await new OllamaEmbeddingProvider({ api: 'embed' }).embedQuery(
      'zero'
    );
    assert.equal(Object.is(vec[0], 0), true);
    assert.equal(Object.is(vec[0], -0), false);
    assert.equal(vec[1], 0.5);
  } finally {
    restoreZero();
  }

  const rootError = new TypeError('socket hang up');
  const restoreErr = withFetch(async () => {
    throw rootError;
  });
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('boom'),
      (error) =>
        error instanceof Error &&
        /Failed to embed with Ollama/i.test(error.message) &&
        error.cause === rootError
    );
  } finally {
    restoreErr();
  }
});
