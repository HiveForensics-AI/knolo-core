import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  applyKnowledgeKeyRotationV5,
  authorityKeyPayloadV1,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationPayloadV1,
  keyRotationRootV1,
  serializeAuthorityKeyringV1,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';

const OLD_KEY = new Uint8Array(32).fill(11);
const NEXT_KEY = new Uint8Array(32).fill(22);
const SIG_BYTES = new Uint8Array(64).fill(33);

function makeKeyring() {
  return {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: new Uint8Array(OLD_KEY),
        notBefore: 0,
      },
    ],
    rotations: [],
  };
}

function makeRotation(overrides = {}) {
  return {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-next',
    algorithm: 'Ed25519',
    publicKey: new Uint8Array(NEXT_KEY),
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
    signature: new Uint8Array(SIG_BYTES),
    ...overrides,
  };
}

test('key rotation helpers accept cross-realm Uint8Array and reject detached/forged buffers', () => {
  const crossOld = vm.runInNewContext('Uint8Array.from(a)', {
    a: Array.from(OLD_KEY),
  });
  const crossNext = vm.runInNewContext('Uint8Array.from(a)', {
    a: Array.from(NEXT_KEY),
  });
  const crossSig = vm.runInNewContext('Uint8Array.from(a)', {
    a: Array.from(SIG_BYTES),
  });

  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: crossOld,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const record = makeRotation({ publicKey: crossNext, signature: crossSig });

  const applied = applyKnowledgeKeyRotationV5(keyring, record, {
    now: 150,
    resolveKey: () => crossOld,
    verifySignature: () => true,
  });
  const serialized = serializeAuthorityKeyringV1(applied);
  const crossSerialized = vm.runInNewContext('Uint8Array.from(a)', {
    a: Array.from(serialized),
  });
  const roundTrip = deserializeAuthorityKeyringV1(crossSerialized);
  assert.equal(
    authorityKeyringRootV1(roundTrip),
    authorityKeyringRootV1(applied)
  );

  // Detached bytes must fail closed
  const detachedBuf = serialized.buffer.slice(0);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => deserializeAuthorityKeyringV1(detachedView),
    /Expected V5 authority keyring bytes/
  );

  const detachedKeyBuf = new Uint8Array(OLD_KEY).buffer;
  const detachedKey = new Uint8Array(detachedKeyBuf);
  structuredClone(detachedKeyBuf, { transfer: [detachedKeyBuf] });
  assert.throws(
    () =>
      authorityKeyPayloadV1({
        ...makeKeyring().keys[0],
        publicKey: detachedKey,
      }),
    /Malformed V5 authority key/
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(makeKeyring(), makeRotation(), {
        now: 150,
        resolveKey: () => detachedKey,
        verifySignature: () => true,
      }),
    /signature verification failed/
  );

  // Forged Uint8Array-like object
  const forged = { length: 32, byteLength: 32, 0: 1 };
  assert.throws(
    () => deserializeAuthorityKeyringV1(forged),
    /Expected V5 authority keyring bytes/
  );
});

