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

test('normalizes endpoint URLs and rejects invalid options, endpoints, or modelId', async () => {
  const urls = [];
  const restore = withFetch(async (url) => {
    urls.push(url);
    return jsonResponse({ embeddings: [[0.5, 0.25]] });
  });
  try {
    const p = new OllamaEmbeddingProvider({
      endpoint: '  https://ollama.local:8443/proxy///  ',
      modelId: '  custom-embed  ',
    });
    assert.equal(p.endpoint, 'https://ollama.local:8443/proxy');
    assert.equal(p.modelId, 'custom-embed');
    await p.embedQuery('hello');
    assert.deepEqual(urls, ['https://ollama.local:8443/proxy/api/embed']);
  } finally {
    restore();
  }

  const revokedOpts = Proxy.revocable({}, {});
  revokedOpts.revoke();
  const strippedErr = Object.setPrototypeOf(new Error('x'), Object.prototype);
  for (const o of [
    null,
    'bad',
    [],
    new Date(),
    strippedErr,
    Object.create({ endpoint: 'http://localhost:11434' }),
    revokedOpts.proxy,
  ]) {
    assert.throws(() => new OllamaEmbeddingProvider(o), /must be an object/);
  }
  assert.equal(
    new OllamaEmbeddingProvider(Object.create(null)).endpoint,
    'http://localhost:11434'
  );
  for (const endpoint of [
    ...['', '   ', '///', 'http://', 'https:///', 'not-a-url', 'ftp://ollama'],
    ...['http://ollama?q=1', 'http://ollama?', 'http://ollama#x'],
    ...['http://ol\tlama', 'http://u:p@ollama', null, 123],
  ]) {
    assert.throws(() => new OllamaEmbeddingProvider({ endpoint }), /http\(s\)/);
  }
  for (const modelId of ['', '   ', null, 123]) {
    assert.throws(() => new OllamaEmbeddingProvider({ modelId }), /modelId/);
  }
});

test('preserves HTTP status and legacy fallback when error body reads fail', async () => {
  const bad = (status) => ({
    ok: false,
    status,
    text: () => Promise.reject(new Error('stream reset')),
  });
  const urls = [];
  const restore = withFetch(async (url) => {
    urls.push(url);
    if (urls.length === 1) return bad(502);
    if (url.endsWith('/api/embed')) return bad(404);
    return jsonResponse({ embedding: [0.75, 0.25] });
  });
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      /failed \(502\): \(error body unreadable\)/
    );
    const vec = await new OllamaEmbeddingProvider().embedQuery('hello');
    assert.deepEqual(Array.from(vec), [0.75, 0.25]);
    assert.deepEqual(urls.slice(1), [
      'http://localhost:11434/api/embed',
      'http://localhost:11434/api/embeddings',
    ]);
  } finally {
    restore();
  }
});
