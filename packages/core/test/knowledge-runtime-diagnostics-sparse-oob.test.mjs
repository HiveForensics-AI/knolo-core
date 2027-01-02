import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

const NOOP = () => {};

function makeEmptyObjectImage() {
  return createKnowledgeImageV5({
    actor: 'tester',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: new Uint8Array(0), meta: {} }],
  });
}

function makeShrunkOobUint8Array() {
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oob = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  return oob;
}

function stripProto(value, extra = {}) {
  Object.setPrototypeOf(value, null);
  return Object.assign(value, extra);
}

test('snapshotArtifactValue defeats sparse-array pre-allocation DoS, negative/huge Proxy lengths, and 0 -> -0 mutations', () => {
  const img = makeEmptyObjectImage();

  // Negative Proxy length previously threw raw RangeError: Invalid array length from new Array(value.length).
  const negLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -1;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: img.bytes,
        queryHistory: { entries: negLenProxy },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 runtime diagnostics input/i.test(err.message)
  );

  // Huge Proxy length (> 2^32 - 1) must also fail closed without RangeError.
  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 5_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: img.bytes,
        queryHistory: { entries: hugeLenProxy },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 runtime diagnostics input/i.test(err.message)
  );

  // Huge sparse array with index 0 + 50_000_000 must fail in O(populated) time without pre-allocating 50M slots.
  const sparseEntries = [];
  sparseEntries[0] = { id: 'a' };
  sparseEntries[50_000_000] = { id: 'b' };
  const t0 = performance.now();
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: img.bytes,
        queryHistory: { entries: sparseEntries },
      }),
    /Malformed V5 runtime diagnostics input/i
  );
  const sparseMs = performance.now() - t0;
  assert.ok(
    sparseMs < 250,
    `sparse queryHistory.entries took ${sparseMs.toFixed(1)}ms (expected < 250ms)`
  );

  // 0 -> -0 Proxy length mutation fails closed cleanly.
  let lenReads = 0;
  const negZeroLenProxy = new Proxy([], {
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
      inspectKnowledgeRuntimeV5({
        image: img.bytes,
        queryHistory: { entries: negZeroLenProxy },
      }),
    /Malformed V5 runtime diagnostics input/i
  );
});

test('inspectKnowledgeRuntimeV5 rejects shrunk OOB ResizableArrayBuffer Uint8Array views and preserves valid RAB/SAB views', () => {
  const img = makeEmptyObjectImage();
  const baseline = inspectKnowledgeRuntimeV5({ image: img.bytes });
  const oob = makeShrunkOobUint8Array();

  // Shrunk OOB view in binary image input
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: oob }),
    /Malformed V5 runtime diagnostics image/i
  );

  // Shrunk OOB view on a 0-byte V5 object previously returned valid: true
  const forgedImg = {
    ...img,
    objects: [{ ...img.objects[0], bytes: oob }],
  };
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: forgedImg }),
    /Malformed V5 runtime diagnostics image/i
  );

  // Valid non-OOB ResizableArrayBuffer view and SharedArrayBuffer view still succeed.
  const validRab = new ArrayBuffer(img.bytes.byteLength, {
    maxByteLength: img.bytes.byteLength + 16,
  });
  const rabView = new Uint8Array(validRab);
  rabView.set(img.bytes);
  const rabRes = inspectKnowledgeRuntimeV5({ image: rabView });
  assert.equal(rabRes.diagnosticsRoot, baseline.diagnosticsRoot);

  const sab = new SharedArrayBuffer(img.bytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(img.bytes);
  const sabRes = inspectKnowledgeRuntimeV5({ image: sabView });
  assert.equal(sabRes.diagnosticsRoot, baseline.diagnosticsRoot);
});