test('key rotation functions snapshot inputs once to prevent getter TOCTOU', async () => {
  let keyReads = 0;
  const toctouKey = {
    version: 1,
    principal: 'root',
    keyId: 'root-old',
    algorithm: 'Ed25519',
    get publicKey() {
      keyReads += 1;
      return keyReads === 1
        ? new Uint8Array(OLD_KEY)
        : new Uint8Array(32).fill(99);
    },
    notBefore: 0,
  };
  const payload = authorityKeyPayloadV1(toctouKey);
  assert.equal(keyReads, 1);
  assert.ok(payload.byteLength > 0);

  let rotReads = 0;
  const toctouRecord = {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    get keyId() {
      rotReads += 1;
      return rotReads === 1 ? 'root-next' : 'root-evil';
    },
    algorithm: 'Ed25519',
    publicKey: new Uint8Array(NEXT_KEY),
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
    signature: new Uint8Array(SIG_BYTES),
  };

  let nowReads = 0;
  const options = {
    get now() {
      nowReads += 1;
      return nowReads === 1 ? 150 : 999999;
    },
    resolveKey: () => new Uint8Array(OLD_KEY),
    verifySignature: () => true,
  };

  const applied = applyKnowledgeKeyRotationV5(
    makeKeyring(),
    toctouRecord,
    options
  );
  assert.equal(rotReads, 1);
  assert.equal(nowReads, 1);
  assert.equal(applied.rotations[0].keyId, 'root-next');
  assert.equal(
    keyRotationRootV1(applied.rotations[0]),
    keyRotationRootV1(makeRotation())
  );
  assert.deepEqual(
    [...keyRotationPayloadV1(applied.rotations[0])],
    [...keyRotationPayloadV1(makeRotation())]
  );

  let asyncNowReads = 0;
  const asyncApplied = await applyKnowledgeKeyRotationV5Async(
    makeKeyring(),
    makeRotation(),
    {
      get now() {
        asyncNowReads += 1;
        return asyncNowReads === 1 ? 150 : 999999;
      },
      resolveKey: () => new Uint8Array(OLD_KEY),
      verifySignature: async () => true,
    }
  );
  assert.equal(asyncNowReads, 1);
  assert.equal(asyncApplied.sequence, 1);
});

test('key rotation rejects prototype-stripped exotics, sparse arrays, inherited fields, and invalid identifiers', async () => {
  const reparent = (target, proto, source) => {
    Object.setPrototypeOf(target, proto);
    return Object.assign(target, source);
  };

  const validKey = makeKeyring().keys[0];
  const validRot = makeRotation();
  const validRing = makeKeyring();
  const validOpts = {
    now: 150,
    resolveKey: () => new Uint8Array(OLD_KEY),
    verifySignature: () => true,
  };

  for (const exotic of [
    reparent(new WeakRef({}), null, validRing),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, validRing),
    reparent(new Error('x'), null, validRing),
    reparent(new Date(), null, validRing),
  ]) {
    assert.throws(
      () => authorityKeyringRootV1(exotic),
      /Malformed V5 authority keyring/
    );
  }

  assert.throws(
    () =>
      authorityKeyPayloadV1({
        ...validKey,
        [Symbol.toStringTag]: 'Object',
      }),
    /Malformed V5 authority key/
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(
        validRing,
        reparent(new Map(), null, validRot),
        validOpts
      ),
    /Malformed V5 key rotation/
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(
        validRing,
        validRot,
        reparent(new WeakRef({}), null, validOpts)
      ),
    /Malformed V5 key rotation options/
  );

  // Sparse arrays
  const sparseKeys = new Array(1);
  assert.throws(
    () =>
      authorityKeyringRootV1({
        version: 1,
        sequence: 0,
        keys: sparseKeys,
        rotations: [],
      }),
    /Malformed V5 authority keyring/
  );

  // Inherited fields are ignored
  const inheritedRecord = Object.create(validRot);
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(validRing, inheritedRecord, validOpts),
    /Malformed V5 key rotation/
  );

  // Blank/NUL identifiers and -0 timestamps
  assert.throws(
    () => authorityKeyPayloadV1({ ...validKey, keyId: '   ' }),
    /Malformed V5 authority key/
  );
  assert.throws(
    () => authorityKeyPayloadV1({ ...validKey, principal: 'root\0evil' }),
    /Malformed V5 authority key/
  );
  assert.throws(
    () =>
      keyRotationPayloadV1(
        makeRotation({ notBefore: -0, issuedAt: 0, expiresAt: 10 })
      ),
    /Invalid V5 key rotation time/
  );

  // Async verification also enforces plain options and identifier rules
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationV5Async(
        validRing,
        makeRotation({ keyId: ' ' }),
        {
          now: 150,
          resolveKey: () => new Uint8Array(OLD_KEY),
          verifySignature: async () => true,
        }
      ),
    /Malformed V5 key rotation/
  );
});
