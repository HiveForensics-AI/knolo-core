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

test('prefers /api/embed and batches inputs', async () => {
  const calls = [];
  const restore = withFetch(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return jsonResponse({
      embeddings: [
        [1, 2],
        [3, 4],
      ],
    });
  });
  try {
    const provider = new OllamaEmbeddingProvider({
      endpoint: 'http://ollama/',
      batchSize: 8,
    });
    const vectors = await provider.embedTexts(['one', 'two']);
    assert.deepEqual(
      vectors.map((vector) => Array.from(vector)),
      [
        [1, 2],
        [3, 4],
      ]
    );
    assert.deepEqual(calls, [
      {
        url: 'http://ollama/api/embed',
        body: { model: 'qwen3-embedding:4b', input: ['one', 'two'] },
      },
    ]);
  } finally {
    restore();
  }
});

test('sends the chosen truncation policy on every batch and query', async () => {
  const calls = [];
  const restore = withFetch(async (url, init) => {
    const { input, truncate } = JSON.parse(init.body);
    calls.push([url, input, truncate]);
    return jsonResponse({ embeddings: input.map(() => [1, 2]) });
  });
  try {
    const strict = new OllamaEmbeddingProvider({
      batchSize: 2,
      truncate: false,
    });
    await strict.embedTexts(['one', 'two', 'three']);
    await strict.embedQuery('why');
    await new OllamaEmbeddingProvider({
      api: 'embed',
      truncate: true,
    }).embedQuery('ok');
    const url = 'http://localhost:11434/api/embed';
    assert.deepEqual(calls, [
      [url, ['one', 'two'], false],
      [url, ['three'], false],
      [url, ['why'], false],
      [url, ['ok'], true],
    ]);
  } finally {
    restore();
  }
});

test('rejects the whole call if a later batch exceeds context', async () => {
  const calls = [];
  const restore = withFetch(async (url, init) => {
    const { input, truncate } = JSON.parse(init.body);
    calls.push(input);
    if (input[0] === 'long' && truncate === false)
      return jsonResponse({ error: 'input exceeds context length' }, 400);
    return jsonResponse({ embeddings: [[1, 2]] });
  });
  try {
    const provider = new OllamaEmbeddingProvider({
      batchSize: 1,
      truncate: false,
    });
    await assert.rejects(
      provider.embedTexts(['short', 'long', 'unreached']),
      /400.*context length/
    );
    assert.deepEqual(calls, [['short'], ['long']]);
  } finally {
    restore();
  }
});

test('never drops an explicit truncation policy on legacy fallback', async () => {
  const calls = [];
  const restore = withFetch(async (url) => {
    calls.push(url);
    return url.endsWith('/api/embed')
      ? jsonResponse('unavailable', 404)
      : jsonResponse({ embedding: [1, 0] });
  });
  try {
    for (const truncate of [false, true]) {
      const provider = new OllamaEmbeddingProvider({ truncate });
      await assert.rejects(provider.embedQuery('first'), /404/);
      await assert.rejects(provider.embedQuery('next'), /404/);
    }
    assert.deepEqual(calls, Array(4).fill('http://localhost:11434/api/embed'));
  } finally {
    restore();
  }
});

test('validates truncate and rejects incompatible legacy mode', () => {
  for (const truncate of ['false', 0, null]) {
    assert.throws(
      () => new OllamaEmbeddingProvider({ truncate }),
      /truncate.*boolean/
    );
  }
  for (const truncate of [false, true]) {
    assert.throws(
      () => new OllamaEmbeddingProvider({ api: 'embeddings', truncate }),
      /truncate.*\/api\/embed/
    );
  }
});

test('splits batches and enforces response counts and dimensions', async () => {
  const calls = [];
  const restore = withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    return jsonResponse({ embeddings: body.input.map(() => [1, 2, 3]) });
  });
  try {
    const provider = new OllamaEmbeddingProvider({
      batchSize: 2,
      dimensions: 3,
    });
    const vectors = await provider.embedTexts(['a', 'b', 'c']);
    assert.equal(vectors.length, 3);
    assert.equal(calls.length, 2);
    assert.deepEqual(
      calls.map((call) => call.body.input),
      [['a', 'b'], ['c']]
    );
  } finally {
    restore();
  }

  const mismatchRestore = withFetch(async () =>
    jsonResponse({ embeddings: [[1, 2]] })
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedTexts(['a', 'b']),
      /count mismatch/i
    );
  } finally {
    mismatchRestore();
  }

  const dimensionRestore = withFetch(async () =>
    jsonResponse({ embeddings: [[1, 2, 3]] })
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider({ dimensions: 2 }).embedTexts(['a']),
      /dimension mismatch/i
    );
  } finally {
    dimensionRestore();
  }
});

test('falls back to the legacy endpoint only when /api/embed is unavailable', async () => {
  const calls = [];
  const restore = withFetch(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.endsWith('/api/embed'))
      return jsonResponse({ error: 'not found' }, 404);
    return jsonResponse({ embedding: [0.5, 0.25] });
  });
  try {
    const provider = new OllamaEmbeddingProvider({ batchSize: 1 });
    const vectors = await provider.embedTexts(['one', 'two']);
    assert.equal(vectors.length, 2);
    assert.deepEqual(
      calls.map((call) => call.url),
      [
        'http://localhost:11434/api/embed',
        'http://localhost:11434/api/embeddings',
        'http://localhost:11434/api/embeddings',
      ]
    );
    assert.deepEqual(
      calls.slice(1).map((call) => call.body.prompt),
      ['one', 'two']
    );
  } finally {
    restore();
  }
});