test('runtime diagnostics rejects revoked Proxies and prototype-stripped exotic built-ins without raw TypeError', () => {
  const img = makeEmptyObjectImage();
  const diag = inspectKnowledgeRuntimeV5({ image: img.bytes });
  const { proxy: revokedObj, revoke: r1 } = Proxy.revocable({}, {});
  const { proxy: revokedArr, revoke: r2 } = Proxy.revocable([], {});
  r1();
  r2();

  assert.throws(
    () => inspectKnowledgeRuntimeV5(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 runtime diagnostics input/i.test(err.message)
  );
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({
        image: img.bytes,
        queryHistory: { entries: revokedArr },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 runtime diagnostics input/i.test(err.message)
  );
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: { ...img, objects: revokedArr } }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /V5 runtime diagnostics image/i.test(err.message)
  );
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image: img.bytes }, revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 runtime diagnostics/i.test(err.message)
  );

  // Exotic prototype-stripped built-ins rejected in both Node 22 and Sim Node 20.
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);
  const exotics = [
    stripProto(new Error('e', { cause: () => {} }), {
      [Symbol.toStringTag]: 'Object',
    }),
    stripProto(new DOMException('dom')),
    stripProto(new WeakRef({})),
    stripProto(new FinalizationRegistry(NOOP)),
    stripProto(rejected),
    stripProto(new URL('https://example.com')),
    stripProto(new URLSearchParams('a=1')),
    stripProto(new AbortController()),
    stripProto(new AbortController().signal),
    stripProto(new Blob(['x'])),
    stripProto(new EventTarget()),
    stripProto(new Event('x')),
    stripProto(new ReadableStream()),
    stripProto(new Intl.DateTimeFormat()),
    stripProto(new Intl.NumberFormat()),
    stripProto(new TextEncoder()),
    stripProto(new TextDecoder()),
    stripProto([1][Symbol.iterator]()),
    stripProto('a'[Symbol.iterator]()),
    stripProto('a'.matchAll(/a/g)),
    stripProto(new Map().entries()),
    stripProto(new Set().values()),
    stripProto((function* () {})()),
    stripProto(vm.runInNewContext('new WeakRef({})')),
  ];
  for (const exotic of exotics) {
    Object.assign(exotic, { image: img.bytes });
    assert.throws(
      () => inspectKnowledgeRuntimeV5(exotic),
      /Malformed V5 runtime diagnostics input/i
    );
  }
  const exoticDiag = stripProto(new Error('diag-err', { cause: () => {} }), {
    ...diag,
    [Symbol.toStringTag]: 'Object',
  });
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image: img.bytes }, exoticDiag),
    /Malformed V5 runtime diagnostics/i
  );

  // Non-writable Error.stackTraceLimit must not break brand probing.
  const origLimitDesc = Object.getOwnPropertyDescriptor(
    Error,
    'stackTraceLimit'
  );
  if (origLimitDesc?.configurable) {
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: origLimitDesc.value,
      writable: false,
      enumerable: origLimitDesc.enumerable,
      configurable: true,
    });
    try {
      assert.equal(inspectKnowledgeRuntimeV5({ image: img.bytes }).valid, true);
      assert.throws(
        () =>
          inspectKnowledgeRuntimeV5(
            stripProto(new TextDecoder(), { image: img.bytes })
          ),
        /Malformed V5 runtime diagnostics input/i
      );
    } finally {
      Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
    }
  }

  // Stateful Proxy must never be cached across calls in Node 22 or Sim Node 20.
  let hasTag = false;
  let symGetCalls = 0;
  const statefulProxy = new Proxy(
    { image: img.bytes },
    {
      has(target, prop) {
        if (prop === Symbol.toStringTag) return hasTag;
        return Reflect.has(target, prop);
      },
      get(target, prop, receiver) {
        if (typeof prop === 'symbol') symGetCalls += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.equal(inspectKnowledgeRuntimeV5(statefulProxy).valid, true);
  const callsAfterFirst = symGetCalls;
  assert.equal(inspectKnowledgeRuntimeV5(statefulProxy).valid, true);
  assert.ok(
    symGetCalls > callsAfterFirst,
    'Proxy must not be cached in WeakSet across calls'
  );
  hasTag = true;
  assert.throws(
    () => inspectKnowledgeRuntimeV5(statefulProxy),
    /Malformed V5 runtime diagnostics input/i
  );
});
