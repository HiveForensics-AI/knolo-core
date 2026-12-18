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

test('a flipping now getter cannot push verification back inside the validity window', async () => {
  const { signed, publicKey } = makeSignedAttestation();
  let reads = 0;
  const result = await verifyCompositionAttestation(signed, {
    get now() {
      return reads++ < 4 ? 3000 : Number.NaN;
    },
    publicKey,
    verifySignature: () => true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'ATTESTATION_EXPIRED');
});

test('an honest now outside the window is still rejected', async () => {
  const { signed, publicKey } = makeSignedAttestation();
  const result = await verifyCompositionAttestation(signed, {
    now: 3000,
    publicKey,
    verifySignature: () => true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'ATTESTATION_EXPIRED');
});

test('a valid now still verifies the signature', async () => {
  const { signed, publicKey } = makeSignedAttestation();
  const result = await verifyCompositionAttestation(signed, {
    now: 1500,
    publicKey,
    verifySignature: () => true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.signature, 'verified');
});
