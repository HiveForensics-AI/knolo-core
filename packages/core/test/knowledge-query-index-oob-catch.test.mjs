import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

const NOOP = () => {};
const EXPECTED_MSG = 'Malformed or tampered V5 knowledge image.';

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

test('V5 query index helpers reject shrunk out-of-bounds ResizableArrayBuffer Uint8Array views', () => {
  const img = makeEmptyObjectImage();
  const validIndex = createKnowledgeQueryIndexV5(img);
  const oob = makeShrunkOobUint8Array();

  // Direct binary input
  for (const fn of [
    () => createKnowledgeQueryIndexV5(oob),
    () => verifyKnowledgeQueryIndexV5(oob, validIndex),
    () => queryIndexFromKnowledgeImageV5(oob),
  ]) {
    assert.throws(
      fn,
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
  }

  // Object bytes on a 0-byte V5 object previously accepted shrunk OOB view (byteLength === 0)
  const forgedImg = {
    ...img,
    objects: [{ ...img.objects[0], bytes: oob }],
  };
  for (const fn of [
    () => createKnowledgeQueryIndexV5(forgedImg),
    () => verifyKnowledgeQueryIndexV5(forgedImg, validIndex),
    () => queryIndexFromKnowledgeImageV5(forgedImg),
  ]) {
    assert.throws(
      fn,
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
  }

  // Valid non-OOB ResizableArrayBuffer view and SharedArrayBuffer view still succeed.
  const validRab = new ArrayBuffer(img.bytes.byteLength, {
    maxByteLength: img.bytes.byteLength + 16,
  });
  const rabView = new Uint8Array(validRab);
  rabView.set(img.bytes);
  assert.equal(
    createKnowledgeQueryIndexV5(rabView).indexRoot,
    validIndex.indexRoot
  );

  const sab = new SharedArrayBuffer(img.bytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(img.bytes);
  assert.equal(
    createKnowledgeQueryIndexV5(sabView).indexRoot,
    validIndex.indexRoot
  );
});

test('asImage catch boundary wraps hostile thrown revoked Proxy, throwing-getPrototypeOf Proxy, and null-proto errors', () => {
  const img = makeEmptyObjectImage();
  const { proxy: revokedErr, revoke } = Proxy.revocable({}, {});
  revoke();

  const throwingProtoErr = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new TypeError('proto trap boom');
      },
    }
  );

  for (const thrown of [
    revokedErr,
    throwingProtoErr,
    Object.create(null),
    new Error(''),
  ]) {
    const hostileObjects = [img.objects[0]];
    Object.defineProperty(hostileObjects, '0', {
      enumerable: true,
      configurable: true,
      get() {
        throw thrown;
      },
    });
    assert.throws(
      () => createKnowledgeQueryIndexV5({ ...img, objects: hostileObjects }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        err.message === EXPECTED_MSG
    );
  }
});

test('V5 query index rejects -0 segment fields, double-read segment TOCTOU, 0 -> -0 length mutations, and exotic brands', () => {
  const img = makeEmptyObjectImage();
  assert.ok(img.segments.length > 0);
  const seg0 = img.segments[0];
  assert.equal(seg0.flags, 0);

  // -0 for zero-valued segment flags must be rejected via Object.is().
  const negZeroSegImg = {
    ...img,
    segments: [{ ...seg0, flags: -0 }, ...img.segments.slice(1)],
  };
  assert.throws(
    () => createKnowledgeQueryIndexV5(negZeroSegImg),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );

  // Single-read segment field getter (no double-read hasOwn + property access).
  let flagsReads = 0;
  const onceSeg = { ...seg0 };
  Object.defineProperty(onceSeg, 'flags', {
    enumerable: true,
    configurable: true,
    get() {
      flagsReads += 1;
      return flagsReads === 1 ? seg0.flags : 999;
    },
  });
  const okRes = createKnowledgeQueryIndexV5({
    ...img,
    segments: [onceSeg, ...img.segments.slice(1)],
  });
  assert.equal(flagsReads, 1);
  assert.ok(okRes.indexRoot.startsWith('sha256-'));

  // 0 -> -0 length mutation on events (empty array on fresh image with 0 events or mutated Proxy).
  if (img.events.length === 0) {
    let lenReads = 0;
    const negZeroLenEvents = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => createKnowledgeQueryIndexV5({ ...img, events: negZeroLenEvents }),
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
  }

  // Prototype-stripped exotic built-ins must be rejected in both Node 22 and Sim Node 20.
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
    Object.assign(exotic, {
      bytes: img.bytes,
      stateRoot: img.stateRoot,
      objects: img.objects,
    });
    assert.throws(
      () => createKnowledgeQueryIndexV5(exotic),
      (err) => err instanceof Error && err.message === EXPECTED_MSG
    );
  }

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
      assert.ok(
        createKnowledgeQueryIndexV5(img).indexRoot.startsWith('sha256-')
      );
      assert.throws(
        () =>
          createKnowledgeQueryIndexV5(
            stripProto(new TextEncoder(), {
              bytes: img.bytes,
              stateRoot: img.stateRoot,
              objects: img.objects,
            })
          ),
        (err) => err instanceof Error && err.message === EXPECTED_MSG
      );
    } finally {
      Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
    }
  }

  // Stateful Proxy must never be cached across calls in Node 22 or Sim Node 20.
  let hasTag = false;
  let symGetCalls = 0;
  const statefulProxy = new Proxy(
    { bytes: img.bytes, stateRoot: img.stateRoot, objects: img.objects },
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
  assert.ok(
    createKnowledgeQueryIndexV5(statefulProxy).indexRoot.startsWith('sha256-')
  );
  const callsAfterFirst = symGetCalls;
  assert.ok(
    createKnowledgeQueryIndexV5(statefulProxy).indexRoot.startsWith('sha256-')
  );
  assert.ok(
    symGetCalls > callsAfterFirst,
    'Proxy must not be cached in WeakSet across calls'
  );
  hasTag = true;
  assert.throws(
    () => createKnowledgeQueryIndexV5(statefulProxy),
    (err) => err instanceof Error && err.message === EXPECTED_MSG
  );
});
