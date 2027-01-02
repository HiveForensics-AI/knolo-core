import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  CompositionError,
  evaluateComposedKar,
  karCompositionBinder,
  openComposedSession,
  queryComposedSession,
} from '../dist/composition/index.js';

function makeShrunkOobUint8Array() {
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const view = new Uint8Array(rab, 4, 8);
  rab.resize(2);
  return view;
}

function makeDetachedUint8Array() {
  const ab = new ArrayBuffer(8);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  return view;
}

test('W12-BUG-04: karCompositionBinder and openComposedSession reject shrunk OOB resizable and detached Uint8Array views', () => {
  const shrunk = makeShrunkOobUint8Array();
  const detached = makeDetachedUint8Array();

  for (const bad of [shrunk, detached]) {
    assert.throws(
      () => karCompositionBinder(bad, bad),
      (err) =>
        err instanceof CompositionError &&
        err.code === 'COMPOSITION_KAR_UNBOUND' &&
        /non-detached Uint8Array/.test(err.message)
    );
    assert.throws(
      () => openComposedSession({}, { hostBytes: bad }),
      (err) =>
        err instanceof CompositionError &&
        err.code === 'COMPOSITION_INVALID' &&
        /hostBytes must be a non-detached Uint8Array/.test(err.message)
    );
  }
});

test('W12-BUG-04: composition session APIs reject revoked Proxies, sparse/mutating rawMembers, and stripped exotics cleanly', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable({}, {});
    rev.revoke();

    assert.throws(
      () => openComposedSession({}, rev.proxy),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );
    assert.throws(
      () => queryComposedSession(rev.proxy, { eql: 'find "x"' }),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );
    assert.throws(
      () =>
        evaluateComposedKar(rev.proxy, {
          alias: 'k',
          proposition: 'p',
          plan: {},
        }),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );

    // Sparse [10_000_000] and holey rawMembers rejected in O(1) in both queryComposedSession and evaluateComposedKar.
    const sparseBig = new Array(10_000_000);
    const sparseHole = [,];
    for (const badMembers of [sparseBig, sparseHole]) {
      const fakeSession = {
        compositionRoot: `sha256-${'ab'.repeat(32)}`,
        record: { members: badMembers },
        material: Object.create(null),
      };
      const t0 = performance.now();
      assert.throws(
        () => queryComposedSession(fakeSession, { eql: 'find "x"' }),
        (err) =>
          err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
      );
      assert.throws(
        () =>
          evaluateComposedKar(fakeSession, {
            alias: 'k',
            proposition: 'p',
            plan: {},
          }),
        (err) =>
          err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
      );
      assert.ok(performance.now() - t0 < 200);
    }

    // Mutating length 0 -> -0 on rawMembers rejected via Object.is.
    let lenReads = 0;
    const mutMembers = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const mutSession = {
      compositionRoot: `sha256-${'ab'.repeat(32)}`,
      record: { members: mutMembers },
      material: Object.create(null),
    };
    assert.throws(
      () =>
        evaluateComposedKar(mutSession, {
          alias: 'k',
          proposition: 'p',
          plan: {},
        }),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );

    // Stripped exotic built-ins (Node 22 and simulated Node 20 without getBuiltinModule).
    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);
    const exotics = [
      strip(new Error('e')),
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
      strip([][Symbol.iterator]()),
      strip(''[Symbol.iterator]()),
      strip(''.matchAll(/a/g)),
      strip(new Map()[Symbol.iterator]()),
      strip(new Set()[Symbol.iterator]()),
      strip((function* () {})()),
      ...(typeof process.getBuiltinModule === 'function'
        ? [strip((async function* () {})())]
        : []),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(rejPromise),
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new DOMException('boom')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new EventTarget()),
      strip(new Event('x')),
      Object.setPrototypeOf(new Event('x'), Object.prototype),
      strip(new ReadableStream()),
      Object.setPrototypeOf(new ReadableStream(), Object.prototype),
      strip(new WritableStream()),
      strip(new TransformStream()),
      strip(new Intl.DateTimeFormat()),
      Object.setPrototypeOf(new Intl.DateTimeFormat(), Object.prototype),
      strip(new Intl.NumberFormat()),
      strip(new Intl.Locale('en')),
    ];
    for (const bad of exotics) {
      assert.throws(
        () => openComposedSession({}, bad),
        (err) =>
          err instanceof CompositionError &&
          err.code === 'COMPOSITION_INVALID' &&
          /material options must be an object/.test(err.message)
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('W12-BUG-04: catch blocks preserve COMPOSITION_POLICY_INVALID and survive Object.create(null), Error(""), NUL messages, and revoked Proxy throws', () => {
  const img = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('valve inspection ok'),
        meta: {},
      },
    ],
  });
  const baseSession = {
    compositionRoot: `sha256-${'cd'.repeat(32)}`,
    record: {
      members: [{ alias: 'img1', kind: 'v5-image' }],
    },
    material: {
      img1: { bytes: img.bytes },
    },
  };

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const hostileThrows = [
    Object.create(null),
    new Error(''),
    new Error('   '),
    new Error('bad\0msg'),
    Symbol('sym'),
    rev.proxy,
  ];

  for (const thrown of hostileThrows) {
    const hostilePolicy = new Proxy(
      {},
      {
        ownKeys() {
          throw thrown;
        },
        get(target, prop, receiver) {
          if (prop === Symbol.toStringTag) return undefined;
          throw thrown;
        },
      }
    );
    assert.throws(
      () =>
        queryComposedSession(baseSession, {
          eql: 'FROM objects LIMIT 5',
          principal: 'alice',
          policy: hostilePolicy,
          requirePolicy: true,
        }),
      (err) =>
        err instanceof CompositionError &&
        err.code === 'COMPOSITION_POLICY_INVALID' &&
        typeof err.message === 'string' &&
        err.message.trim().length > 0 &&
        !err.message.includes('\0')
    );
  }
});
