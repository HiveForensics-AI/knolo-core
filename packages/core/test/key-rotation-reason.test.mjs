import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  applyKnowledgeKeyRotationV5,
  authorityKeyringRootV1,
  keyRotationPayloadV1,
  serializeAuthorityKeyringV1,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
} from '../dist/index.js';

const bytes = new Uint8Array([1]);
const key = {
  version: 1,
  principal: 'root',
  keyId: 'k1',
  algorithm: 'test',
  publicKey: bytes,
};
const keyring = { version: 1, sequence: 1, keys: [key], rotations: [] };
const record = {
  version: 1,
  kind: 'key-rotation',
  issuer: 'root',
  issuerKeyId: 'k1',
  principal: 'root',
  previousKeyId: 'k1',
  keyId: 'k2',
  algorithm: 'test',
  publicKey: new Uint8Array([2]),
  notBefore: 100,
  issuedAt: 100,
  expiresAt: 300,
  signature: bytes,
};

const TEXT = 'must be a non-empty string.';
const BYTES = 'must be a Uint8Array that is not empty.';
const TIME = 'must be a whole number from 0 to 9007199254740991.';

test('a refused keyring names the entry and the field that is wrong', () => {
  assert.match(authorityKeyringRootV1(keyring), /^sha256-/);
  const second = (change) => ({ keys: [key, { ...key, ...change }] });
  const cases = [
    [
      { version: undefined },
      'Malformed V5 authority keyring. version must be 1.',
    ],
    [{ sequence: '1' }, `Malformed V5 authority keyring. sequence ${TIME}`],
    [{ keys: {} }, 'Malformed V5 authority keyring. keys must be an array.'],
    [
      { rotations: undefined },
      'Malformed V5 authority keyring. rotations must be an array.',
    ],
    [
      { keys: [key, null] },
      'Malformed V5 authority key. keys[1] must be an object.',
    ],
    [
      second({ version: undefined }),
      'Malformed V5 authority key. keys[1].version must be 1.',
    ],
    [
      second({ keyId: '' }),
      `Malformed V5 authority key. keys[1].keyId ${TEXT}`,
    ],
    // Bytes that were read from JSON.
    [
      second({ publicKey: 'AQ==' }),
      `Malformed V5 authority key. keys[1].publicKey ${BYTES}`,
    ],
    [
      second({ notBefore: '2026-12-25' }),
      `Invalid V5 authority key notBefore. keys[1].notBefore ${TIME}`,
    ],
    [
      second({ notBefore: 9, notAfter: 9 }),
      'Invalid V5 authority key notAfter. keys[1].notAfter must be later than notBefore.',
    ],
    [
      second({ revokedAt: 1.5 }),
      `Invalid V5 authority key revokedAt. keys[1].revokedAt ${TIME}`,
    ],
    [
      second({}),
      'Duplicate V5 authority key. keys[1] has the principal and the keyId of an earlier key.',
    ],
    [
      { rotations: [{ ...record, signature: undefined }] },
      `Malformed V5 key rotation. rotations[0].signature ${BYTES}`,
    ],
  ];
  for (const [change, message] of cases) {
    const wrong = { ...keyring, ...change };
    assert.throws(() => authorityKeyringRootV1(wrong), { message });
    assert.throws(() => serializeAuthorityKeyringV1(wrong), { message });
  }
});

test('a refused rotation record names the field that is wrong', () => {
  const malformed = 'Malformed V5 key rotation.';
  const window = 'Invalid V5 key rotation validity window.';
  const cases = [
    [{ kind: undefined }, `${malformed} kind must be "key-rotation".`],
    [{ issuerKeyId: undefined }, `${malformed} issuerKeyId ${TEXT}`],
    [{ publicKey: [1] }, `${malformed} publicKey ${BYTES}`],
    [{ issuedAt: 1.5 }, `Invalid V5 key rotation time. issuedAt ${TIME}`],
    [
      { expiresAt: 99 },
      `${window} expiresAt must not be earlier than issuedAt.`,
    ],
    [
      { notBefore: 99 },
      `${window} notBefore must not be earlier than issuedAt.`,
    ],
    [{ notBefore: 300 }, `${window} notBefore must be earlier than expiresAt.`],
    [
      { notAfter: 100 },
      'Invalid V5 key rotation notAfter. notAfter must be later than notBefore.',
    ],
    [
      { revokedAt: 99 },
      'Invalid V5 key rotation revokedAt. revokedAt must not be earlier than notBefore.',
    ],
    [
      { previousKeyId: 'k2' },
      'Invalid V5 key rotation predecessor. previousKeyId must not be the new keyId.',
    ],
  ];
  assert.ok(keyRotationPayloadV1(record).length > 0);
  for (const [change, message] of cases) {
    assert.throws(() => keyRotationPayloadV1({ ...record, ...change }), {
      message,
    });
  }
  assert.throws(() => keyRotationPayloadV1(null), {
    message: `${malformed} It must be an object.`,
  });
});

