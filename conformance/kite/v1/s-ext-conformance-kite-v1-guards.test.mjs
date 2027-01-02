import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import { runKiteConformance, validateKiteExpected } from './run.mjs';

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

test('runKiteConformance verifies all 5 KITE vectors including warranted tamper check', async () => {
  const { accepted, actual } = await runKiteConformance({ accept: false });
  assert.equal(accepted, false);
  assert.equal(actual.cases.length, 5);
  await assert.rejects(() => runKiteConformance(null), TypeError);
  await assert.rejects(() => runKiteConformance({ accept: 'no' }), TypeError);
});

test('validateKiteExpected rejects exotics, revoked Proxies, own __proto__, sparse 10M, mutLen, bad format, and missing/duplicate cases', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const bad of [null, undefined, [], ...makeStrippedExotics()]) {
      assert.throws(() => validateKiteExpected(bad), TypeError);
    }
    assert.throws(
      () => validateKiteExpected({ format: 'bad', cases: [] }),
      /unexpected kite conformance format/
    );
    assert.throws(
      () => validateKiteExpected({ format: 'kite-conformance-v1', cases: [] }),
      /non-empty cases/
    );
    assert.throws(
      () =>
        validateKiteExpected(
          JSON.parse(
            '{"format":"kite-conformance-v1","__proto__":{"a":1},"cases":[{"id":"undetermined"}]}'
          )
        ),
      /__proto__/
    );
    assert.throws(
      () =>
        validateKiteExpected({
          format: 'kite-conformance-v1',
          cases: [{ id: 'undetermined' }, { id: 'undetermined' }],
        }),
      /duplicate kite case id/
    );
    assert.throws(
      () =>
        validateKiteExpected({
          format: 'kite-conformance-v1',
          cases: [{ id: 'undetermined' }],
        }),
      /missing required kite case id/
    );
    const sparse = new Array(10_000_000);
    const t0 = performance.now();
    assert.throws(
      () =>
        validateKiteExpected({ format: 'kite-conformance-v1', cases: sparse }),
      /exceeds bound|sparse/
    );
    assert.ok(performance.now() - t0 < 200);
    assert.throws(
      () =>
        validateKiteExpected({
          format: 'kite-conformance-v1',
          cases: makeMutLenArray(),
        }),
      /mutated/
    );

    const validCases = (await runKiteConformance({ accept: false })).actual
      .cases;
    let reads = 0;
    const toctou = {
      format: 'kite-conformance-v1',
      get cases() {
        reads += 1;
        return reads === 1
          ? validCases
          : [{ id: 'poison', bad: -0, dt: new Date() }];
      },
    };
    const snapped = validateKiteExpected(toctou);
    assert.equal(reads, 1);
    assert.notEqual(snapped, toctou);
    assert.equal(snapped.cases.length, 5);
    assert.equal(snapped.cases[0].id, validCases[0].id);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
