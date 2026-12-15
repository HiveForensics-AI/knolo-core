import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/knowledge_crypto_v5.js';

test('verifyKnowledgeKeyRotationWithEd25519 and applyKnowledgeKeyRotationWithEd25519 reject invalid now timestamps', async () => {
  const dummyKeyring = { keys: [], rotations: [] };
  const dummyRecord = {};

  for (const badNow of [
    Number.NaN,
    -1,
    -0,
    1.5,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    await assert.rejects(
      () =>
        verifyKnowledgeKeyRotationWithEd25519(
          dummyKeyring,
          dummyRecord,
          badNow
        ),
      /non-negative safe integer/
    );
    await assert.rejects(
      () =>
        applyKnowledgeKeyRotationWithEd25519(dummyKeyring, dummyRecord, badNow),
      /non-negative safe integer/
    );
  }
});
