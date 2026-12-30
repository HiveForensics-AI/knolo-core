import assert from 'node:assert/strict';
import test from 'node:test';
import { getJson, postJson, putBytes } from '../bin/registry/http.mjs';
import { RegistryError, RegistryNetworkError } from '../bin/registry/errors.mjs';
import {
  assertSafeRedirectTarget,
  assertSafeRemoteUrl,
  isLocalOnlyHostname,
  isPrivateOrLocalIp,
} from '../bin/registry/url-safety.mjs';

test('registry http preserves caller header casing while deduplicating case-insensitively across objects, Headers, and tuple arrays', async () => {
  // 1. Plain object headers preserve caller key casing (e.g. Authorization) and replace defaults case-insensitively.
  let authHeaders;
  await getJson('https://hub.example/api/v1/account', {
    headers: {
      Authorization: 'Bearer kno_secret',
      Accept: 'application/vnd.knolo+json',
    },
    fetchImpl: async (_url, init) => {
      authHeaders = init.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  assert.equal(authHeaders.Authorization, 'Bearer kno_secret');
  assert.equal(authHeaders.Accept, 'application/vnd.knolo+json');
  assert.equal(
    Object.keys(authHeaders).filter((k) => k.toLowerCase() === 'accept').length,
    1
  );

  // 2. Headers instances are preserved instead of spreading to empty objects.
  let seenHeaders;
  await getJson('https://hub.example/api/v1/packs', {
    headers: new Headers({
      Authorization: 'Bearer kno_hdr',
      Accept: 'application/vnd.knolo+json',
    }),
    fetchImpl: async (_url, init) => {
      seenHeaders = init.headers;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  assert.equal(seenHeaders.authorization, 'Bearer kno_hdr');
  assert.equal(seenHeaders.accept, 'application/vnd.knolo+json');
  assert.equal(
    Object.keys(seenHeaders).filter((k) => k.toLowerCase() === 'accept').length,
    1
  );

  // 3. Tuple-array HeadersInit values are merged properly rather than indexed as 0, 1, ...
  let tupleHeaders;
  await postJson(
    'https://hub.example/api/v1/packs',
    { a: 1 },
    {
      headers: [
        ['Authorization', 'Bearer kno_tuple'],
        ['Content-Type', 'application/merge-patch+json'],
      ],
      fetchImpl: async (_url, init) => {
        tupleHeaders = init.headers;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    }
  );
  assert.equal(tupleHeaders.Authorization, 'Bearer kno_tuple');
  assert.equal(tupleHeaders['Content-Type'], 'application/merge-patch+json');
  assert.equal(Object.hasOwn(tupleHeaders, '0'), false);
  assert.equal(
    Object.keys(tupleHeaders).filter((k) => k.toLowerCase() === 'content-type')
      .length,
    1
  );

  // 4. Plain object Content-Type replaces default content-type without duplicating.
  let postHeaders;
  await postJson(
    'https://hub.example/api/v1/packs',
    { a: 1 },
    {
      headers: { 'Content-Type': 'application/merge-patch+json' },
      fetchImpl: async (_url, init) => {
        postHeaders = init.headers;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    }
  );
  assert.equal(postHeaders['Content-Type'], 'application/merge-patch+json');
  assert.equal(
    Object.keys(postHeaders).filter((k) => k.toLowerCase() === 'content-type')
      .length,
    1
  );

  // 5. Relative / non-absolute URLs still wrap network errors in RegistryNetworkError.
  await assert.rejects(
    () =>
      getJson('/relative/path', {
        fetchImpl: async () => {
          throw new Error('socket closed');
        },
      }),
    (err) => err instanceof RegistryNetworkError && err.url === '/relative/path'
  );
  await assert.rejects(
    () =>
      putBytes('/relative/upload', new Uint8Array([1, 2]), {
        fetchImpl: async () => {
          throw new Error('socket closed');
        },
      }),
    (err) =>
      err instanceof RegistryNetworkError && err.url === '/relative/upload'
  );

  // 6. Non-string nested error.message and inherited prototype fields are ignored.
  await assert.rejects(
    () =>
      putBytes('https://blob.example/p.knolo', new Uint8Array([1]), {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              error: { message: { nested: true } },
              message: 'quota exceeded',
            }),
            { status: 403 }
          ),
      }),
    (err) =>
      err instanceof RegistryError &&
      err.message.includes('quota exceeded') &&
      !err.message.includes('[object Object]')
  );

  // 7. Null options fall back to defaults instead of throwing TypeError on destructuring.
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true }), { status: 200 });
  try {
    assert.deepEqual(await getJson('https://hub.example/ping', null), {
      ok: true,
    });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('url safety rejects non-HTTPS and private or local remote targets', () => {
  assert.throws(() => assertSafeRemoteUrl('http://hub.example/api'), /HTTPS/);
  assert.throws(() => assertSafeRemoteUrl('https://127.0.0.1/api'), /private or local/);
  assert.throws(() => assertSafeRemoteUrl('https://localhost/api'), /private or local/);
  assert.throws(() => assertSafeRemoteUrl('https://[::1]/api'), /private or local/);
  assert.throws(
    () => assertSafeRemoteUrl('https://169.254.169.254/latest/meta-data'),
    /private or local/
  );
  assert.equal(assertSafeRemoteUrl('https://hub.example/api').hostname, 'hub.example');
});

test('redirect safety keeps HTTPS and allows a local target only from a local origin', () => {
  assert.throws(
    () => assertSafeRedirectTarget('https://hub.example/a', 'http://hub.example/b'),
    /remain HTTPS/
  );
  assert.throws(
    () => assertSafeRedirectTarget('https://hub.example/a', 'https://127.0.0.1/b'),
    /private or local/
  );
  // A local dev registry keeps working: same-origin local -> local is allowed.
  assert.equal(
    assertSafeRedirectTarget('http://127.0.0.1:8080/a', '/b').hostname,
    '127.0.0.1'
  );
  // Cross-origin private -> private redirects (e.g. local registry to IMDS or
  // another internal host/port) must fail closed.
  assert.throws(
    () =>
      assertSafeRedirectTarget(
        'http://127.0.0.1:3000/a',
        'http://169.254.169.254/latest/meta-data/'
      ),
    /private or local/
  );
  assert.throws(
    () =>
      assertSafeRedirectTarget(
        'http://127.0.0.1:3000/a',
        'http://10.0.0.5:8080/upload'
      ),
    /private or local/
  );
  assert.throws(
    () =>
      assertSafeRedirectTarget(
        'http://127.0.0.1:3000/a',
        'http://127.0.0.1:9000/other'
      ),
    /private or local/
  );
  // Relative redirects resolve against the current URL.
  assert.equal(
    assertSafeRedirectTarget('https://hub.example/a', '/b').href,
    'https://hub.example/b'
  );
  assert.throws(
    () => assertSafeRedirectTarget('https://hub.example/a', 'ftp://hub.example/b'),
    /HTTP or HTTPS/
  );
});

test('private and local address classification covers mapped and multi-label forms', () => {
  assert.equal(isLocalOnlyHostname('sub.localhost'), true);
  assert.equal(isLocalOnlyHostname('example.com'), false);
  assert.equal(isPrivateOrLocalIp('10.0.0.1'), true);
  assert.equal(isPrivateOrLocalIp('8.8.8.8'), false);
  assert.equal(isPrivateOrLocalIp('[::ffff:127.0.0.1]'), true);
  assert.equal(isPrivateOrLocalIp('2001:4860:4860::8888'), false);
});
