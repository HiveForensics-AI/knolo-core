import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CortexError } from '../dist/cortex/errors.js';
import { evaluateCortexKar, planDigestOf } from '../dist/cortex/kar.js';

test('W12-BUG-07: evaluateCortexKar wraps empty-message Error, revoked Proxy, throwing-proto Proxy, null-proto, and Symbol throws in CortexError', () => {
  const plan = { version: 1 };
  const planDigest = planDigestOf(plan);
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('TRAP_PROTO');
      },
    }
  );

  for (const thrown of [
    new Error(''),
    new Error('   '),
    rev.proxy,
    throwingProto,
    Object.create(null),
    Symbol('boom'),
  ]) {
    const hostileKar = {};
    Object.defineProperty(hostileKar, 'projection', {
      enumerable: true,
      get() {
        throw thrown;
      },
    });
    assert.throws(
      () =>
        evaluateCortexKar(
          { kar: hostileKar, plan, planDigest },
          'proposition-1'
        ),
      (err) => {
        assert.ok(
          err instanceof CortexError,
          `expected CortexError, got ${err?.constructor?.name}: ${err?.message}`
        );
        assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
        assert.equal(err.path, 'kar');
        assert.ok(err.message.trim().length > 0);
        return true;
      }
    );
  }
});

test('W12-BUG-07: evaluateCortexKar validates session.kar is a plain object and rejects revoked Proxy / exotic session.kar', () => {
  const plan = { version: 1 };
  const planDigest = planDigestOf(plan);
  const rev = Proxy.revocable({}, {});
  rev.revoke();

  for (const badKar of [
    'not-an-object',
    42,
    [],
    new Date(),
    new Map(),
    rev.proxy,
    Object.setPrototypeOf(new URL('https://example.com'), null),
  ]) {
    assert.throws(
      () =>
        evaluateCortexKar({ kar: badKar, plan, planDigest }, 'proposition-1'),
      (err) => {
        assert.ok(err instanceof CortexError);
        assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
        assert.equal(err.path, 'kar');
        assert.match(err.message, /bound graph and a plan/i);
        return true;
      }
    );
  }
});

test('W12-BUG-07: planDigestOf rejects stripped exotics (Node 20/22), O(1) sparse arrays, and 0->-0 mutLen without Proxy caching', () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const sparseBig = [];
    sparseBig.length = 10_000_000;
    const start = performance.now();
    assert.throws(
      () => planDigestOf({ items: sparseBig }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );
    assert.ok(performance.now() - start < 500);

    let lenReads = 0;
    const mutZero = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => planDigestOf({ items: mutZero }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );

    const strip = (x) => Object.setPrototypeOf(x, null);
    const rej = (() => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return strip(p);
    })();
    const exotics = [
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(() => {})),
      strip(new DOMException('bad')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new EventTarget()),
      strip(new Blob([])),
      strip(new TextEncoder()),
      strip(new TextDecoder()),
      strip(new Event('x')),
      strip(new ReadableStream()),
      strip(new WritableStream()),
      strip(new TransformStream()),
      strip(new Headers()),
      strip(new FormData()),
      strip(new Response('')),
      strip(new Request('https://example.com')),
      strip(new Intl.DateTimeFormat('en-US')),
      strip(new Intl.NumberFormat('en-US')),
      strip(new Intl.Collator('en-US')),
      strip(new Intl.PluralRules('en-US')),
      strip(new Intl.RelativeTimeFormat('en-US')),
      strip(new Intl.ListFormat('en-US')),
      strip(new Intl.Segmenter('en-US')),
      strip(new Intl.DisplayNames(['en'], { type: 'region' })),
      strip(new Intl.Locale('en-US')),
      strip([][Symbol.iterator]()),
      strip(''[Symbol.iterator]()),
      strip(''.matchAll(/a/g)),
      strip(new Map().entries()),
      strip(new Set().values()),
      strip((function* () {})()),
      rej,
      strip(vm.runInNewContext('new WeakRef({})')),
    ];
    for (const exotic of exotics) {
      assert.throws(
        () => planDigestOf(exotic),
        (err) =>
          err instanceof CortexError &&
          err.code === 'CORTEX_KAR_UNBOUND' &&
          err.path === 'plan'
      );
    }
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
