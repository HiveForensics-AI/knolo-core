import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectRegistryList,
  describeRegistryListPages,
} from '../bin/registry/pages.mjs';

function okJson(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify(body),
  };
}

test('collectRegistryList requires plain record searchParams instead of silently dropping built-in entries', async () => {
  let fetchCalls = 0;
  const fetchImpl = async (url) => {
    fetchCalls += 1;
    return okJson({ packs: [{ url: String(url) }] });
  };
  const base = {
    registry: 'https://hub.example.test',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl,
  };

  for (const badSearchParams of [
    new URLSearchParams({ q: 'refund' }),
    new Map([['q', 'refund']]),
    new Set(['refund']),
    new Date(),
    /refund/,
    Object.create({ q: 'inherited' }),
  ]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, searchParams: badSearchParams }),
      /searchParams must be an object/
    );
  }
  assert.equal(fetchCalls, 0);

  // Plain objects and null-prototype records are accepted and preserve filters.
  const nullProtoParams = Object.create(null);
  nullProtoParams.q = 'refund';
  const res = await collectRegistryList({
    ...base,
    searchParams: nullProtoParams,
  });
  assert.equal(fetchCalls, 1);
  assert.equal(new URL(res.url).searchParams.get('q'), 'refund');
});

test('describeRegistryListPages and collectRegistryList apply consistent path-segment and encoded-dot guards', async () => {
  const invalidSegments = [
    '.',
    '..',
    '%2e',
    '%2E',
    '%2e%2e',
    '%2E%2E',
    '.%2e',
    '%2e.',
    'packs/extra',
    'packs\\extra',
    'packs?a=1',
    'packs#frag',
    'packs\u0007',
    'packs\u007f',
  ];

  for (const seg of invalidSegments) {
    assert.throws(
      () => describeRegistryListPages(seg),
      /non-empty string/,
      `describeRegistryListPages should reject ${JSON.stringify(seg)}`
    );
    await assert.rejects(
      () =>
        collectRegistryList({
          registry: 'https://hub.example.test',
          segments: [seg],
          itemKey: 'packs',
          fetchImpl: async () => okJson({ packs: [] }),
        }),
      /path segment is invalid/,
      `collectRegistryList should reject ${JSON.stringify(seg)}`
    );
  }

  assert.match(describeRegistryListPages('packs'), /GET \/api\/v1\/packs/);
});

test('collectRegistryList rejects segment length mutation, whitespace-only invalidMessage, and non-function fetchImpl', async () => {
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return okJson({ packs: [] });
  };
  const base = {
    registry: 'https://hub.example.test',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl,
  };

  // Mid-iteration length mutation on segments array is rejected.
  const growingSegments = ['packs'];
  Object.defineProperty(growingSegments, 0, {
    enumerable: true,
    get() {
      growingSegments.push('extra');
      return 'packs';
    },
  });
  await assert.rejects(
    () => collectRegistryList({ ...base, segments: growingSegments }),
    /must not change length/
  );

  // Whitespace-only invalidMessage is rejected.
  for (const blank of ['   ', '\t\n']) {
    await assert.rejects(
      () => collectRegistryList({ ...base, invalidMessage: blank }),
      /invalidMessage must be a non-empty string/
    );
  }

  // Non-function fetchImpl is rejected fail-fast.
  for (const badFetch of [null, 'fetch', 42, {}]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, fetchImpl: badFetch }),
      /fetchImpl must be a function/
    );
  }

  assert.equal(fetchCalls, 0);
});

test('collectRegistryList rejects prototype-stripped built-ins and revoked or throwing proxies in searchParams', async () => {
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return okJson({ packs: [] });
  };
  const base = {
    registry: 'https://hub.example.test',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl,
  };

  const strippedNullError = Object.setPrototypeOf(new Error('boom'), null);
  const strippedObjProtoError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const spoofedTagError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedTagError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const strippedMap = Object.setPrototypeOf(new Map([['q', 'refund']]), null);
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(), null);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedFinalizationRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const { proxy: revokedProxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const throwingProtoProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto trap');
      },
    }
  );

  for (const badSearchParams of [
    strippedNullError,
    strippedObjProtoError,
    spoofedTagError,
    strippedMap,
    strippedDate,
    strippedPromise,
    strippedWeakRef,
    strippedFinalizationRegistry,
    revokedProxy,
    throwingProtoProxy,
  ]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, searchParams: badSearchParams }),
      /Registry list searchParams must be an object\./
    );
  }

  await assert.rejects(
    () => collectRegistryList(revokedProxy),
    /Registry list options must be an object\./
  );

  assert.equal(fetchCalls, 0);
});
