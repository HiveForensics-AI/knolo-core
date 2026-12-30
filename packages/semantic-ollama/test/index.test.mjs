import http from 'node:http';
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

test('normalizes endpoint URLs and rejects invalid/exotic/proxy/throwing options, -0, sparse texts, or bad endpoints', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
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

    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const revokedOpts = Proxy.revocable({}, {});
    revokedOpts.revoke();
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);
    const badCtorPromise = Object.assign(strip(Promise.resolve(1)), {
      constructor: 123,
    });
    const tagSpoofedErr = Object.defineProperty(
      strip(new Error('tag')),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    for (const o of [
      null,
      'bad',
      [],
      new Date(),
      strip(new Date()),
      Object.setPrototypeOf(new Error('x'), Object.prototype),
      strip(new Error('y')),
      tagSpoofedErr,
      strip(/re/),
      strip(new Map()),
      strip(new Set()),
      strip(new WeakMap()),
      strip(new WeakSet()),
      strip(new ArrayBuffer(4)),
      strip(new Uint8Array(4)),
      strip(new DataView(new ArrayBuffer(4))),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(Promise.resolve(1)),
      strip(rejPromise),
      badCtorPromise,
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new AbortController().signal),
      strip(new String('x')),
      strip(new Number(1)),
      strip(new Boolean(true)),
      Object.create({ endpoint: 'http://localhost:11434' }),
      revokedOpts.proxy,
    ]) {
      assert.throws(() => new OllamaEmbeddingProvider(o), /must be an object/);
    }

    // Throwing getter & single-read TOCTOU checks on options.
    assert.throws(
      () =>
        new OllamaEmbeddingProvider({
          get endpoint() {
            throw new Error('getter-boom');
          },
        }),
      /must be an object/
    );
    let epReads = 0;
    const singleReadProvider = new OllamaEmbeddingProvider({
      get endpoint() {
        epReads += 1;
        return epReads === 1 ? 'http://localhost:11434' : 'ftp://bad';
      },
    });
    assert.equal(epReads, 1);
    assert.equal(singleReadProvider.endpoint, 'http://localhost:11434');

    assert.equal(
      new OllamaEmbeddingProvider(Object.create(null)).endpoint,
      'http://localhost:11434'
    );
    for (const endpoint of [
      '',
      '   ',
      '///',
      'http://',
      'https:///',
      'not-a-url',
      'ftp://ollama',
      'http://ollama?q=1',
      'http://ollama?',
      'http://ollama#x',
      'http://ol\tlama',
      'http://u:p@ollama',
      'http://ollama/\uD800',
      null,
      123,
    ]) {
      assert.throws(
        () => new OllamaEmbeddingProvider({ endpoint }),
        /http\(s\)/
      );
    }
    for (const modelId of ['', '   ', 'bad\0id', 'bad\uD800id', null, 123]) {
      assert.throws(() => new OllamaEmbeddingProvider({ modelId }), /modelId/);
    }
    for (const badInt of [
      -0,
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      assert.throws(
        () => new OllamaEmbeddingProvider({ batchSize: badInt }),
        /batchSize/
      );
      assert.throws(
        () => new OllamaEmbeddingProvider({ dimensions: badInt }),
        /dimensions/
      );
      assert.throws(
        () => new OllamaEmbeddingProvider({ timeoutMs: badInt }),
        /timeoutMs/
      );
    }

    // Revoked Proxy and O(1) sparse [10_000_000] array rejection on embedTexts.
    const provider = new OllamaEmbeddingProvider();
    const revokedTexts = Proxy.revocable(['a'], {});
    revokedTexts.revoke();
    await assert.rejects(
      () => provider.embedTexts(revokedTexts.proxy),
      /must be an array/
    );
    const sparse = new Array(10_000_000);
    await assert.rejects(
      () => provider.embedTexts(sparse),
      /text\[0\] must be a string/
    );
    const sparseAt1 = new Array(10_000_000);
    sparseAt1[0] = 'ok';
    await assert.rejects(
      () => provider.embedTexts(sparseAt1),
      /text\[1\] must be a string/
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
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

test('blocks 307 redirect SSRF, bounds streaming response/error bodies, redacts endpoint credentials, and prevents embedTexts TOCTOU', async (t) => {
  // 1. Live local HTTP 307 redirect must fail closed without forwarding POST body to target.
  let targetHits = 0;
  const targetServer = http.createServer((req, res) => {
    targetHits += 1;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ embeddings: [[1, 2]] }));
  });
  await new Promise((resolve) => targetServer.listen(0, '127.0.0.1', resolve));
  t.after(() => targetServer.close());
  const targetPort = targetServer.address().port;

  const redirectServer = http.createServer((req, res) => {
    res.writeHead(307, {
      location: `http://127.0.0.1:${targetPort}/api/embed`,
    });
    res.end();
  });
  await new Promise((resolve) =>
    redirectServer.listen(0, '127.0.0.1', resolve)
  );
  t.after(() => redirectServer.close());
  const redirectPort = redirectServer.address().port;

  const redirectProvider = new OllamaEmbeddingProvider({
    endpoint: `http://127.0.0.1:${redirectPort}`,
  });
  await assert.rejects(
    () => redirectProvider.embedQuery('secret prompt body'),
    /Failed to embed with Ollama/
  );
  assert.equal(targetHits, 0);

  // Also reject 3xx responses returned by custom/mock fetch implementations.
  let redirectInit;
  const restore3xx = withFetch(async (_url, init) => {
    redirectInit = init;
    return { ok: false, status: 307, type: 'default', headers: new Headers() };
  });
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      /redirect is not allowed/i
    );
    assert.equal(redirectInit?.redirect, 'error');
  } finally {
    restore3xx();
  }

  // 2. Bounded streaming JSON response rejects oversized body before JSON.parse.
  let canceled = false;
  const bigChunk = new Uint8Array(4 * 1024 * 1024);
  let sentChunks = 0;
  const restoreOom = withFetch(async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    body: new ReadableStream({
      pull(controller) {
        if (sentChunks >= 6) {
          controller.close();
          return;
        }
        sentChunks += 1;
        controller.enqueue(bigChunk);
      },
      cancel() {
        canceled = true;
      },
    }),
  }));
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      /byte limit/i
    );
    assert.equal(canceled, true);
  } finally {
    restoreOom();
  }

  // Oversized error response body is bounded and truncated cleanly.
  let errCanceled = false;
  let errChunks = 0;
  const restoreBigErr = withFetch(async () => ({
    ok: false,
    status: 500,
    headers: new Headers(),
    body: new ReadableStream({
      pull(controller) {
        if (errChunks >= 10) {
          controller.close();
          return;
        }
        errChunks += 1;
        controller.enqueue(new TextEncoder().encode('E'.repeat(8 * 1024)));
      },
      cancel() {
        errCanceled = true;
      },
    }),
  }));
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      (err) => {
        assert.match(err.message, /failed \(500\)/);
        assert.match(err.message, /\.\.\.\(truncated\)$/);
        assert.ok(err.message.length < 18 * 1024);
        return true;
      }
    );
    assert.equal(errCanceled, true);
  } finally {
    restoreBigErr();
  }

  // 3. Basic-Auth credentials are never leaked in error messages even if endpoint is mutated.
  const restoreCred = withFetch(async () => {
    throw new Error(
      'connect failed to http://alice:s3cr3t@127.0.0.1:11434/api/embed'
    );
  });
  try {
    const p = new OllamaEmbeddingProvider();
    Object.defineProperty(p, 'endpoint', {
      value: 'http://alice:s3cr3t@127.0.0.1:11434',
    });
    await assert.rejects(
      () => p.embedQuery('hello'),
      (err) => {
        assert.equal(err.message.includes('s3cr3t'), false);
        assert.equal(err.message.includes('alice:'), false);
        return true;
      }
    );
  } finally {
    restoreCred();
  }

  // 4. embedTexts snapshots texts once so index getters cannot swap payload during slice().
  let sentBody;
  const restoreToctou = withFetch(async (_url, init) => {
    sentBody = JSON.parse(init.body);
    return jsonResponse({ embeddings: [[0.5, 0.25]] });
  });
  try {
    let reads = 0;
    const hostile = [];
    Object.defineProperty(hostile, 0, {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return reads === 1 ? 'safe-text' : { injected: 999 };
      },
    });
    hostile.length = 1;
    const vectors = await new OllamaEmbeddingProvider().embedTexts(hostile);
    assert.equal(reads, 1);
    assert.deepEqual(sentBody.input, ['safe-text']);
    assert.deepEqual(Array.from(vectors[0]), [0.5, 0.25]);
  } finally {
    restoreToctou();
  }
});

