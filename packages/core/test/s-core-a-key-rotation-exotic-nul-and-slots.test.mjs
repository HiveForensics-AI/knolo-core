import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  applyKnowledgeKeyRotationV5,
  applyKnowledgeKeyRotationV5Async,
  authorityKeyPayloadV1,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationPayloadV1,
  keyRotationRootV1,
  serializeAuthorityKeyringV1,
  verifyKnowledgeKeyRotationV5,
} from '../dist/knowledge_key_rotation_v5.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

const OLD_KEY = new Uint8Array(32).fill(1);
const NEXT_KEY = new Uint8Array(32).fill(2);

function makeKey(overrides = {}) {
  return {
    version: 1,
    principal: 'root',
    keyId: 'root-old',
    algorithm: 'Ed25519',
    publicKey: OLD_KEY,
    notBefore: 0,
    ...overrides,
  };
}

function makeKeyring(overrides = {}) {
  return {
    version: 1,
    sequence: 0,
    keys: [makeKey()],
    rotations: [],
    ...overrides,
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
    publicKey: NEXT_KEY,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
    signature: Uint8Array.of(9, 8, 7),
    ...overrides,
  };
}

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, revoked.proxy];
}

test('key rotation APIs reject prototype-stripped Errors, tag-spoofed Errors, arguments, and inherited fields', async () => {
  const keyring = makeKeyring();
  const record = makeRotation();
  const options = {
    now: 150,
    resolveKey: () => OLD_KEY,
    verifySignature: () => true,
  };

  for (const badKeyring of [...makeExotics(keyring), Object.create(keyring)]) {
    assert.throws(() => authorityKeyringRootV1(badKeyring), /keyring/i);
    assert.throws(() => applyKnowledgeKeyRotationV5(badKeyring, record, options), /keyring/i);
    await assert.rejects(() => applyKnowledgeKeyRotationV5Async(badKeyring, record, options), /keyring/i);
  }
  for (const badKey of [...makeExotics(makeKey()), Object.create(makeKey())]) {
    assert.throws(() => authorityKeyPayloadV1(badKey), /key/i);
  }
  for (const badRec of [...makeExotics(record), Object.create(record)]) {
    assert.throws(() => keyRotationPayloadV1(badRec), /rotation/i);
    assert.throws(() => keyRotationRootV1(badRec), /rotation/i);
  }
  for (const badOpts of [...makeExotics(options), Object.create(options)]) {
    assert.throws(() => verifyKnowledgeKeyRotationV5(keyring, record, badOpts), /options/i);
  }
});

test('key rotation eliminates NUL-delimiter duplicate key collisions and guards sequence overflow', () => {
  // ("a\0b", "c") and ("a", "b\0c") are distinct (principal, keyId) pairs and must NOT collide.
  const distinct = makeKeyring({
    keys: [
      makeKey({ principal: 'a\0b', keyId: 'c' }),
      makeKey({ principal: 'a', keyId: 'b\0c', publicKey: NEXT_KEY }),
    ],
  });
  assert.match(authorityKeyringRootV1(distinct), /^sha256-[0-9a-f]{64}$/);

  // Sequence at MAX_SAFE_INTEGER must not silently overflow on apply.
  const maxSeqKeyring = makeKeyring({ sequence: Number.MAX_SAFE_INTEGER });
  const record = makeRotation();
  assert.throws(
    () =>
      applyKnowledgeKeyRotationV5(maxSeqKeyring, record, {
        now: 150,
        resolveKey: () => OLD_KEY,
        verifySignature: () => true,
      }),
    RangeError
  );
});

test('key rotation snapshots getter inputs once and copies intrinsic Uint8Array slots without accepting detached buffers', () => {
  const keyring = makeKeyring();
  const record = makeRotation();

  let nowReads = 0;
  let sigReads = 0;
  const toctouRec = { ...record };
  Object.defineProperty(toctouRec, 'signature', {
    enumerable: true,
    get() {
      sigReads += 1;
      return sigReads === 1 ? Uint8Array.of(9, 8, 7) : Uint8Array.of(0);
    },
  });
  const opts = {
    resolveKey: () => vm.runInNewContext('new Uint8Array(32).fill(1)'),
    verifySignature: (_alg, _key, _msg, sig) => {
      assert.deepEqual(sig, Uint8Array.of(9, 8, 7));
      return true;
    },
  };
  Object.defineProperty(opts, 'now', {
    enumerable: true,
    get() {
      nowReads += 1;
      return nowReads === 1 ? 150 : 999999;
    },
  });
  const applied = applyKnowledgeKeyRotationV5(keyring, toctouRec, opts);
  assert.equal(applied.sequence, 1);
  assert.equal(nowReads, 1);
  assert.equal(sigReads, 1);

  // Detached publicKey, signature, resolved key, or serialized keyring bytes must fail closed.
  const ab1 = new ArrayBuffer(32);
  const detachedKey = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => authorityKeyPayloadV1(makeKey({ publicKey: detachedKey })), /key/i);
  assert.throws(() => keyRotationRootV1(makeRotation({ signature: detachedKey })), /rotation/i);
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(keyring, record, {
        now: 150,
        resolveKey: () => detachedKey,
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );

  const encoded = serializeAuthorityKeyringV1(applied);
  const crossEncoded = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded).join(',')}])`
  );
  assert.equal(deserializeAuthorityKeyringV1(crossEncoded).sequence, 1);

  const ab2 = encoded.buffer.slice(0);
  const detachedEncoded = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => deserializeAuthorityKeyringV1(detachedEncoded), /bytes/i);
});
