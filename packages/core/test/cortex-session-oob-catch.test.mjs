import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CortexError, createCortexSession } from '../dist/cortex/index.js';
import { createKnowledgeImageV5 } from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'w12-bug-05',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract clause alpha.'),
        meta: { source: 'doc.txt' },
      },
    ],
  });
}

test('W12-BUG-05: createCortexSession rejects shrunk OOB ResizableArrayBuffer Uint8Array graph bytes', async () => {
  const image = makeImage();
  const rab = new ArrayBuffer(64, { maxByteLength: 128 });
  const view = new Uint8Array(rab, 16, 16);
  rab.resize(8);

  await assert.rejects(
    () => createCortexSession({ image: image.bytes, graph: view }),
    (err) => {
      assert.ok(err instanceof CortexError);
      assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
      assert.equal(err.path, 'graph');
      assert.match(err.message, /non-detached Uint8Array/);
      return true;
    }
  );
});

test('W12-BUG-05: catch blocks wrap empty-message Errors, revoked Proxies, null-proto throws, and single-read input.graph/plan', async () => {
  const image = makeImage();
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
  const hostileThrows = [
    new Error(''),
    new Error('   '),
    rev.proxy,
    throwingProto,
    Object.create(null),
    Symbol('boom'),
  ];

  for (const thrown of hostileThrows) {
    const graphInput = { image: image.bytes };
    Object.defineProperty(graphInput, 'graph', {
      enumerable: true,
      get() {
        throw thrown;
      },
    });
    await assert.rejects(
      () => createCortexSession(graphInput),
      (err) => {
        assert.ok(
          err instanceof CortexError,
          `expected CortexError, got ${err?.constructor?.name}: ${err?.message}`
        );
        assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
        assert.equal(err.path, 'graph');
        assert.ok(err.message.trim().length > 0);
        return true;
      }
    );

    const planWithBadGetter = {};
    Object.defineProperty(planWithBadGetter, 'version', {
      enumerable: true,
      get() {
        throw thrown;
      },
    });
    await assert.rejects(
      () =>
        createCortexSession({ image: image.bytes, plan: planWithBadGetter }),
      (err) => {
        assert.ok(
          err instanceof CortexError,
          `expected CortexError, got ${err?.constructor?.name}: ${err?.message}`
        );
        assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
        assert.equal(err.path, 'plan');
        assert.ok(err.message.trim().length > 0);
        return true;
      }
    );
  }

  // Single-read TOCTOU on input.plan
  let planReads = 0;
  const toctouInput = { image: image.bytes };
  Object.defineProperty(toctouInput, 'plan', {
    enumerable: true,
    get() {
      planReads += 1;
      return planReads === 1 ? { version: 1 } : { version: 999 };
    },
  });
  const session = await createCortexSession(toctouInput);
  assert.equal(planReads, 1);
  assert.deepEqual(session.plan, { version: 1 });
});

test('W12-BUG-05: snapshotPlan rejects revoked Proxies without raw V8 leaks, O(1) sparse arrays, 0->-0 mutLen, and stripped exotics', async () => {
  const image = makeImage();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    await assert.rejects(
      () => createCortexSession({ image: image.bytes, plan: rev.proxy }),
      (err) => {
        assert.ok(err instanceof CortexError);
        assert.equal(err.code, 'CORTEX_KAR_UNBOUND');
        assert.equal(err.path, 'plan');
        assert.doesNotMatch(err.message, /IsArray|getPrototypeOf|revoked/i);
        return true;
      }
    );

    const sparseBig = [];
    sparseBig.length = 10_000_000;
    const start = performance.now();
    await assert.rejects(
      () =>
        createCortexSession({
          image: image.bytes,
          plan: { version: 1, items: sparseBig },
        }),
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
    await assert.rejects(
      () =>
        createCortexSession({
          image: image.bytes,
          plan: { version: 1, items: mutZero },
        }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );

    const strip = (x) => Object.setPrototypeOf(x, null);
    const rej = (() => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return strip(p);
    })();
    const exotics = [
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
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
      await assert.rejects(
        () => createCortexSession({ image: image.bytes, plan: exotic }),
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