test('supports explicit legacy mode and keeps empty embeddings optional', async () => {
  let calls = 0;
  const restore = withFetch(async (url, init) => {
    calls += 1;
    assert.ok(url.endsWith('/api/embeddings'));
    assert.equal(JSON.parse(init.body).prompt, 'query');
    return jsonResponse({ embedding: [1, 0] });
  });
  try {
    const provider = new OllamaEmbeddingProvider({ api: 'embeddings' });
    assert.deepEqual(Array.from(await provider.embedQuery('query')), [1, 0]);
    assert.deepEqual(await provider.embedTexts([]), []);
    assert.equal(calls, 1);
  } finally {
    restore();
  }
});

test('rejects malformed vectors and non-fallback modern errors', async () => {
  const restore = withFetch(async () =>
    jsonResponse({ embeddings: [[1, 'bad']] })
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedTexts(['bad']),
      /finite number/i
    );
  } finally {
    restore();
  }

  const errorRestore = withFetch(async () =>
    jsonResponse({ error: 'server error' }, 500)
  );
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedTexts(['bad']),
      /500/
    );
  } finally {
    errorRestore();
  }
});

test('an inferred dimension stays fixed across indexing and query calls', async () => {
  const restore = withFetch(async (_url, init) => {
    const { input } = JSON.parse(init.body);
    return jsonResponse({
      embeddings: input.map((text) => (text === 'drift' ? [1, 2, 3] : [1, 2])),
    });
  });
  try {
    const provider = new OllamaEmbeddingProvider({ batchSize: 1 });
    assert.deepEqual(
      (await provider.embedTexts(['doc-a', 'doc-b'])).map((v) => v.length),
      [2, 2]
    );
    await assert.rejects(
      () => provider.embedQuery('drift'),
      /dimension mismatch at index 0: expected 2, got 3/i
    );
    assert.equal((await provider.embedQuery('stable')).length, 2);
    // An intentionally different model can be loaded in a new provider.
    assert.equal(
      (await new OllamaEmbeddingProvider().embedQuery('drift')).length,
      3
    );
  } finally {
    restore();
  }
});

test('empty or failed requests never bind an inferred dimension', async () => {
  const restore = withFetch(async (_url, init) => {
    const { input } = JSON.parse(init.body);
    return jsonResponse({
      embeddings: input.map((text) => (text === 'two' ? [1, 2] : [1, 2, 3])),
    });
  });
  try {
    const provider = new OllamaEmbeddingProvider({ batchSize: 1 });
    assert.deepEqual(await provider.embedTexts([]), []);
    await assert.rejects(
      () => provider.embedTexts(['two', 'three']),
      /dimension mismatch at index 1: expected 2, got 3/i
    );
    assert.equal((await provider.embedQuery('three')).length, 3);
    await assert.rejects(
      () => provider.embedQuery('two'),
      /dimension mismatch at index 0: expected 3, got 2/i
    );
    assert.equal((await provider.embedQuery('three')).length, 3);
  } finally {
    restore();
  }
});

test('concurrent first calls cannot bind conflicting inferred dimensions', async () => {
  let finishSlow;
  const slowResponse = new Promise((resolve) => {
    finishSlow = resolve;
  });
  const restore = withFetch(async (_url, init) => {
    const { input } = JSON.parse(init.body);
    if (input[0] === 'slow') return slowResponse;
    return jsonResponse({ embeddings: [[1, 2]] });
  });
  try {
    const provider = new OllamaEmbeddingProvider();
    const slow = provider.embedQuery('slow');
    const rejection = assert.rejects(
      slow,
      /dimension mismatch at index 0: expected 2, got 3/i
    );
    assert.equal((await provider.embedQuery('fast')).length, 2);
    finishSlow(jsonResponse({ embeddings: [[1, 2, 3]] }));
    await rejection;
    assert.equal((await provider.embedQuery('stable')).length, 2);
  } finally {
    finishSlow(jsonResponse({ embeddings: [[1, 2, 3]] }));
    restore();
  }
});

test('legacy embeddings share the same inferred dimension invariant', async () => {
  const restore = withFetch(async (url, init) => {
    const { prompt } = JSON.parse(init.body);
    assert.ok(url.endsWith('/api/embeddings'));
    return jsonResponse({ embedding: prompt === 'drift' ? [1, 2] : [1, 2, 3] });
  });
  try {
    const provider = new OllamaEmbeddingProvider({ api: 'embeddings' });
    assert.equal((await provider.embedQuery('stable')).length, 3);
    await assert.rejects(
      () => provider.embedTexts(['drift', 'drift']),
      /dimension mismatch at index 0: expected 3, got 2/i
    );
    assert.equal((await provider.embedQuery('stable')).length, 3);
  } finally {
    restore();
  }
});
