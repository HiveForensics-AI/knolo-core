import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { invarianceRoot, KiteError } from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeValidWorld() {
  return {
    asOf: null,
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 10,
      maxRetrievals: 2,
      maxVariants: 2,
    },
    changes: [],
    completeness: { declarations: [] },
    format: 'kite-world-v1',
    obligations: [],
    question: 'Is it invariant?',
    rules: {
      completeness: [],
      conflicts: [],
      format: 'kite-rules-v1',
      oppose: [],
      proposition: 'p',
      require: [],
      support: [],
    },
    semanticRoot: null,
    stateRoot: 'sha256-' + '0'.repeat(64),
  };
}

function makeStrippedExotics() {
  const mk = (factory, proto) => {
    const obj = factory();
    Object.setPrototypeOf(obj, proto);
    Object.assign(obj, makeValidWorld());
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

test('W13-BUG-09: invarianceRoot and invarianceValue wrap thrown revoked/hostile Proxies in KiteError without catch instanceof escape', () => {
  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  const revArr = Proxy.revocable([], {});
  revArr.revoke();
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('PROTO_TRAP');
      },
    }
  );

  // Revoked Proxy at top level and nested array
  assert.throws(
    () => invarianceRoot(revObj.proxy),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () => invarianceValue({ ...makeValidWorld(), obligations: revArr.proxy }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Getter throwing a revoked Proxy or throwing-getPrototypeOf Proxy must NOT escape catch instanceof KiteError
  for (const thrown of [
    revObj.proxy,
    throwingProto,
    Object.create(null),
    Symbol('boom'),
  ]) {
    assert.throws(
      () =>
        invarianceRoot({
          ...makeValidWorld(),
          get bounds() {
            throw thrown;
          },
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
    const throwingLenArr = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') throw thrown;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => invarianceRoot({ ...makeValidWorld(), changes: throwingLenArr }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  // O(1) sparse 10M array & 0 -> -0 mutLen
  const sparse10M = [];
  sparse10M.length = 10_000_000;
  const t0 = performance.now();
  assert.throws(
    () => invarianceValue({ ...makeValidWorld(), changes: sparse10M }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.ok(performance.now() - t0 < 500);

  let lenReads = 0;
  const mutZeroToNegZero = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => invarianceValue({ ...makeValidWorld(), changes: mutZeroToNegZero }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
});

test('W13-BUG-09: invarianceRoot rejects all Node 20/22 stripped exotics with valid world fields, 0 unhandledRejection, and single-read getters', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeStrippedExotics()) {
      assert.throws(
        () => invarianceRoot(exotic),
        (err) =>
          err instanceof KiteError &&
          err.code === 'KITE_GRAPH_INVALID' &&
          err.path === 'world'
      );
    }

    // Single-read descriptor getter prevents double-read TOCTOU
    let qReads = 0;
    const world = makeValidWorld();
    Object.defineProperty(world, 'question', {
      enumerable: true,
      get() {
        qReads += 1;
        return qReads === 1 ? 'hello' : 'tampered';
      },
    });
    const val = invarianceValue(world);
    assert.equal(qReads, 1);
    assert.equal(val.question, 'hello');

    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
