import assert from 'node:assert/strict';
import test from 'node:test';
import { getJson, putBytes } from '../bin/registry/http.mjs';

test('getJson snapshots options once and rejects invalid HTTP header tokens and __proto__ header names', async () => {
  let fetchReads = 0;
  let headerReads = 0;
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ ok: true }),
  });

  const opts = {
    get fetchImpl() {
      fetchReads += 1;
      return fetchReads === 1 ? mockFetch : undefined;
    },
    get headers() {
      headerReads += 1;
      return headerReads === 1 ? { 'X-Custom': '1' } : { 'X-Bad': '2' };
    },
  };
  const body = await getJson('https://hub.example/api/v1/packs', opts);
  assert.deepEqual(body, { ok: true });
  assert.equal(fetchReads, 1);
  assert.equal(headerReads, 1);

  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: mockFetch,
        headers: { 'X Bad: Header': '1' },
      }),
    /Invalid HTTP header name/
  );

  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: mockFetch,
        headers: [['__proto__', 'polluted']],
      }),
    /Invalid HTTP header name/
  );
});

test('getJson rejects oversized responses by Content-Length and streaming cap', async () => {
  let cancelled = false;
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-length': String(32 * 1024 * 1024) }),
          body: {
            async cancel() {
              cancelled = true;
            },
          },
          text: async () => '{}',
        }),
      }),
    /exceeds maximum size/
  );
  assert.equal(cancelled, true);
});

test('putBytes reads response.url once and handles plain options safely', async () => {
  let urlReads = 0;
  const res = await putBytes(
    'https://blob.example/upload',
    Buffer.from('abc'),
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        get url() {
          urlReads += 1;
          return urlReads === 1
            ? 'https://blob.example/final'
            : 'https://evil.example';
        },
        text: async () => JSON.stringify({ pathname: '/final' }),
      }),
    }
  );
  assert.equal(urlReads, 1);
  assert.equal(res.url, 'https://blob.example/final');
});

test('getJson ignores revoked Proxy and prototype-stripped WeakRef, FinalizationRegistry, Promise, and Error options', async () => {
  const originalFetch = globalThis.fetch;
  let globalCalls = 0;
  let exoticCalls = 0;
  const exoticFetch = async () => {
    exoticCalls += 1;
    return { ok: true, status: 200, text: async () => '{"source":"exotic"}' };
  };
  globalThis.fetch = async () => {
    globalCalls += 1;
    return { ok: true, status: 200, text: async () => '{"source":"global"}' };
  };

  try {
    const { proxy: revokedOpts, revoke } = Proxy.revocable(
      { fetchImpl: exoticFetch },
      {}
    );
    revoke();

    const strippedWeakRef = Object.assign(
      Object.setPrototypeOf(new WeakRef({}), null),
      { fetchImpl: exoticFetch }
    );
    const strippedRegistry = Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      { fetchImpl: exoticFetch }
    );
    const strippedPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve(1), null),
      { fetchImpl: exoticFetch }
    );
    const strippedRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
      { fetchImpl: exoticFetch }
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    const strippedError = Object.assign(
      Object.setPrototypeOf(new Error('boom'), null),
      { fetchImpl: exoticFetch }
    );

    for (const badOpts of [
      revokedOpts,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejected,
      strippedError,
    ]) {
      const body = await getJson('https://hub.example/api/v1/packs', badOpts);
      assert.deepEqual(body, { source: 'global' });
    }
    assert.equal(exoticCalls, 0);
    assert.equal(globalCalls, 6);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test('getJson guards exotic/revoked headers, sparse/-0 array headers, streaming cap, and throwing response.headers', async () => {
  let lastHeaders = null;
  const captureFetch = async (_url, init) => {
    lastHeaders = init.headers;
    return { ok: true, status: 200, text: async () => '{"ok":true}' };
  };

  // Prototype-stripped Map, Set, URL, and spoofed-tag Error in headers are ignored safely.
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), {
    'X-Injected': '1',
  });
  const strippedSet = Object.assign(Object.setPrototypeOf(new Set(), null), {
    'X-Injected': '1',
  });
  const strippedUrl = Object.assign(
    Object.setPrototypeOf(new URL('https://example.test'), null),
    { 'X-Injected': '1' }
  );
  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('boom'), null),
    { [Symbol.toStringTag]: 'Object', 'X-Injected': '1' }
  );
  const { proxy: revokedHeaders, revoke } = Proxy.revocable(
    { 'X-Injected': '1' },
    {}
  );
  revoke();

  for (const badHeaders of [
    strippedMap,
    strippedSet,
    strippedUrl,
    spoofedErr,
    revokedHeaders,
  ]) {
    const res = await getJson('https://hub.example/api/v1/packs', {
      fetchImpl: captureFetch,
      headers: badHeaders,
    });
    assert.deepEqual(res, { ok: true });
    assert.equal(Object.hasOwn(lastHeaders, 'X-Injected'), false);
  }

  // Huge sparse array and -0 length Proxy array in headers fail closed fast.
  const hugeSparse = [];
  hugeSparse[10_000_000] = ['X-Custom', '1'];
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: captureFetch,
        headers: hugeSparse,
      }),
    /Invalid HTTP headers/
  );

  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: captureFetch,
        headers: negZeroArr,
      }),
    /Invalid HTTP headers/
  );

  // Prototype-stripped Map/URL in options also falls back cleanly to global fetch.
  const originalFetch = globalThis.fetch;
  let globalCalls = 0;
  globalThis.fetch = async () => {
    globalCalls += 1;
    return { ok: true, status: 200, text: async () => '{"source":"global"}' };
  };
  try {
    const optMap = Object.assign(Object.setPrototypeOf(new Map(), null), {
      fetchImpl: captureFetch,
    });
    const optSpoofedErr = Object.assign(
      Object.setPrototypeOf(new Error('boom'), null),
      { [Symbol.toStringTag]: 'Object', fetchImpl: captureFetch }
    );
    for (const badOpt of [optMap, optSpoofedErr]) {
      const out = await getJson('https://hub.example/api/v1/packs', badOpt);
      assert.deepEqual(out, { source: 'global' });
    }
    assert.equal(globalCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Streaming reader cap rejects oversized streams without own response.text.
  let readerCancelled = false;
  let released = false;
  let chunksSent = 0;
  const protoResponse = Object.create({
    async text() {
      return '{}';
    },
  });
  protoResponse.ok = true;
  protoResponse.status = 200;
  protoResponse.body = {
    getReader() {
      return {
        async read() {
          chunksSent += 1;
          if (chunksSent <= 20) {
            return { done: false, value: new Uint8Array(1024 * 1024) };
          }
          return { done: true, value: undefined };
        },
        async cancel() {
          readerCancelled = true;
        },
        releaseLock() {
          released = true;
        },
      };
    },
  };
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: async () => protoResponse,
      }),
    /exceeds maximum size/
  );
  assert.equal(readerCancelled, true);
  assert.equal(released, true);

  // Throwing response.headers getter is wrapped in RegistryNetworkError.
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          get headers() {
            throw new Error('headers trap');
          },
          text: async () => '{}',
        }),
      }),
    /Could not read registry response/
  );
});
