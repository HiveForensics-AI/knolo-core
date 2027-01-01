import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

test('V5 sync summary creation and verification reject malformed keyringRoot, non-array parents, and inherited fields', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('base'),
        meta: {},
      },
    ],
  });

  const valid = createKnowledgeSyncSummaryV1(image);
  verifyKnowledgeSyncSummaryV5(image, valid);

  const validWithKeyring = createKnowledgeSyncSummaryV1(
    image,
    'sha256-' + 'a'.repeat(64)
  );
  verifyKnowledgeSyncSummaryV5(image, validWithKeyring);

  // Malformed keyringRoot strings or null must be rejected at creation time.
  assert.throws(
    () => createKnowledgeSyncSummaryV1(image, 'not-a-digest'),
    /keyring root/i
  );
  assert.throws(
    () => createKnowledgeSyncSummaryV1(image, 'sha256-' + 'A'.repeat(64)),
    /keyring root/i
  );
  assert.throws(
    () => createKnowledgeSyncSummaryV1(image, null),
    /keyring root/i
  );

  // Forged keyringRoot: null must not collide with an omitted keyringRoot during verification.
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, keyringRoot: null }),
    /keyring root|summary root mismatch/i
  );

  // Prototype-inherited summary fields must fail closed.
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, Object.create(valid)),
    /summary root mismatch/i
  );

  // Malformed summary shapes or non-array parents must fail with summary root mismatch, not TypeError.
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, null),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /summary root mismatch/i.test(err.message)
  );
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, parents: 'not-an-array' }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /summary root mismatch/i.test(err.message)
  );
});