test('applying a rotation names a wrong entry of the history', () => {
  const wrong = { ...record, keyId: 'k0', signature: undefined };
  const args = [
    { ...keyring, rotations: [wrong] },
    record,
    { now: 150, resolveKey: () => bytes, verifySignature: () => true },
  ];
  const message = `Malformed V5 key rotation. rotations[0].signature ${BYTES}`;
  assert.throws(() => applyKnowledgeKeyRotationV5(...args), { message });
});

test('a rotation that does not fit the keyring says why', async () => {
  const outside = 'V5 key rotation is outside its validity window.';
  const issuer = 'V5 key rotation issuer key is unavailable.';
  const previous = 'V5 key rotation predecessor is invalid.';
  const root = (change) => [{ ...key, ...change }];
  const cases = [
    [150.5, {}, [key], `${outside} now ${TIME}`],
    [
      300,
      {},
      [key],
      `${outside} It was issued at 100 and expires at 300, and now is 300.`,
    ],
    [
      150,
      { issuer: 'other' },
      [key],
      `${issuer} The keyring has no key of the issuer with issuerKeyId.`,
    ],
    [
      150,
      {},
      root({ algorithm: 'other' }),
      `${issuer} It has another algorithm than the record.`,
    ],
    [
      150,
      {},
      root({ notBefore: 120 }),
      `${issuer} It was not valid at issuedAt.`,
    ],
    [
      150,
      {},
      root({ revokedAt: 120 }),
      `${issuer} It is not valid now, at 150.`,
    ],
    [
      150,
      { previousKeyId: 'k0' },
      [key],
      `${previous} The keyring has no key of the principal with previousKeyId.`,
    ],
    [
      150,
      { previousKeyId: 'k0' },
      [key, { ...key, keyId: 'k0', algorithm: 'other' }],
      `${previous} The previous key has another algorithm than the record.`,
    ],
    [
      150,
      { previousKeyId: 'k0' },
      [key, { ...key, keyId: 'k0', notBefore: 101 }],
      `${previous} notBefore must not be earlier than notBefore of the previous key.`,
    ],
  ];
  for (const [now, change, keys, message] of cases) {
    const args = [
      { ...keyring, keys },
      { ...record, ...change },
      { now, resolveKey: () => bytes, verifySignature: () => true },
    ];
    assert.throws(() => verifyKnowledgeKeyRotationV5(...args), { message });
    await assert.rejects(verifyKnowledgeKeyRotationV5Async(...args), {
      message,
    });
  }
});

test('key and signature bytes are taken from the array itself, not from its prototype', async () => {
  const expected = applyKnowledgeKeyRotationV5(keyring, record, {
    now: 150,
    resolveKey: () => bytes,
    verifySignature: () => true,
  });
  const foreign = (byte) => runInNewContext(`new Uint8Array([${byte}])`);
  const stripped = (byte) =>
    Object.setPrototypeOf(new Uint8Array([byte]), null);
  for (const make of [foreign, stripped]) {
    const seen = [];
    const args = [
      { ...keyring, keys: [{ ...key, publicKey: make(1) }] },
      { ...record, publicKey: make(2), signature: make(1) },
      {
        now: 150,
        resolveKey: () => make(1),
        verifySignature: (_algorithm, issuerKey, _payload, signature) =>
          seen.push(issuerKey, signature) > 0,
      },
    ];
    assert.deepEqual(applyKnowledgeKeyRotationV5(...args), expected);
    await verifyKnowledgeKeyRotationV5Async(...args);
    assert.deepEqual(seen, [bytes, bytes, bytes, bytes]);
  }

  const detached = new Uint8Array([1]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  const lookalike = Object.create(Uint8Array.prototype);
  for (const publicKey of [detached, lookalike, new Uint16Array([1])]) {
    assert.throws(
      () =>
        authorityKeyringRootV1({ ...keyring, keys: [{ ...key, publicKey }] }),
      {
        message: `Malformed V5 authority key. keys[0].publicKey ${BYTES}`,
      }
    );
    assert.throws(
      () => keyRotationPayloadV1({ ...record, signature: publicKey }),
      { message: `Malformed V5 key rotation. signature ${BYTES}` }
    );
  }
});
