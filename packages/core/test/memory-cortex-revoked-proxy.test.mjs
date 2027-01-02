import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createCortex,
  forget,
  labelMemory,
  linkMemories,
  remember,
} from '../dist/index.js';

test('W12-BUG-14: all 5 memory/cortex exports fail closed with domain errors on revoked Proxies and throwing-getPrototypeOf Proxies', () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const revArr = Proxy.revocable([], {});
  revArr.revoke();
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('TRAP_PROTO');
      },
    }
  );
  const throwingHasOwn = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('TRAP_DESC');
      },
    }
  );

  const base = createCortex({ actor: 'alice', now: () => 100 });
  const r1 = remember(base, { kind: 'fact', text: 'Alpha' });
  const r2 = remember(r1.cortex, { kind: 'fact', text: 'Beta' });

  for (const hostile of [rev.proxy, throwingProto, throwingHasOwn]) {
    assert.throws(
      () => createCortex(hostile),
      (err) =>
        err instanceof Error &&
        /options must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => remember(hostile, { kind: 'fact', text: 'x' }),
      (err) =>
        err instanceof Error &&
        /Cortex must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => forget(hostile, r1.memory.id),
      (err) =>
        err instanceof Error &&
        /Cortex must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => forget(r2.cortex, r1.memory.id, hostile),
      (err) =>
        err instanceof Error &&
        /provenance must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => labelMemory(hostile, r1.memory.id, ['t']),
      (err) =>
        err instanceof Error &&
        /Cortex must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => labelMemory(r2.cortex, r1.memory.id, ['t'], hostile),
      (err) =>
        err instanceof Error &&
        /provenance must be a plain object/i.test(err.message)
    );
    assert.throws(
      () => linkMemories(hostile, r1.memory.id, r2.memory.id, 'supports'),
      (err) =>
        err instanceof Error &&
        /Cortex must be a plain object/i.test(err.message)
    );
    assert.throws(
      () =>
        linkMemories(
          r2.cortex,
          r1.memory.id,
          r2.memory.id,
          'supports',
          hostile
        ),
      (err) =>
        err instanceof Error &&
        /provenance must be a plain object/i.test(err.message)
    );
  }

  assert.throws(
    () => createCortex({ log: { version: 1, ops: revArr.proxy } }),
    (err) => err instanceof Error && /valid MemoryLogV1/i.test(err.message)
  );
});

test('W12-BUG-14: snapshotMemoryLog rejects O(1) sparse 10M arrays, -0 length, 0->-0 mutLen, and throwing ops length/index getters', () => {
  const base = createCortex({ actor: 'alice', now: () => 100 });
  const r1 = remember(base, { kind: 'fact', text: 'Alpha' });

  const sparseBig = [];
  sparseBig.length = 10_000_000;
  const start1 = performance.now();
  assert.throws(
    () => createCortex({ log: { version: 1, ops: sparseBig } }),
    (err) => err instanceof Error && /sparse/i.test(err.message)
  );
  assert.ok(performance.now() - start1 < 500);

  const sparseMid = [];
  sparseMid[0] = r1.op;
  sparseMid[9_999_999] = r1.op;
  const start2 = performance.now();
  assert.throws(
    () => createCortex({ log: { version: 1, ops: sparseMid } }),
    (err) => err instanceof Error && /sparse/i.test(err.message)
  );
  assert.ok(performance.now() - start2 < 500);

  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => createCortex({ log: { version: 1, ops: negZeroLen } }),
    (err) => err instanceof Error && /valid MemoryLogV1/i.test(err.message)
  );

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
    () => createCortex({ log: { version: 1, ops: mutZeroToNegZero } }),
    (err) =>
      err instanceof Error && /mutated during traversal/i.test(err.message)
  );

  const throwingLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('LEN_BOOM');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => createCortex({ log: { version: 1, ops: throwingLen } }),
    (err) => err instanceof Error && /valid MemoryLogV1/i.test(err.message)
  );

  const throwingIdx = new Proxy([r1.op], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('IDX_BOOM');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => createCortex({ log: { version: 1, ops: throwingIdx } }),
    (err) => err instanceof Error && /valid MemoryLogV1/i.test(err.message)
  );
});

test('W12-BUG-14: isPlainRecord rejects Node 20/22 stripped exotics with zero unhandledRejection and ownField reads getters once', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const strip = (x) => Object.setPrototypeOf(x, null);
    const rej = (() => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return strip(p);
    })();
    const exotics = [
      strip(new Error('err')),
      strip(vm.runInNewContext('new Error("xrealm")')),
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
        () => createCortex(exotic),
        /options must be a plain object/i
      );
    }

    // Single-read getter on opts.actor
    let actorReads = 0;
    const opts = {};
    Object.defineProperty(opts, 'actor', {
      enumerable: true,
      get() {
        actorReads += 1;
        return actorReads === 1 ? 'alice' : 'evil';
      },
    });
    const ctx = createCortex(opts);
    assert.equal(actorReads, 1);
    assert.equal(ctx.actor, 'alice');

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
