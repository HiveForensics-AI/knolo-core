import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import { runCapsuleConformance, validateCapsuleExpected } from './run.mjs';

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

test('runCapsuleConformance is re-entrant, verifies deterministic round-trip, and returns sorted cases', async () => {
  const first = await runCapsuleConformance();
  const second = await runCapsuleConformance();
  assert.deepEqual(first, second);
  assert.deepEqual(first.cases, [
    'object-root-mismatch',
    'state-root-mismatch',
    'swapped-object-body',
    'valid-capsule',
  ]);
  assert.match(first.stateRoot, /^sha256-[0-9a-f]{64}$/);
});

test('validateCapsuleExpected rejects exotics, revoked Proxies, own __proto__, sparse 10M, mutLen, and duplicate cases', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const bad of [null, undefined, [], 'x', ...makeStrippedExotics()]) {
      assert.throws(() => validateCapsuleExpected(bad), TypeError);
    }
    assert.throws(
      () =>
        validateCapsuleExpected(
          JSON.parse('{"__proto__":{"a":1},"cases":["valid-capsule"]}')
        ),
      /__proto__/
    );
    assert.throws(
      () => validateCapsuleExpected({ cases: [] }),
      /non-empty cases/
    );
    assert.throws(
      () =>
        validateCapsuleExpected({ cases: ['valid-capsule', 'valid-capsule'] }),
      /duplicates/
    );
    assert.throws(
      () => validateCapsuleExpected({ cases: ['   '] }),
      /non-empty string/
    );
    const sparse = new Array(10_000_000);
    const t0 = performance.now();
    assert.throws(
      () => validateCapsuleExpected({ cases: sparse }),
      /exceeds bound|sparse/
    );
    assert.ok(performance.now() - t0 < 200);
    assert.throws(
      () => validateCapsuleExpected({ cases: makeMutLenArray() }),
      /mutated/
    );
    assert.throws(
      () =>
        validateCapsuleExpected(Object.create({ cases: ['valid-capsule'] })),
      TypeError
    );

    let reads = 0;
    const toctou = {
      get cases() {
        reads += 1;
        return reads === 1 ? ['valid-capsule'] : ['poisoned'];
      },
    };
    const snapped = validateCapsuleExpected(toctou);
    assert.equal(reads, 1);
    assert.deepEqual(snapped, ['valid-capsule']);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
