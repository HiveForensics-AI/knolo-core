import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

test('V5 sync summary creation validates keyringRoot and verification fails closed on null, non-array parents, or inherited fields', () => {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('sync'), meta: {} }],
  });
  const validKeyringRoot = `sha256-${'a'.repeat(64)}`;
  const summary = createKnowledgeSyncSummaryV1(image, validKeyringRoot);
  verifyKnowledgeSyncSummaryV5(image, summary);

  // Invalid keyringRoot digest fails closed.
  assert.throws(
    () => createKnowledgeSyncSummaryV1(image, 'not-a-digest'),
    /Malformed V5 sync keyring root/i
  );

  // Null, array, non-array parents, and inherited prototype summary fail closed cleanly.
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, null),
    /summary root mismatch/i
  );
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, []),
    /summary root mismatch/i
  );
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...summary, parents: null }),
    /summary root mismatch/i
  );
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, Object.create(summary)),
    /summary root mismatch/i
  );
});
