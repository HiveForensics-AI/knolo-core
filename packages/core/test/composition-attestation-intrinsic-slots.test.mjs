import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionAttestation,
  createCompositionRecord,
  verifyCompositionAttestation,
  withCompositionSignature,
} from '../dist/composition/index.js';

function makeUnsignedAttestation() {
  const image = createKnowledgeImageV5({
    actor: 'att-slot-test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('composition attestation slots'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  return createCompositionAttestation({
    record,
    subject: { kind: 'composition', compositionRoot: record.compositionRoot },
    statement: 'mount',
  }).attestation;
}

test('withCompositionSignature snapshots signature once via internal slots and rejects forged/detached/cross-check TOCTOU', async () => {
  const attestation = makeUnsignedAttestation();
  const sigA = new Uint8Array(64).fill(5);
  const sigB = new Uint8Array(64).fill(9);

  // Forged Uint8Array prototype with length=64 must fail closed.
  const forgedSig = Object.create(Uint8Array.prototype);
  Object.defineProperty(forgedSig, 'length', { value: 64 });
  assert.equal(forgedSig instanceof Uint8Array, true);
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'agent-a',
        keyId: 'k1',
        issuedAt: 1000,
        expiresAt: 2000,
        signature: forgedSig,
      }),
    /64 bytes/i
  );

  // Detached Uint8Array signature must fail closed.
  const ab = new ArrayBuffer(64);
  const detachedSig = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'agent-a',
        keyId: 'k1',
        issuedAt: 1000,
        expiresAt: 2000,
        signature: detachedSig,
      }),
    /64 bytes/i
  );

  // Getter TOCTOU flipping signature between encodeBase64 and signatureRoot must only be read once.
  let sigReads = 0;
  const sigInput = {
    principal: 'agent-a',
    keyId: 'k1',
    issuedAt: 1000,
    expiresAt: 2000,
  };
  Object.defineProperty(sigInput, 'signature', {
    enumerable: true,
    get() {
      sigReads += 1;
      return sigReads === 1 ? sigA : sigB;
    },
  });
  const signed = withCompositionSignature(attestation, sigInput);
  assert.equal(sigReads, 1);

  // Cross-realm 32-byte publicKey passes verifyCompositionAttestation, while non-Uint8Array 32-length string/array fails closed.
  const crossKey = vm.runInNewContext('new Uint8Array(32).fill(3)');
  assert.equal(crossKey instanceof Uint8Array, false);
  const okRes = await verifyCompositionAttestation(signed, {
    now: 1500,
    publicKey: crossKey,
    verifySignature: () => true,
  });
  assert.equal(okRes.ok, true);

  for (const badKey of [
    'a'.repeat(32),
    new Array(32).fill(1),
    Object.create(Uint8Array.prototype),
  ]) {
    const badRes = await verifyCompositionAttestation(signed, {
      now: 1500,
      publicKey: badKey,
      verifySignature: () => true,
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.code, 'ATTESTATION_KEY_MISMATCH');
  }
});
