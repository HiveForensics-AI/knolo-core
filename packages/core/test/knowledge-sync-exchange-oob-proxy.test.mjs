import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KnowledgeSyncReplayCacheV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  deserializeKnowledgeSyncReplayStateV1,
  exchangeKnowledgeSyncOverTransportV5,
  serializeKnowledgeSyncReplayStateV1,
  verifyKnowledgeSyncExchangeV5,
} from '../dist/index.js';

const NOOP = () => {};
const DIGEST_A = `sha256-${'a'.repeat(64)}`;
const KEYRING_ROOT = `sha256-${'c'.repeat(64)}`;

function makeRevokedProxy(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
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

test('sync exchange and replay cache reject revoked Proxies with structured Error (never raw TypeError)', async () => {
  const revokedObj = makeRevokedProxy({});
  const revokedArr = makeRevokedProxy([]);
  const cache = new KnowledgeSyncReplayCacheV1();
  const validState = cache.snapshot();

  assert.throws(
    () => new KnowledgeSyncReplayCacheV1(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync replay cache options/i.test(err.message)
  );
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({}, revokedArr),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync replay state entries/i.test(err.message)
  );
  assert.throws(
    () => KnowledgeSyncReplayCacheV1.fromState(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync replay state/i.test(err.message)
  );
  assert.throws(
    () => serializeKnowledgeSyncReplayStateV1(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync replay state/i.test(err.message)
  );
  assert.throws(
    () =>
      serializeKnowledgeSyncReplayStateV1({
        ...validState,
        entries: revokedArr,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync replay state/i.test(err.message)
  );
  assert.throws(
    () => verifyKnowledgeSyncExchangeV5(revokedObj, {}, { replayCache: cache }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync request/i.test(err.message)
  );
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportV5(
        {},
        { replayCache: cache, transport: revokedObj }
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 sync transport/i.test(err.message)
  );
});

test('sync exchange rejects shrunk OOB ResizableArrayBuffer Uint8Array views and detached buffers across byte helpers', async () => {
  const oob = makeShrunkOobUint8Array();

  // Previously bypassed asUint8ArrayBytes and threw 'Truncated V5 CBOR value.' instead of 'Malformed V5 sync replay state bytes.'
  assert.throws(
    () => deserializeKnowledgeSyncReplayStateV1(oob),
    (err) =>
      err instanceof Error &&
      /Malformed V5 sync replay state bytes/i.test(err.message)
  );

  // Detached Uint8Array must also fail cleanly in both Node 22 and Sim Node 20.
  const cache = new KnowledgeSyncReplayCacheV1();
  const validBytes = serializeKnowledgeSyncReplayStateV1(cache.snapshot());
  const detBuf = new ArrayBuffer(validBytes.byteLength);
  const detView = new Uint8Array(detBuf);
  detView.set(validBytes);
  structuredClone(detBuf, { transfer: [detBuf] });
  assert.throws(
    () => deserializeKnowledgeSyncReplayStateV1(detView),
    /Malformed V5 sync replay state bytes/i
  );

  // Valid non-OOB ResizableArrayBuffer view succeeds in deserializeKnowledgeSyncReplayStateV1.
  const rab = new ArrayBuffer(validBytes.byteLength, {
    maxByteLength: validBytes.byteLength + 16,
  });
  const rabView = new Uint8Array(rab);
  rabView.set(validBytes);
  assert.equal(
    deserializeKnowledgeSyncReplayStateV1(rabView).cacheRoot,
    cache.snapshot().cacheRoot
  );

  // Shrunk OOB view in request.nonce must fail upfront in snapshotSyncRequest.
  const img = createKnowledgeImageV5({
    actor: 'tester',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('hello'), meta: {} },
    ],
  });
  const okReq = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(img, KEYRING_ROOT),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });
  okReq.signature = Uint8Array.from([7, 8, 9]);

  assert.throws(
    () =>
      verifyKnowledgeSyncExchangeV5(
        { ...okReq, nonce: oob },
        {},
        {
          replayCache: cache,
          now: 150,
          expectedKeyringRoot: KEYRING_ROOT,
          resolveKey: () => Uint8Array.from([1]),
          verifySignature: () => true,
        }
      ),
    /Malformed V5 sync request/i
  );

  // Shrunk OOB view returned from transport.request must throw 'Malformed V5 sync transport bytes.'
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportV5(okReq, {
        replayCache: cache,
        now: 150,
        expectedKeyringRoot: KEYRING_ROOT,
        resolveKey: () => Uint8Array.from([1]),
        verifySignature: async () => true,
        transport: { request: async () => oob },
      }),
    /Malformed V5 sync transport bytes/i
  );
});

test('sync exchange locks array lengths against 0 -> -0 / mid-loop mutations, defeats sparse arrays, and rejects exotic built-ins', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 16 });
  const validState = cache.snapshot();

  function makeNegZeroLenProxy() {
    let reads = 0;
    return new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  assert.throws(
    () =>
      new KnowledgeSyncReplayCacheV1({ maxEntries: 16 }, makeNegZeroLenProxy()),
    /Malformed V5 sync replay state entries/i
  );
  assert.throws(
    () =>
      serializeKnowledgeSyncReplayStateV1({
        ...validState,
        entries: makeNegZeroLenProxy(),
      }),
    /Malformed V5 sync replay state/i
  );

  // Growing entries array mid-loop in constructor must fail closed.
  const entry = { requestId: DIGEST_A, expiresAt: 200 };
  const growing = [entry];
  Object.defineProperty(growing, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growing.push({ requestId: `sha256-${'b'.repeat(64)}`, expiresAt: 200 });
      return entry;
    },
  });
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ maxEntries: 16 }, growing),
    /Malformed V5 sync replay state entries/i
  );

  // Sparse array in wantObjectIds with index 0 + 10_000_000 must fail fast.
  const sparseIds = [];
  sparseIds[0] = DIGEST_A;
  sparseIds[10_000_000] = DIGEST_A;
  const t0 = performance.now();
  assert.throws(
    () =>
      verifyKnowledgeSyncExchangeV5(
        { wantObjectIds: sparseIds },
        {},
        {
          replayCache: cache,
          now: 150,
          resolveKey: () => Uint8Array.from([1]),
          verifySignature: () => true,
        }
      ),
    /Invalid V5 sync digest list/i
  );
  assert.ok(performance.now() - t0 < 250);

  // Prototype-stripped exotic built-ins rejected in both Node 22 and Sim Node 20.
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);
  const exotics = [
    stripProto(new Error('e', { cause: () => {} }), {
      [Symbol.toStringTag]: 'Object',
    }),
    stripProto(new DOMException('dom')),
    Object.assign(
      Object.setPrototypeOf(new DOMException('dom-obj'), Object.prototype),
      validState
    ),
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
    Object.assign(exotic, validState);
    assert.throws(
      () => serializeKnowledgeSyncReplayStateV1(exotic),
      /Malformed V5 sync replay state/i
    );
  }

  assert.throws(
    () => serializeKnowledgeSyncReplayStateV1(DOMException.prototype),
    /Malformed V5 sync replay state/i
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
      assert.ok(
        serializeKnowledgeSyncReplayStateV1(validState) instanceof Uint8Array
      );
      assert.throws(
        () =>
          serializeKnowledgeSyncReplayStateV1(
            stripProto(new ReadableStream(), validState)
          ),
        /Malformed V5 sync replay state/i
      );
    } finally {
      Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
    }
  }

  // Stateful Proxy must never be cached across calls in Node 22 or Sim Node 20.
  let hasTag = false;
  let symGetCalls = 0;
  const statefulProxy = new Proxy(
    { ...validState },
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
    serializeKnowledgeSyncReplayStateV1(statefulProxy) instanceof Uint8Array
  );
  const callsAfterFirst = symGetCalls;
  assert.ok(
    serializeKnowledgeSyncReplayStateV1(statefulProxy) instanceof Uint8Array
  );
  assert.ok(
    symGetCalls > callsAfterFirst,
    'Proxy must not be cached in WeakSet across calls'
  );
  hasTag = true;
  assert.throws(
    () => serializeKnowledgeSyncReplayStateV1(statefulProxy),
    /Malformed V5 sync replay state/i
  );
});
