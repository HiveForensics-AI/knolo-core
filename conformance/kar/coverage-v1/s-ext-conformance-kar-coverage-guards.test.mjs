import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertCoverageVectors,
  runKarCoverageConformance,
  validateCoverageExpected,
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

test('runKarCoverageConformance verifies all 12 coverage vectors against expected.json', () => {
  const { accepted, payload } = runKarCoverageConformance({ accept: false });
  assert.equal(accepted, false);
  assert.equal(payload.vectors.length, 12);
  assert.throws(() => runKarCoverageConformance(null), TypeError);
  assert.throws(() => runKarCoverageConformance({ accept: 1 }), TypeError);
});

test('validateCoverageExpected and assertCoverageVectors fail closed on exotics, revoked Proxies, sparse 10M, mutLen, and passing tamper vectors', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const bad of [null, undefined, [], ...makeStrippedExotics()]) {
      assert.throws(() => validateCoverageExpected(bad), TypeError);
    }
    assert.throws(
      () => validateCoverageExpected({ format: 'bad', vectors: [] }),
      /unexpected coverage conformance format/
    );
    assert.throws(
      () =>
        validateCoverageExpected({
          format: 'kar-coverage-conformance-v1',
          vectors: [],
        }),
      /non-empty vectors/
    );
    assert.throws(
      () =>
        validateCoverageExpected(
          JSON.parse(
            '{"format":"kar-coverage-conformance-v1","__proto__":{"a":1},"vectors":[{"id":"balanced-met"}]}'
          )
        ),
      /__proto__/
    );
    assert.throws(
      () =>
        validateCoverageExpected({
          format: 'kar-coverage-conformance-v1',
          vectors: [{ id: 'balanced-met' }, { id: 'balanced-met' }],
        }),
      /duplicate coverage vector id/
    );
    assert.throws(
      () =>
        validateCoverageExpected({
          format: 'kar-coverage-conformance-v1',
          vectors: [{ id: 'balanced-met' }],
        }),
      /missing required coverage vector id/
    );
    const sparse = new Array(10_000_000);
    const t0 = performance.now();
    assert.throws(
      () =>
        validateCoverageExpected({
          format: 'kar-coverage-conformance-v1',
          vectors: sparse,
        }),
      /exceeds bound|sparse/
    );
    assert.ok(performance.now() - t0 < 200);
    assert.throws(
      () =>
        validateCoverageExpected({
          format: 'kar-coverage-conformance-v1',
          vectors: makeMutLenArray(),
        }),
      /mutated/
    );
    assert.throws(
      () => assertCoverageVectors(makeMutLenArray()),
      /expected 12/
    );

    const valid = runKarCoverageConformance({ accept: false }).payload.vectors;
    const tampered = valid.map((v) =>
      v.id === 'kar-root-tamper' ? { ...v, verifyOk: true } : v
    );
    assert.throws(
      () => assertCoverageVectors(tampered),
      /kar-root-tamper did not fail closed/
    );

    let reads = 0;
    const toctou = {
      format: 'kar-coverage-conformance-v1',
      get vectors() {
        reads += 1;
        return reads === 1
          ? valid
          : [{ id: 'poison', bad: -0, dt: new Date() }];
      },
    };
    const snapped = validateCoverageExpected(toctou);
    assert.equal(reads, 1);
    assert.notEqual(snapped, toctou);
    assert.equal(snapped.vectors.length, 12);
    assert.equal(snapped.vectors[0].id, valid[0].id);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
