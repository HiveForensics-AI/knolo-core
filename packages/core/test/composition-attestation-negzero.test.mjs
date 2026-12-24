import assert from 'node:assert/strict';
import test from 'node:test';
import { CompositionError } from '../dist/composition/errors.js';
import {
  ATTESTATION_FORMAT,
  SIGNATURE_FORMAT,
} from '../dist/composition/constants.js';
import { parseAttestation } from '../dist/composition/attestation.js';

test('parseAttestation rejects -0 issuedAt timestamps in signature', () => {
  const digestA = 'sha256-' + 'a'.repeat(64);
  const digestB = 'sha256-' + 'b'.repeat(64);
  const bad = {
    format: ATTESTATION_FORMAT,
    version: 1,
    compositionRoot: digestA,
    attestationRoot: digestB,
    subject: { kind: 'composition', compositionRoot: digestA },
    statement: 'mount',
    signature: {
      format: SIGNATURE_FORMAT,
      version: 1,
      attestationRoot: digestB,
      algorithm: 'Ed25519',
      principal: 'agent:alice',
      keyId: 'k1',
      issuedAt: -0,
      expiresAt: 1000,
      signature: Buffer.from(new Uint8Array(64)).toString('base64'),
      signatureRoot: digestA,
    },
  };
  assert.throws(
    () => parseAttestation(bad),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'ATTESTATION_INVALID' &&
      err.path === 'signature.issuedAt'
  );
});
