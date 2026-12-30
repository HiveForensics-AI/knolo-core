import assert from 'node:assert/strict';
import test from 'node:test';
import { registryApiUrl, resolveRegistryUrl } from '../bin/registry/config.mjs';

test('registryApiUrl rejects mixed percent-encoded traversal segments and encoded separators', () => {
  for (const badSegment of [
    '.%2e',
    '%2e.',
    '.%2E',
    '%2E.',
    '%252e%252e',
    '.%252e',
    'a%2fb',
    'a%2Fb',
    'a%5cb',
    'a%5Cb',
    'a%3fb',
    'a%23b',
    'a%00b',
    'a%0ab',
    'a%7fb',
  ]) {
    assert.throws(
      () => registryApiUrl('https://hub.example.test', ['packs', badSegment]),
      /path segment is invalid/,
      `expected segment ${badSegment} to be rejected`
    );
  }

  assert.equal(
    registryApiUrl('https://hub.example.test', [
      'packs',
      'acme',
      'refund-policy-v1.2.3',
    ]).toString(),
    'https://hub.example.test/api/v1/packs/acme/refund-policy-v1.2.3'
  );
});

test('registry config handles revoked Proxies and null options cleanly without unhandled Proxy TypeErrors', () => {
  const { proxy: revokedArray, revoke: revokeArray } = Proxy.revocable(
    ['packs'],
    {}
  );
  revokeArray();
  assert.throws(
    () => registryApiUrl('https://hub.example.test', revokedArray),
    /must be a non-empty array/
  );

  const { proxy: revokedParams, revoke: revokeParams } = Proxy.revocable(
    { q: 'test' },
    {}
  );
  revokeParams();
  assert.throws(
    () => registryApiUrl('https://hub.example.test', ['packs'], revokedParams),
    /searchParams must be a plain object/
  );

  const { proxy: revokedOptions, revoke: revokeOptions } = Proxy.revocable(
    {},
    {}
  );
  revokeOptions();
  assert.throws(
    () => resolveRegistryUrl(revokedOptions),
    /options must be a plain object/
  );

  const { proxy: revokedEnv, revoke: revokeEnv } = Proxy.revocable({}, {});
  revokeEnv();
  assert.equal(
    resolveRegistryUrl({ env: revokedEnv }),
    'https://hub.knolo.dev'
  );

  // resolveRegistryUrl(null) does not throw a destructuring TypeError.
  const prevHub = process.env.KNOLO_HUB_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevKnoloEnv = process.env.KNOLO_ENV;
  try {
    delete process.env.KNOLO_HUB_URL;
    delete process.env.NODE_ENV;
    delete process.env.KNOLO_ENV;
    assert.equal(resolveRegistryUrl(null), 'https://hub.knolo.dev');
    process.env.KNOLO_HUB_URL = 'https://env-default.example.test/';
    assert.equal(
      resolveRegistryUrl({ env: undefined }),
      'https://env-default.example.test'
    );
  } finally {
    if (prevHub !== undefined) process.env.KNOLO_HUB_URL = prevHub;
    if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
    if (prevKnoloEnv !== undefined) process.env.KNOLO_ENV = prevKnoloEnv;
  }
});

test('registry config rejects prototype-stripped exotic built-ins and oversized segment arrays', () => {
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  assert.throws(
    () => resolveRegistryUrl(strippedDate),
    /options must be a plain object/
  );
  assert.throws(
    () => registryApiUrl('https://hub.example.test', ['packs'], strippedDate),
    /searchParams must be a plain object/
  );
  const hostileHuge = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 10_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => registryApiUrl('https://hub.example.test', hostileHuge),
    /must be a non-empty array/
  );
});
