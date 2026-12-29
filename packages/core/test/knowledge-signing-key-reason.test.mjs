import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeRunAuthorityWithEd25519,
  signKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeSyncRequestWithEd25519,
} from '../dist/index.js';

const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
  'sign',
  'verify',
]);
const publicKey = new Uint8Array(
  await webcrypto.subtle.exportKey('raw', pair.publicKey)
);
const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: { task: 'run' },
  createdAt: 1,
});
const unsigned = {
  version: 1,
  issuer: 'root',
  subject: 'agent',
  runId: run.runId,
  runRoot: run.runRoot,
  imageStateRoot: run.imageStateRoot,
  issuedAt: 100,
  expiresAt: 300,
  algorithm: 'Ed25519',
};
const sign = (changes) =>
  signKnowledgeRunAuthorityWithEd25519(
    { ...unsigned, ...changes },
    pair.privateKey
  );
const withId = await sign({ keyId: 'k1' });
const withoutId = await sign({});
const key = { principal: 'root', keyId: 'k1', publicKey };
const verify = (keys, envelope = withId) =>
  verifyKnowledgeRunAuthorityWithEd25519(run, envelope, { keys }, 150);
const refused = 'V5 run authority signature verification failed.';

test('a signature without a usable key is refused with the reason', async () => {
  assert.equal((await verify([key])).valid, true);
  assert.equal((await verify([key], withoutId)).valid, true);

  const bytes =
    'The publicKey of root in the keyring must be a Uint8Array with 32 bytes.';
  const cases = [
    [[], 'The keyring has no key of root with keyId k1.'],
    [
      [{ ...key, keyId: 'k2' }],
      'The keyring has no key of root with keyId k1.',
    ],
    [[key, key], 'The keyring has more than one key of root with keyId k1.'],
    [[{ ...key, publicKey: publicKey.slice(1) }], bytes],
    [[{ ...key, publicKey: [...publicKey] }], bytes],
    [
      [{ ...key, revokedAt: 120 }],
      'The key of root was revoked at 120, and now is 150.',
    ],
    [
      [{ ...key, notBefore: 200 }],
      'The key of root is valid from 200, and now is 150.',
    ],
    [
      [{ ...key, notAfter: 150 }],
      'The key of root expired at 150, and now is 150.',
    ],
    [
      undefined,
      'The keyring must be an object with a keys array without holes.',
    ],
    [
      [key, ,],
      'The keyring must be an object with a keys array without holes.',
    ],
    [
      [{ ...key, principal: 'other' }],
      'The keyring has no key of root.',
      withoutId,
    ],
    [
      [{ ...key, keyId: '' }],
      'Every key of root in the keyring needs its own keyId.',
      withoutId,
    ],
    [
      [{ ...key, notAfter: 120 }],
      'No key of root in the keyring is valid at 150.',
      withoutId,
    ],
    [
      [key, { ...key, keyId: 'k2' }],
      'The keyring has 2 valid keys of root, so the signed record needs a keyId.',
      withoutId,
    ],
    [
      [key],
      'The algorithm of root must be "Ed25519".',
      { ...withId, algorithm: 'ed25519' },
    ],
  ];
  for (const [keys, reason, envelope] of cases) {
    await assert.rejects(verify(keys, envelope), {
      message: `${refused} ${reason}`,
    });
  }
});

test('a wrong signature is still only a wrong signature', async () => {
  const other = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const wrong = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', other.publicKey)
  );
  await assert.rejects(verify([{ ...key, publicKey: wrong }]), {
    message: refused,
  });
  await assert.rejects(verify([key], { ...withId, subject: 'someone' }), {
    message: refused,
  });
});

test('names from a signed record are shown only when they fit in one line', async () => {
  for (const name of ['\u001b[31mroot', 'root\nok', 'a'.repeat(101)]) {
    const envelope = await sign({ issuer: name, keyId: name });
    await assert.rejects(verify([key], envelope), {
      message: `${refused} The keyring has no key of this signer with keyId of the signed record.`,
    });
  }
});

test('a sync message gives the reason, an exchange message does not', async () => {
  const signedBy = { algorithm: 'Ed25519', keyId: 'k1' };
  const times = { issuedAt: 100, expiresAt: 300 };
  const request = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'root',
      summary: createKnowledgeSyncSummaryV1(image),
      wantObjectIds: [],
      wantEventIds: [],
      nonce: new Uint8Array([1]),
      ...signedBy,
      ...times,
    }),
    pair.privateKey
  );
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'peer',
      artifactKind: 'knowledge-image',
      ...describeKnowledgeExchangeArtifactV1(image.bytes),
      nonce: new Uint8Array([1]),
      ...signedBy,
      ...times,
    }),
    pair.privateKey
  );
  // The server of @knolo/exchange sends its error to the peer and picks the
  // HTTP status from the words in it.
  const checks = [
    [
      verifyKnowledgeSyncRequestWithEd25519,
      request,
      'V5 sync signature verification failed. The keyring has no key of root with keyId k1.',
    ],
    [
      verifyKnowledgeExchangeOfferWithEd25519,
      offer,
      'V5 exchange offer signature verification failed.',
    ],
  ];
  for (const [check, record, message] of checks) {
    await check(record, { keys: [key] }, 150);
    await assert.rejects(check(record, { keys: [] }, 150), { message });
  }
});
