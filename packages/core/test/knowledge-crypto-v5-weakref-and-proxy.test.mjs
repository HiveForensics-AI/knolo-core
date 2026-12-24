import assert from 'node:assert/strict';
import test from 'node:test';
import { signKnowledgeSyncRequestWithEd25519 } from '../dist/index.js';

const FAKE_CRYPTO = {
  subtle: {
    sign: async () => new Uint8Array(64),
  },
};

test('knowledge_crypto_v5 rejects stripped WeakRef, FinalizationRegistry, Error, and revoked Proxy records', async () => {
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  strippedWeakRef.algorithm = 'Ed25519';
  await assert.rejects(
    () => signKnowledgeSyncRequestWithEd25519(strippedWeakRef, {}, FAKE_CRYPTO),
    /V5 sync request must be an object/i
  );

  const strippedFinReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  strippedFinReg.algorithm = 'Ed25519';
  await assert.rejects(
    () => signKnowledgeSyncRequestWithEd25519(strippedFinReg, {}, FAKE_CRYPTO),
    /V5 sync request must be an object/i
  );

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  strippedError.algorithm = 'Ed25519';
  await assert.rejects(
    () => signKnowledgeSyncRequestWithEd25519(strippedError, {}, FAKE_CRYPTO),
    /V5 sync request must be an object/i
  );

  const revoked = Proxy.revocable({ algorithm: 'Ed25519' }, {});
  revoked.revoke();
  await assert.rejects(
    () => signKnowledgeSyncRequestWithEd25519(revoked.proxy, {}, FAKE_CRYPTO),
    /V5 sync request must be an object/i
  );
});
