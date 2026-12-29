import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareKnowledgeSyncImagesV5,
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  syncSummaryRootV1,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

function makeImage(label, baseImage) {
  return createKnowledgeImageV5({
    ...(baseImage ? { baseImage } : {}),
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(label), meta: {} },
    ],
  });
}

test('forged KnowledgeImageV5 objects with mismatched roots or missing bytes are rejected across sync helpers', () => {
  const base = makeImage('base');
  const child = makeImage('child', base);
  const unrelated = makeImage('unrelated');

  // Spoofed local image wraps `unrelated.bytes` while claiming `base`'s roots
  // and commitDigest so fast-forward would accept `child` onto an unrelated store.
  const spoofedLocal = {
    ...base,
    bytes: unrelated.bytes,
  };

  assert.throws(
    () => createKnowledgeSyncSummaryV1(spoofedLocal),
    /does not match its bytes/i
  );
  assert.throws(
    () => compareKnowledgeSyncImagesV5(spoofedLocal, child),
    /does not match its bytes/i
  );
  assert.throws(
    () => fastForwardKnowledgeImageV5(spoofedLocal, child),
    /does not match its bytes/i
  );

  // Completely fabricated image without bytes cannot pass verifyKnowledgeSyncSummaryV5.
  const fakeSummaryBody = {
    version: 1,
    stateRoot: base.stateRoot,
    commitDigest: base.commitDigest,
    sequence: base.commit.sequence,
    parents: [...base.commit.parents],
    objectRoot: base.commit.objectRoot,
    eventRoot: base.commit.eventRoot,
  };
  const fakeSummary = {
    ...fakeSummaryBody,
    summaryRoot: syncSummaryRootV1(fakeSummaryBody),
  };
  const byteslessImage = {
    stateRoot: base.stateRoot,
    commitDigest: base.commitDigest,
    commit: base.commit,
    objects: base.objects,
    events: base.events,
  };
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(byteslessImage, fakeSummary),
    /Malformed V5 remote knowledge image bytes/i
  );

  // Legitimate mounted images continue to pass.
  const validSummary = createKnowledgeSyncSummaryV1(base);
  verifyKnowledgeSyncSummaryV5(base, validSummary);
  const ff = fastForwardKnowledgeImageV5(base, child);
  assert.equal(ff.plan.relation, 'remote-ahead');
  assert.equal(ff.image.stateRoot, child.stateRoot);
});

test('revoked proxies and throwing getters on summary fail closed in verifyKnowledgeSyncSummaryV5', () => {
  const base = makeImage('base');
  const { proxy: revoked, revoke } = Proxy.revocable(
    createKnowledgeSyncSummaryV1(base),
    {}
  );
  revoke();
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(base, revoked),
    /V5 sync summary root mismatch/i
  );

  const throwingSummary = {
    ...createKnowledgeSyncSummaryV1(base),
    get stateRoot() {
      throw new RangeError('boom');
    },
  };
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(base, throwingSummary),
    /V5 sync summary root mismatch/i
  );

  const { proxy: revokedParents, revoke: revokeParents } = Proxy.revocable(
    [],
    {}
  );
  revokeParents();
  assert.throws(
    () =>
      verifyKnowledgeSyncSummaryV5(base, {
        ...createKnowledgeSyncSummaryV1(base),
        parents: revokedParents,
      }),
    /V5 sync summary root mismatch/i
  );

  const { proxy: revokedBytes, revoke: revokeBytes } = Proxy.revocable(
    base.bytes,
    {}
  );
  revokeBytes();
  assert.throws(
    () => createKnowledgeSyncSummaryV1({ ...base, bytes: revokedBytes }),
    /Malformed V5 remote knowledge image bytes/i
  );
});
