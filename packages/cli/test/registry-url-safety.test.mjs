import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  isConfiguredPrivateHost,
  isGlobalAddress,
  resolvePinnedAddress,
  resolveRegistryFetch,
  safeRegistryFetch,
} from '../bin/registry/url-safety.mjs';

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

test('global address checks reject loopback, private, and documentation ranges', () => {
  for (const address of [
    '127.0.0.1',
    '10.0.0.8',
    '192.168.1.9',
    '172.16.0.4',
    '169.254.169.254',
    '100.64.0.1',
    '192.0.2.1',
    '::1',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isGlobalAddress(address), false, address);
  }
  assert.equal(isGlobalAddress('1.1.1.1'), true);
  assert.equal(isGlobalAddress('8.8.8.8'), true);
  assert.equal(isConfiguredPrivateHost('127.0.0.1'), true);
  assert.equal(isConfiguredPrivateHost('localhost'), true);
  assert.equal(isConfiguredPrivateHost('hub.knolo.dev'), false);
});

test('injected fetch implementations stay in use for unit tests', async () => {
  const injected = async () => new Response('{}', { status: 200 });
  assert.equal(resolveRegistryFetch(injected), injected);
  assert.equal(resolveRegistryFetch(globalThis.fetch), safeRegistryFetch);
  const original = globalThis.fetch;
  const patched = async () => new Response('{}', { status: 200 });
  globalThis.fetch = patched;
  try {
    assert.equal(resolveRegistryFetch(), patched);
  } finally {
    globalThis.fetch = original;
  }
});

test('a configured loopback registry can be reached', async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const origin = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await safeRegistryFetch(`${origin}/api/v1/packs`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.url, `${origin}/api/v1/packs`);
});

test('a public hostname that resolves to a private address is rejected', async () => {
  await assert.rejects(
    () =>
      safeRegistryFetch(
        'http://public.example/api/v1/packs',
        {},
        {
          lookup: async () => [{ address: '10.0.0.8', family: 4 }],
        }
      ),
    /non-global address 10\.0\.0\.8/
  );
});

test('a redirect from a public host onto a private address is rejected', async () => {
  await assert.rejects(
    () =>
      resolvePinnedAddress(new URL('http://127.0.0.1/secret'), {
        allowPrivate: false,
        lookup: async () => [{ address: '127.0.0.1', family: 4 }],
      }),
    /non-global address 127\.0\.0\.1/
  );
  await assert.rejects(
    () =>
      resolvePinnedAddress(new URL('http://internal.example/secret'), {
        allowPrivate: false,
        lookup: async () => [{ address: '192.168.0.20', family: 4 }],
      }),
    /non-global address 192\.168\.0\.20/
  );
});

test('bodyless 204, 205, and 304 responses do not crash the transport', async (t) => {
  for (const status of [204, 205, 304]) {
    const server = createServer((_req, res) => {
      res.writeHead(status);
      res.end();
    });
    const origin = await listen(server);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const response = await safeRegistryFetch(`${origin}/empty`);
    assert.equal(response.status, status);
    assert.equal(response.body, null);
  }
});

test('a configured loopback registry follows a same-policy redirect', async (t) => {
  const destination = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ redirected: true }));
  });
  const destOrigin = await listen(destination);
  t.after(() => new Promise((resolve) => destination.close(resolve)));
  const source = createServer((_req, res) => {
    res.writeHead(302, { location: `${destOrigin}/next` });
    res.end();
  });
  const sourceOrigin = await listen(source);
  t.after(() => new Promise((resolve) => source.close(resolve)));
  const response = await safeRegistryFetch(`${sourceOrigin}/start`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { redirected: true });
  assert.equal(response.url, `${destOrigin}/next`);
});

test('cross-origin redirects drop Authorization and Cookie', async (t) => {
  const seen = [];
  const destination = createServer((req, res) => {
    seen.push({
      authorization: req.headers.authorization,
      cookie: req.headers.cookie,
    });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const destOrigin = await listen(destination);
  t.after(() => new Promise((resolve) => destination.close(resolve)));
  const source = createServer((_req, res) => {
    res.writeHead(302, { location: `${destOrigin}/next` });
    res.end();
  });
  const sourceOrigin = await listen(source);
  t.after(() => new Promise((resolve) => source.close(resolve)));
  const response = await safeRegistryFetch(`${sourceOrigin}/start`, {
    headers: {
      authorization: 'Bearer kno_secret',
      cookie: 'session=abc',
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(seen, [{ authorization: undefined, cookie: undefined }]);
});
