import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { anchorRoot, resolveAnchor } from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/types.js';

function makeStrippedExotics() {
  const mk = (factory, proto) => {
    const obj = factory();
    Object.setPrototypeOf(obj, proto);
    Object.assign(obj, {
      mode: null,
      procedure: null,
      witness: null,
      nodes: [],
    });
    return obj;
  };
  const factories = [
    () => new Error('e'),
    () => vm.runInNewContext('new Error("x")'),
    () => new Date(),
    () => /a/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new ArrayBuffer(4),
    () => new DataView(new ArrayBuffer(4)),
    () => new Uint8Array(4),
    () => new String('a'),
    () => new Number(1),
    () => new Boolean(true),
    () => Object(Symbol('s')),
    () => Object(1n),
    () => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return p;
    },
    () => new WeakRef({}),
    () => vm.runInNewContext('new WeakRef({})'),
    () => new FinalizationRegistry(() => {}),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new DOMException('bad'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response(''),
    () => new Request('https://example.com'),
    () => new Blob([]),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => ''.matchAll(/a/g),
    () => new Map().entries(),
    () => new Set().values(),
    () => (function* () {})(),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.Collator('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.Locale('en-US'),
  ];
  const out = [];
  for (const f of factories) {
    out.push(mk(f, null));
    out.push(mk(f, Object.prototype));
  }
  return out;
}

test('W13-BUG-10: anchorRoot and resolveAnchor fail closed with KarError on revoked/throwing Proxies, sparse 10M arrays, -0 length, and 0->-0 mutLen', () => {
  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  const revArr = Proxy.revocable([], {});
  revArr.revoke();

  assert.throws(
    () => anchorRoot(revObj.proxy),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () =>
      anchorRoot({
        mode: null,
        procedure: null,
        witness: null,
        nodes: revArr.proxy,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () =>
      resolveAnchor('q', new Set(['n1']), {
        mode: 'supplied',
        witness: revArr.proxy,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => resolveAnchor('q', revObj.proxy, { mode: 'supplied', witness: [] }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );

  // O(1) sparse 10M array rejection
  const sparse10M = [];
  sparse10M.length = 10_000_000;
  const t0 = performance.now();
  assert.throws(
    () =>
      anchorRoot({
        mode: null,
        procedure: null,
        witness: null,
        nodes: sparse10M,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.ok(performance.now() - t0 < 500);

  // -0 length and 0 -> -0 length mutation
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      anchorRoot({
        mode: null,
        procedure: null,
        witness: null,
        nodes: negZeroArr,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );

  let lenReads = 0;
  const mutLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      anchorRoot({
        mode: null,
        procedure: null,
        witness: null,
        nodes: mutLenArr,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
});

test('W13-BUG-10: anchorRoot rejects all Node 20/22 stripped exotics with valid own fields, 0 unhandledRejection, and single-read getters', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeStrippedExotics()) {
      assert.throws(
        () => anchorRoot(exotic),
        (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
      );
    }

    // Single-read descriptor getter prevents TOCTOU double-read
    let modeReads = 0;
    const single = { procedure: null, witness: null, nodes: [] };
    Object.defineProperty(single, 'mode', {
      enumerable: true,
      get() {
        modeReads += 1;
        return modeReads === 1 ? null : 'supplied';
      },
    });
    const digestVal = anchorRoot(single);
    assert.equal(modeReads, 1);
    assert.match(digestVal, /^sha256-/);

    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
