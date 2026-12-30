import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertCompositionVectors,
  runCompositionConformance,
  validateCompositionExpected,
} from './run.mjs';

function makeStrippedExotics() {
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const xrRejected = vm.runInNewContext(
    'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
  );
  const factories = [
    () => new Error('e'),
    () => new TypeError('t'),
    () => new DOMException('d'),
    () => new Date(),
    () => /abc/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new ArrayBuffer(8),
    () => new Uint8Array(4),
    () => new DataView(new ArrayBuffer(8)),
    () => new Boolean(true),
    () => new Number(1),
    () => new String('s'),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new Headers(),
    () => new FormData(),
    () => new Request('https://example.com'),
    () => new Response('ok'),
    () => new EventTarget(),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => (function* () {})(),
    () => (async function* () {})(),
    () => new Intl.Collator('en-US'),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Locale('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
  ];
  const out = [Object.setPrototypeOf(rejected, null), xrRejected];
  for (const make of factories) {
    out.push(Object.setPrototypeOf(make(), null));
    out.push(Object.setPrototypeOf(make(), Object.prototype));
  }
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  out.push(revoked.proxy);
  return out;
}

function makeMutLenArray() {
  let reads = 0;
  return new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

test('runCompositionConformance verifies all 16 composition vectors against expected.json', async () => {
  const result = await runCompositionConformance({ accept: false });
  assert.equal(result.accepted, false);
  assert.equal(result.vectors.length, 16);
  await assert.rejects(() => runCompositionConformance(null), TypeError);
  await assert.rejects(
    () => runCompositionConformance({ accept: 'yes' }),
    TypeError
  );
});

test('validateCompositionExpected and assertCompositionVectors fail closed on exotics, revoked Proxies, sparse 10M, mutLen, and malformed inputs', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const bad of [null, undefined, [], ...makeStrippedExotics()]) {
      assert.throws(() => validateCompositionExpected(bad), TypeError);
    }
    assert.throws(
      () => validateCompositionExpected({ format: 'wrong', vectors: [] }),
      /unexpected composition conformance format/
    );
    assert.throws(
      () =>
        validateCompositionExpected({
          format: 'composition-conformance-v1',
          vectors: [],
        }),
      /non-empty vectors/
    );
    assert.throws(
      () =>
        validateCompositionExpected(
          JSON.parse(
            '{"format":"composition-conformance-v1","__proto__":{"polluted":true},"vectors":[{"id":"two-image"}]}'
          )
        ),
      /__proto__/
    );
    assert.throws(
      () =>
        validateCompositionExpected({
          format: 'composition-conformance-v1',
          vectors: [{ id: 'two-image' }, { id: 'two-image' }],
        }),
      /duplicate vector id/
    );
    assert.throws(
      () =>
        validateCompositionExpected({
          format: 'composition-conformance-v1',
          vectors: [{ id: 'two-image' }],
        }),
      /missing required vector id/
    );
    const sparse = new Array(10_000_000);
    const t0 = performance.now();
    assert.throws(
      () =>
        validateCompositionExpected({
          format: 'composition-conformance-v1',
          vectors: sparse,
        }),
      /exceeds bound|sparse/
    );
    assert.ok(performance.now() - t0 < 200);
    assert.throws(
      () =>
        validateCompositionExpected({
          format: 'composition-conformance-v1',
          vectors: makeMutLenArray(),
        }),
      /mutated/
    );
    assert.throws(() => assertCompositionVectors([]), /expected 16/);
    assert.throws(
      () => assertCompositionVectors(makeMutLenArray()),
      /expected 16/
    );
    const broken = Array.from({ length: 16 }, (_, i) => ({
      id: `fake-${i}`,
      ok: true,
    }));
    assert.throws(
      () => assertCompositionVectors(broken),
      /missing required vector/
    );

    const cleanVectors = (await runCompositionConformance({ accept: false }))
      .vectors;
    let reads = 0;
    const toctou = {
      format: 'composition-conformance-v1',
      get vectors() {
        reads += 1;
        return reads === 1
          ? cleanVectors
          : [{ id: 'poison', bad: Number.NaN, dt: new Date() }];
      },
    };
    const snapped = validateCompositionExpected(toctou);
    assert.equal(reads, 1);
    assert.notEqual(snapped, toctou);
    assert.equal(snapped.vectors.length, 16);
    assert.equal(snapped.vectors[0].id, cleanVectors[0].id);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