test('redacts Basic-Auth passwords containing @, handles hostile fetch rejections, and fails fast on >MAX_SAFE_INTEGER Content-Length', async () => {
  // 1. Password containing '@' must be fully redacted without eating non-URL emails after whitespace.
  const restoreAt = withFetch(async () => {
    throw new Error(
      'connect failed to http://admin:p@ssword123@127.0.0.1:11434/api/embed contact ops@example.com'
    );
  });
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      (err) => {
        assert.equal(err.message.includes('p@ssword123'), false);
        assert.equal(err.message.includes('ssword123'), false);
        assert.equal(err.message.includes('admin:'), false);
        assert.equal(
          err.message.includes('http://[redacted]@127.0.0.1:11434/api/embed'),
          true
        );
        assert.equal(err.message.includes('ops@example.com'), true);
        return true;
      }
    );
  } finally {
    restoreAt();
  }

  // 2. Hostile fetch rejection values (Object.create(null), revoked Proxy, throwing Error.message) never crash catch.
  const revokedErr = Proxy.revocable({}, {});
  revokedErr.revoke();
  const throwingMsgErr = Object.defineProperty(new Error('x'), 'message', {
    get() {
      throw new Error('inner-message-boom');
    },
  });
  for (const hostile of [
    Object.create(null),
    revokedErr.proxy,
    throwingMsgErr,
  ]) {
    const restoreHostile = withFetch(async () => {
      throw hostile;
    });
    try {
      await assert.rejects(
        () => new OllamaEmbeddingProvider().embedQuery('hello'),
        /Failed to embed with Ollama at http:\/\/localhost:11434: Unknown error/
      );
    } finally {
      restoreHostile();
    }
  }

  // 3. Content-Length > Number.MAX_SAFE_INTEGER fails fast with byte limit error.
  const restoreHugeCl = withFetch(async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': '99999999999999999999999' }),
    body: null,
    async text() {
      return '{}';
    },
  }));
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      /byte limit/i
    );
  } finally {
    restoreHugeCl();
  }

  // 4. Sparse embeddings array returned from res.json() fallback fails in O(1).
  const restoreSparseResp = withFetch(async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    body: null,
    async json() {
      return { embeddings: new Array(10_000_000) };
    },
  }));
  try {
    await assert.rejects(
      () => new OllamaEmbeddingProvider().embedQuery('hello'),
      /embeddings\[0\]/
    );
  } finally {
    restoreSparseResp();
  }
});
