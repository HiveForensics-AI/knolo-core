import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  CortexError,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/index.js';

function makeStrippedExotics() {
  const mk = (factory, proto) => {
    const obj = factory();
    Object.setPrototypeOf(obj, proto);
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

test('W13-BUG-11: resolveCortexPolicy and validateCortexPolicy fail closed with CortexError on revoked/throwing Proxies and throwing getters', () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const throwOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('BOOM_OWNKEYS');
      },
    }
  );
  const throwRevokedInOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw rev.proxy;
      },
    }
  );
  const throwProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('BOOM_PROTO');
      },
    }
  );
  const throwDesc = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('BOOM_DESC');
      },
    }
  );
  const throwGetter = {
    get maxRounds() {
      throw new Error('BOOM_GET');
    },
  };

  for (const hostile of [
    rev.proxy,
    throwOwnKeys,
    throwRevokedInOwnKeys,
    throwProto,
    throwDesc,
    throwGetter,
  ]) {
    assert.throws(
      () => resolveCortexPolicy(hostile),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
    assert.throws(
      () => validateCortexPolicy(hostile),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }
});

test('W13-BUG-11: policy rejects all Node 20/22 stripped exotics on both null & Object.prototype with 0 unhandledRejection and single-read getters', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeStrippedExotics()) {
      assert.throws(
        () => resolveCortexPolicy(exotic),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
      assert.throws(
        () => validateCortexPolicy(exotic),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    // Single-read descriptor getter prevents TOCTOU double read
    let reads = 0;
    const singleRead = {};
    Object.defineProperty(singleRead, 'maxRounds', {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? 2 : 99;
      },
    });
    const resolved = resolveCortexPolicy(singleRead);
    assert.equal(reads, 1);
    assert.equal(resolved.maxRounds, 2);

    // Stateful Proxy is never cached across calls (Node 22 and Node 20)
    let protoCalls = 0;
    const stateful = new Proxy(
      { maxRounds: 2 },
      {
        getPrototypeOf(target) {
          protoCalls += 1;
          return Reflect.getPrototypeOf(target);
        },
      }
    );
    resolveCortexPolicy(stateful);
    const after1 = protoCalls;
    resolveCortexPolicy(stateful);
    assert.ok(protoCalls > after1);

    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
