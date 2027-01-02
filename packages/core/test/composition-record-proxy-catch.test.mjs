import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  CompositionError,
  compositionFileSetRoot,
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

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

test('W13-BUG-08: requireDenseArray fails closed with CompositionError on revoked Proxies, sparse 10M arrays, and 0->-0 mutLen', () => {
  const revArr = Proxy.revocable([], {});
  revArr.revoke();

  assert.throws(
    () =>
      createCompositionRecord({
        members: revArr.proxy,
        policy: { default: 'allow' },
      }),
    (err) =>
      err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  assert.throws(
    () => compositionFileSetRoot(revArr.proxy),
    (err) =>
      err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );

  // O(1) sparse 10M array rejection
  const sparse10M = [];
  sparse10M.length = 10_000_000;
  const t0 = performance.now();
  assert.throws(
    () => compositionFileSetRoot(sparse10M),
    (err) =>
      err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  assert.ok(performance.now() - t0 < 500);

  // 0 -> -0 length mutation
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
    () => compositionFileSetRoot(mutZeroToNegZero),
    (err) =>
      err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );

  // verifyCompositionRecord fails closed cleanly on revoked Proxy input
  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  assert.deepEqual(verifyCompositionRecord(revObj.proxy), {
    ok: false,
    code: 'COMPOSITION_INVALID',
  });
});

test('W13-BUG-08: bindKar catch block wraps hostile throws (revoked Proxy, empty/NUL Error, null-proto, Symbol) and snapshotBytes rejects shrunk OOB RAB views', () => {
  const image = createKnowledgeImageV5({
    actor: 'base',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello world'),
        meta: { source: 'a.md' },
      },
    ],
  });
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('PROTO_BOOM');
      },
    }
  );

  // Hostile throws inside karBinder must convert cleanly to CompositionError('COMPOSITION_KAR_UNBOUND')
  for (const thrown of [
    rev.proxy,
    throwingProto,
    new Error(''),
    new Error('   '),
    new Error('bad\0nul'),
    Object.create(null),
    Symbol('boom'),
  ]) {
    assert.throws(
      () =>
        createCompositionRecord({
          members: [
            {
              alias: 'base',
              kind: 'v5-image',
              bytes: image.bytes,
              knowledgeRoot: 'sha256-' + '1'.repeat(64),
            },
            {
              alias: 'kar',
              kind: 'kar-sidecar',
              bindsTo: 'base',
              bytes: new Uint8Array([1, 2, 3]),
            },
          ],
          karBinder() {
            throw thrown;
          },
        }),
      (err) =>
        err instanceof CompositionError &&
        err.code === 'COMPOSITION_KAR_UNBOUND' &&
        err.message.trim().length > 0 &&
        !err.message.includes('\0')
    );
  }

  // Shrunk out-of-bounds ResizableArrayBuffer Uint8Array view must be rejected as COMPOSITION_INVALID
  const rab = new ArrayBuffer(64, { maxByteLength: 128 });
  const view = new Uint8Array(rab, 32, 16);
  rab.resize(8);
  assert.throws(
    () =>
      createCompositionRecord({
        members: [{ alias: 'base', kind: 'v5-image', bytes: view }],
      }),
    (err) =>
      err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
});

test('W13-BUG-08: createCompositionRecord rejects all Node 20/22 stripped exotics with 0 unhandledRejection', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const exotic of makeStrippedExotics()) {
      assert.throws(
        () => createCompositionRecord(exotic),
        (err) =>
          err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
      );
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
