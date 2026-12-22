import assert from 'node:assert/strict';
import test from 'node:test';
import { authorityEnvelopeRootV1, delegationRootV1 } from '../dist/index.js';

const AUTH_ROOT = 'sha256-' + 'a'.repeat(64);

test('authorityEnvelopeRootV1 and delegationRootV1 reject Object.create(Uint8Array.prototype) forged brands', () => {
  const forgedSig = Object.create(Uint8Array.prototype);
  assert.equal(forgedSig instanceof Uint8Array, true);

  assert.throws(
    () =>
      authorityEnvelopeRootV1({
        version: 1,
        issuer: 'root',
        subject: 'agent',
        authorizationRoot: AUTH_ROOT,
        issuedAt: 100,
        expiresAt: 200,
        algorithm: 'ed25519',
        delegations: [],
        signature: forgedSig,
      }),
    /Malformed|signature/i
  );

  assert.throws(
    () =>
      delegationRootV1({
        version: 1,
        delegator: 'root',
        delegatee: 'agent',
        action: 'query',
        issuedAt: 100,
        expiresAt: 200,
        algorithm: 'ed25519',
        signature: forgedSig,
      }),
    /Malformed|signature/i
  );
});

test('authorityEnvelopeRootV1 snapshots signature bytes via internal slots even when byteOffset/length/Proxy are shadowed', () => {
  const backing = new Uint8Array([0, 11, 22, 33, 44, 0]);
  const expectedSig = new Uint8Array([11, 22, 33, 44]);
  const realSlice = backing.subarray(1, 5);

  // Shadow length and byteOffset on the Uint8Array instance.
  Object.defineProperty(realSlice, 'byteOffset', {
    get() {
      return 99999;
    },
  });
  Object.defineProperty(realSlice, 'length', {
    get() {
      return 0;
    },
  });

  const baseEnvelope = {
    version: 1,
    issuer: 'root',
    subject: 'agent',
    authorizationRoot: AUTH_ROOT,
    issuedAt: 100,
    expiresAt: 200,
    algorithm: 'ed25519',
    delegations: [],
  };

  const expectedRoot = authorityEnvelopeRootV1({
    ...baseEnvelope,
    signature: expectedSig,
  });
  const shadowedRoot = authorityEnvelopeRootV1({
    ...baseEnvelope,
    signature: realSlice,
  });
  assert.equal(shadowedRoot, expectedRoot);
});
