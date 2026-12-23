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
  const res = await putBytes('https://blob.example/upload', Buffer.from('abc'), {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      get url() {
        urlReads += 1;
        return urlReads === 1 ? 'https://blob.example/final' : 'https://evil.example';
      },
      text: async () => JSON.stringify({ pathname: '/final' }),
    }),
  });
  assert.equal(urlReads, 1);
  assert.equal(res.url, 'https://blob.example/final');
});
