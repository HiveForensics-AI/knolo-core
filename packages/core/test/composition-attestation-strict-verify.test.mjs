import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionAttestation,
  createCompositionRecord,
  verifyCompositionAttestation,
  withCompositionSignature,
} from '../dist/composition/index.js';

function makeSignedAttestation() {
  const image = createKnowledgeImageV5({
    actor: 'att-test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello composition'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  const { attestation } = createCompositionAttestation({
    record,
    subject: { kind: 'composition', compositionRoot: record.compositionRoot },
    statement: 'mount',
  });
  const signed = withCompositionSignature(attestation, {
    principal: 'agent-a',
    keyId: 'k1',
    issuedAt: 1000,
    expiresAt: 2000,
    signature: new Uint8Array(64).fill(7),
  });
  return { signed, publicKey: new Uint8Array(32).fill(9) };
}

test('verifyCompositionAttestation requires strict boolean true from verifySignature and rejects -0/negative now', async () => {
  const { signed, publicKey } = makeSignedAttestation();

  for (const badReturn of ['false', 1, {}, [], async () => 'true']) {
    const res = await verifyCompositionAttestation(signed, {
      now: 1500,
      publicKey,
      verifySignature:
        typeof badReturn === 'function' ? badReturn : () => badReturn,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'ATTESTATION_SIGNATURE_INVALID');
  }

  for (const badNow of [-0, -1]) {
    const res = await verifyCompositionAttestation(signed, {
      now: badNow,
      publicKey,
      verifySignature: () => true,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'ATTESTATION_INVALID');
  }

  const okSync = await verifyCompositionAttestation(signed, {
    now: 1500,
    publicKey,
    verifySignature: () => true,
  });
  assert.equal(okSync.ok, true);
  assert.equal(okSync.signature, 'verified');

  const okAsync = await verifyCompositionAttestation(signed, {
    now: 1500,
    publicKey,
    verifySignature: async () => true,
  });
  assert.equal(okAsync.ok, true);
  assert.equal(okAsync.signature, 'verified');
});
