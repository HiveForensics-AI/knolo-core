import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack } from '../dist/index.js';
import { CortexError } from '../dist/cortex/errors.js';
import {
  mountCortexImage,
  normalizeCortexQuery,
  retrieveHits,
} from '../dist/cortex/retrieve.js';

function makeExoticSamples(fields) {
  const withFields = (inst, proto) => {
    if (proto !== undefined) Object.setPrototypeOf(inst, proto);
    return Object.assign(inst, fields);
  };
  const makers = [
    ['Error', () => new Error('e')],
    ['Date', () => new Date(0)],
    ['RegExp', () => /abc/],
    ['Map', () => new Map()],
    ['Set', () => new Set()],
    ['WeakMap', () => new WeakMap()],
    ['WeakSet', () => new WeakSet()],
    ['WeakRef', () => new WeakRef({})],
    ['FinalizationRegistry', () => new FinalizationRegistry(() => {})],
    ['ArrayBuffer', () => new ArrayBuffer(4)],
    ['DataView', () => new DataView(new ArrayBuffer(4))],
    ['Uint8Array', () => new Uint8Array(4)],
    ['Promise.resolve', () => Promise.resolve(1)],
    [
      'Promise.reject',
      () => {
        const p = Promise.reject(new Error('r'));
        p.catch(() => {});
        return p;
      },
    ],
    [
      'Arguments',
      () =>
        (function () {
          return arguments;
        })(),
    ],
    ['ArrayIterator', () => [][Symbol.iterator]()],
    ['StringIterator', () => ''[Symbol.iterator]()],
    ['RegExpStringIterator', () => 'a'.matchAll(/a/g)],
    ['MapIterator', () => new Map()[Symbol.iterator]()],
    ['SetIterator', () => new Set()[Symbol.iterator]()],
    ['Generator', () => (function* () {})()],
    ['URL', () => new URL('https://example.invalid')],
    ['URLSearchParams', () => new URLSearchParams('a=1')],
    ['DOMException', () => new DOMException('x')],
    ['AbortController', () => new AbortController()],
    ['AbortSignal', () => new AbortController().signal],
    ['Event', () => new Event('x')],
    ['EventTarget', () => new EventTarget()],
    ['Headers', () => new Headers([['a', '1']])],
    ['FormData', () => new FormData()],
    ['Request', () => new Request('https://example.invalid')],
    ['Response', () => new Response('ok')],
    ['ReadableStream', () => new ReadableStream()],
    ['WritableStream', () => new WritableStream()],
    ['TransformStream', () => new TransformStream()],
    ['Blob', () => new Blob(['x'])],
    ['TextEncoder', () => new TextEncoder()],
    ['TextDecoder', () => new TextDecoder()],
    ['Intl.DateTimeFormat', () => new Intl.DateTimeFormat('en')],
    ['Intl.NumberFormat', () => new Intl.NumberFormat('en')],
    ['Intl.Collator', () => new Intl.Collator('en')],
    ['Intl.PluralRules', () => new Intl.PluralRules('en')],
    ['Intl.RelativeTimeFormat', () => new Intl.RelativeTimeFormat('en')],
    ['Intl.ListFormat', () => new Intl.ListFormat('en')],
    ['Intl.Segmenter', () => new Intl.Segmenter('en')],
    [
      'Intl.DisplayNames',
      () => new Intl.DisplayNames('en', { type: 'language' }),
    ],
    ['Intl.Locale', () => new Intl.Locale('en')],
  ];
  const samples = [];
  for (const [label, make] of makers) {
    samples.push([`stripObj:${label}`, withFields(make(), Object.prototype)]);
    samples.push([`stripNull:${label}`, withFields(make(), null)]);
  }
  const tagSpoofedErr = Object.defineProperty(
    withFields(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  samples.push(['tagSpoofedErr', tagSpoofedErr]);
  return samples;
}

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('mountCortexImage uses intrinsic binary slots, accepts cross-realm Uint8Array/ArrayBuffer, and rejects detached/zero-length-detached/forged buffers', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);

  // Cross-realm Uint8Array with non-zero byteOffset mounts cleanly.
  const crossRealmView = vm.runInNewContext(
    '(src) => { const ab = new ArrayBuffer(src.length + 4); const u8 = new Uint8Array(ab, 2, src.length); u8.set(src); return u8; }'
  )(pack);
  assert.equal(crossRealmView instanceof Uint8Array, false);
  const mountedCross = mountCortexImage(crossRealmView);
  assert.equal(mountedCross.image.kind, 'v4-pack');

  // Cross-realm ArrayBuffer mounts cleanly.
  const crossRealmAb = vm.runInNewContext(
    '(src) => { const ab = new ArrayBuffer(src.length); new Uint8Array(ab).set(src); return ab; }'
  )(pack);
  assert.equal(crossRealmAb instanceof ArrayBuffer, false);
  assert.equal(mountCortexImage(crossRealmAb).image.kind, 'v4-pack');

  // Forged Uint8Array prototype without internal slot is rejected.
  const forged = Object.setPrototypeOf({ length: 4 }, Uint8Array.prototype);
  assert.throws(
    () => mountCortexImage(forged),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );

  // Detached ArrayBuffer, 0-byte detached ArrayBuffer, and detached Uint8Array fail closed.
  const detachedAb = detachArrayBuffer(new ArrayBuffer(16));
  const zeroDetachedAb = detachArrayBuffer(new ArrayBuffer(0));
  const zeroDetachedU8 = new Uint8Array(new ArrayBuffer(0));
  detachArrayBuffer(zeroDetachedU8.buffer);
  const backing = new ArrayBuffer(pack.length);
  const detachedView = new Uint8Array(backing);
  detachedView.set(pack);
  detachArrayBuffer(backing);

  for (const bad of [
    detachedAb,
    zeroDetachedAb,
    zeroDetachedU8,
    detachedView,
  ]) {
    assert.throws(
      () => mountCortexImage(bad),
      (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
    );
  }

  // Hostile Proxy throwing a revoked Proxy must still fail closed with CORTEX_IMAGE_INVALID.
  const revokedErr = Proxy.revocable({}, {});
  revokedErr.revoke();
  const hostileInput = new Proxy(new Uint8Array(4), {
    getPrototypeOf() {
      throw revokedErr.proxy;
    },
  });
  assert.throws(
    () => mountCortexImage(hostileInput),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );
});

test('retrieveHits and normalizeCortexQuery reject all stripped exotic policies, NUL/lone-surrogate queries, invalid/detached queryEmbedding, and sparse/mutating host hits', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const pack = await buildPack([
      { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
    ]);
    const mounted = mountCortexImage(pack);

    for (const badQuery of [
      'hello\u0000world',
      'hello\ud800world',
      'hello\udc00world',
    ]) {
      assert.throws(
        () => normalizeCortexQuery(badQuery),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    const origLimitDesc = Object.getOwnPropertyDescriptor(
      Error,
      'stackTraceLimit'
    );
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: 10,
      writable: false,
      configurable: true,
    });
    try {
      for (const [label, badPolicy] of makeExoticSamples({
        maxCandidatesPerRound: 5,
      })) {
        await assert.rejects(
          () => retrieveHits(mounted, badPolicy, 'notice', undefined),
          (err) =>
            err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID',
          `expected exotic policy rejection for ${label}`
        );
      }
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    // Revoked Proxy policy and mounted image fail cleanly with CortexError.
    const revokedPolicy = Proxy.revocable({ maxCandidatesPerRound: 5 }, {});
    revokedPolicy.revoke();
    await assert.rejects(
      () => retrieveHits(mounted, revokedPolicy.proxy, 'notice', undefined),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
    const revokedMounted = Proxy.revocable(mounted, {});
    revokedMounted.revoke();
    await assert.rejects(
      () =>
        retrieveHits(
          revokedMounted.proxy,
          { maxCandidatesPerRound: 5 },
          'notice',
          undefined
        ),
      (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
    );

    // Stateful Proxy policy must not be cached across calls.
    let flipProto = false;
    const statefulPolicy = new Proxy(
      { maxCandidatesPerRound: 5 },
      {
        getPrototypeOf() {
          return flipProto ? Date.prototype : Object.prototype;
        },
      }
    );
    const okRes = await retrieveHits(
      mounted,
      statefulPolicy,
      'notice',
      undefined
    );
    assert.equal(okRes.receipt.kind, 'v4-receipt');
    flipProto = true;
    await assert.rejects(
      () => retrieveHits(mounted, statefulPolicy, 'notice', undefined),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );

    // Invalid, detached, zero-length detached, and non-finite queryEmbedding rejected.
    const embBacking = new ArrayBuffer(16);
    const detachedEmb = new Float32Array(embBacking);
    detachArrayBuffer(embBacking);
    const zeroEmbBacking = new ArrayBuffer(0);
    const zeroDetachedEmb = new Float32Array(zeroEmbBacking);
    detachArrayBuffer(zeroEmbBacking);

    for (const badEmb of [
      detachedEmb,
      zeroDetachedEmb,
      new Uint8Array(8),
      new Float32Array([1, Number.NaN]),
      new Float32Array([1, Number.POSITIVE_INFINITY]),
      { [Symbol.toStringTag]: 'Float32Array', length: 2 },
    ]) {
      await assert.rejects(
        () =>
          retrieveHits(
            mounted,
            { maxCandidatesPerRound: 5 },
            'notice',
            undefined,
            badEmb
          ),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    // Host retriever huge sparse hits fail in O(1) and mutating hits fail cleanly.
    const hugeSparseHits = [];
    hugeSparseHits[10_000_000] = { id: 'block:0', score: 1 };
    const t0 = Date.now();
    await assert.rejects(
      () =>
        retrieveHits(mounted, { maxCandidatesPerRound: 5 }, 'notice', () => ({
          hits: hugeSparseHits,
        })),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_EVIDENCE_UNBOUND'
    );
    assert.ok(Date.now() - t0 < 500, 'huge sparse host hits must fail in O(1)');

    let seenThis = 'unset';
    const hostRes = await retrieveHits(
      mounted,
      { maxCandidatesPerRound: 5 },
      'notice',
      function () {
        seenThis = this;
        return { hits: [{ id: 'block:0', score: 1 }] };
      }
    );
    assert.equal(seenThis, undefined);
    assert.equal(hostRes.hits.length, 1);

    // Single-read TOCTOU guard on mounted.pack & mounted.v5 and throwing getters on mounted, policy, and host retriever hits.
    let packReads = 0;
    const toctouMountedPack = {
      image: mounted.image,
      bytes: mounted.bytes,
      ids: mounted.ids,
      byId: mounted.byId,
      get pack() {
        packReads += 1;
        return packReads === 1 ? mounted.pack : undefined;
      },
    };
    const packToctouRes = await retrieveHits(
      toctouMountedPack,
      { maxCandidatesPerRound: 5 },
      'notice',
      undefined
    );
    assert.equal(packReads, 1);
    assert.equal(packToctouRes.receipt.kind, 'v4-receipt');

    const throwingMounted = {
      ...mounted,
      get v5() {
        throw new Error('BOOM_MOUNTED_V5');
      },
    };
    await assert.rejects(
      () =>
        retrieveHits(
          throwingMounted,
          { maxCandidatesPerRound: 5 },
          'notice',
          undefined
        ),
      (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
    );

    const throwingPolicy = {};
    Object.defineProperty(throwingPolicy, 'maxCandidatesPerRound', {
      enumerable: true,
      get() {
        throw new Error('BOOM_POL_GETTER');
      },
    });
    await assert.rejects(
      () => retrieveHits(mounted, throwingPolicy, 'notice', undefined),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );

    const throwingAllowPolicy = { maxCandidatesPerRound: 5 };
    Object.defineProperty(throwingAllowPolicy, 'allowSemanticRerank', {
      enumerable: true,
      get() {
        throw new Error('BOOM_SEM_GETTER');
      },
    });
    await assert.rejects(
      () => retrieveHits(mounted, throwingAllowPolicy, 'notice', undefined),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );

    const throwingHitsArr = [{ id: 'block:0', score: 1 }];
    Object.defineProperty(throwingHitsArr, 0, {
      enumerable: true,
      get() {
        throw new Error('BOOM_HIT0_GETTER');
      },
    });
    await assert.rejects(
      () =>
        retrieveHits(mounted, { maxCandidatesPerRound: 5 }, 'notice', () => ({
          hits: throwingHitsArr,
        })),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_EVIDENCE_UNBOUND'
    );

    const throwingHitField = {};
    Object.defineProperty(throwingHitField, 'id', {
      enumerable: true,
      get() {
        throw new Error('BOOM_HIT_ID');
      },
    });
    await assert.rejects(
      () =>
        retrieveHits(mounted, { maxCandidatesPerRound: 5 }, 'notice', () => ({
          hits: [throwingHitField],
        })),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_EVIDENCE_UNBOUND'
    );

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
