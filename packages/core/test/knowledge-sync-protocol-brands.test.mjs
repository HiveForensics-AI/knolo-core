import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  syncRequestPayloadV1,
  syncRequestRootV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('proto-brand'),
        meta: {},
      },
    ],
  });
  const keyringRoot = `sha256-${'a'.repeat(64)}`;
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 10,
    expiresAt: 300,
  });
  request.signature = Uint8Array.from([9, 8, 7, 6]);
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k2',
    keyringRoot,
    issuedAt: 10,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([5, 4, 3, 2]);
  return { keyringRoot, summary, request, response };
}

test('copyNonDetachedBytes uses intrinsic TypedArray slots, ignoring overridden buffer/iterator getters and rejecting forged Uint8Array prototypes', async () => {
  const { keyringRoot, summary, request } = makeFixture();

  // Object.create(Uint8Array.prototype) passes instanceof Uint8Array but has no TypedArray internal slot.
  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.throws(
    () =>
      createKnowledgeSyncRequestV1({
        version: 1,
        kind: 'sync-request',
        sender: 'local',
        summary,
        wantObjectIds: [],
        wantEventIds: [],
        algorithm: 'Ed25519',
        nonce: forgedU8,
        issuedAt: 10,
        expiresAt: 300,
      }),
    /Malformed V5 sync request/i
  );
  assert.throws(
    () => syncRequestRootV1({ ...request, signature: forgedU8 }),
    /Malformed V5 sync request/i
  );

  // Detached Uint8Array with overridden .buffer getter pointing to a live buffer must still be rejected.
  const detachedBuf = new ArrayBuffer(4);
  const detachedWithFakeBuffer = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  Object.defineProperty(detachedWithFakeBuffer, 'buffer', {
    get() {
      return new ArrayBuffer(4);
    },
  });
  assert.throws(
    () => syncRequestRootV1({ ...request, signature: detachedWithFakeBuffer }),
    /Malformed V5 sync request/i
  );

  // Real Uint8Array with poisoned [Symbol.iterator] and .buffer/.byteOffset/.byteLength getters must copy genuine raw bytes.
  let iteratorInvoked = 0;
  let bufferGetterInvoked = 0;
  const realNonce = Uint8Array.from([1, 2, 3, 4]);
  Object.defineProperty(realNonce, Symbol.iterator, {
    value() {
      iteratorInvoked += 1;
      return [99, 99, 99, 99][Symbol.iterator]();
    },
  });
  Object.defineProperty(realNonce, 'buffer', {
    get() {
      bufferGetterInvoked += 1;
      return new ArrayBuffer(4);
    },
  });
  const created = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: realNonce,
    issuedAt: 10,
    expiresAt: 300,
  });
  assert.equal(iteratorInvoked, 0);
  assert.equal(bufferGetterInvoked, 0);
  assert.deepEqual([...created.nonce], [1, 2, 3, 4]);
  assert.equal(created.requestId, request.requestId);

  // Poisoned resolved key must copy raw backing bytes without invoking Symbol.iterator.
  let keyIteratorInvoked = 0;
  const resolvedKey = Uint8Array.from([11, 22, 33, 44]);
  Object.defineProperty(resolvedKey, Symbol.iterator, {
    value() {
      keyIteratorInvoked += 1;
      return [0, 0, 0, 0][Symbol.iterator]();
    },
  });
  let observedKey;
  verifyKnowledgeSyncRequestV5(request, {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => resolvedKey,
    verifySignature: (_alg, key) => {
      observedKey = key;
      return true;
    },
  });
  assert.equal(keyIteratorInvoked, 0);
  assert.deepEqual([...observedKey], [11, 22, 33, 44]);

  // Cross-realm Uint8Array nonce, signature, and key remain accepted.
  const crossNonce = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const crossSig = vm.runInNewContext('new Uint8Array([9, 8, 7, 6])');
  const crossKey = vm.runInNewContext('new Uint8Array([11, 22, 33, 44])');
  await verifyKnowledgeSyncRequestV5Async(
    { ...request, nonce: crossNonce, signature: crossSig },
    {
      now: 20,
      expectedKeyringRoot: keyringRoot,
      resolveKey: () => crossKey,
      verifySignature: async () => true,
    }
  );
});

test('V5 sync protocol rejects built-in exotic objects, arguments, prototype-stripped built-ins, and own Symbol.toStringTag spoofing', () => {
  const { keyringRoot, summary, request, response } = makeFixture();
  const validOpts = {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => Uint8Array.from([11, 22]),
    verifySignature: () => true,
  };

  const makeExoticCopies = (base) => {
    const strippedMap = Object.setPrototypeOf(new Map(), null);
    Object.assign(strippedMap, base);
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    Object.assign(strippedError, base);
    const crossRealmError = vm.runInNewContext('new Error("x")');
    Object.assign(crossRealmError, base);
    const argsObj = (function () {
      return arguments;
    })();
    Object.assign(argsObj, base);
    const tagged = Object.assign({ [Symbol.toStringTag]: 'Object' }, base);
    return [
      Object.assign(new Date(), base),
      Object.assign(new Map(), base),
      Object.assign(new Set(), base),
      Object.assign(/re/, base),
      Object.assign(new Error('x'), base),
      strippedMap,
      strippedError,
      crossRealmError,
      argsObj,
      tagged,
    ];
  };

  for (const badRequest of makeExoticCopies(request)) {
    assert.throws(
      () => syncRequestPayloadV1(badRequest),
      /Malformed V5 sync request/i
    );
    assert.throws(
      () => verifyKnowledgeSyncRequestV5(badRequest, validOpts),
      /Malformed V5 sync request/i
    );
  }

  for (const badResponse of makeExoticCopies(response)) {
    assert.throws(
      () => verifyKnowledgeSyncResponseV5(request, badResponse, validOpts),
      /Malformed V5 sync response/i
    );
  }

  for (const badSummary of makeExoticCopies(summary)) {
    assert.throws(
      () => syncRequestPayloadV1({ ...request, summary: badSummary }),
      /Malformed V5 sync summary/i
    );
  }

  for (const badOpts of makeExoticCopies(validOpts)) {
    assert.throws(
      () => verifyKnowledgeSyncRequestV5(request, badOpts),
      /options must be an object/i
    );
  }
});
