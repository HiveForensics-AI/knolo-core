import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

function makeImage(label = 'base') {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode(label), meta: {} },
    ],
  });
}

test('createKnowledgeSyncSummaryV1 and verifyKnowledgeSyncSummaryV5 name which field failed', () => {
  const image = makeImage();
  const valid = createKnowledgeSyncSummaryV1(image);
  const digestA = 'sha256-' + 'a'.repeat(64);
  const digestB = 'sha256-' + 'b'.repeat(64);

  assert.throws(
    () => createKnowledgeSyncSummaryV1(image, 'not-a-digest'),
    /Malformed V5 sync keyring root\. keyringRoot must be a sha256 digest\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, null),
    /V5 sync summary root mismatch\. summary must be an object\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, keyringRoot: 'bad' }),
    /Malformed V5 sync keyring root\. keyringRoot must be a sha256 digest\./
  );

  const inherited = Object.create({ keyringRoot: digestA });
  Object.assign(inherited, valid);
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, inherited),
    /V5 sync summary root mismatch\. keyringRoot must be an own property\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, parents: 'nope' }),
    /V5 sync summary root mismatch\. parents must be an array\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, version: 2 }),
    /V5 sync summary root mismatch\. version must be 1\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, stateRoot: digestA }),
    /V5 sync summary root mismatch\. stateRoot does not match the image\./
  );

  assert.throws(
    () =>
      verifyKnowledgeSyncSummaryV5(image, { ...valid, commitDigest: digestA }),
    /V5 sync summary root mismatch\. commitDigest does not match the image\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, sequence: 99 }),
    /V5 sync summary root mismatch\. sequence does not match the image\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, parents: [digestA] }),
    /V5 sync summary root mismatch\. parents does not match the image\./
  );

  assert.throws(
    () =>
      verifyKnowledgeSyncSummaryV5(image, { ...valid, objectRoot: digestA }),
    /V5 sync summary root mismatch\. objectRoot does not match the image\./
  );

  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, eventRoot: digestA }),
    /V5 sync summary root mismatch\. eventRoot does not match the image\./
  );

  assert.throws(
    () =>
      verifyKnowledgeSyncSummaryV5(image, { ...valid, summaryRoot: digestB }),
    /V5 sync summary root mismatch\. summaryRoot does not match the summary fields\./
  );
});

test('fastForwardKnowledgeImageV5 explains keyring root and remote image byte mismatches', () => {
  const base = makeImage('base');
  const other = makeImage('other');
  const digestA = 'sha256-' + 'a'.repeat(64);
  const digestB = 'sha256-' + 'b'.repeat(64);

  assert.throws(
    () => fastForwardKnowledgeImageV5(base, other, digestA, undefined),
    /V5 fast-forward keyring roots do not match\. remoteKeyringRoot is missing\./
  );
  assert.throws(
    () => fastForwardKnowledgeImageV5(base, other, undefined, digestB),
    /V5 fast-forward keyring roots do not match\. localKeyringRoot is missing\./
  );
  assert.throws(
    () => fastForwardKnowledgeImageV5(base, other, digestA, digestB),
    /V5 fast-forward keyring roots do not match\. localKeyringRoot and remoteKeyringRoot differ\./
  );

  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...other,
        bytes: 'not-bytes',
      }),
    /Malformed V5 remote knowledge image bytes\. bytes must be a Uint8Array, ArrayBuffer, or SharedArrayBuffer\./
  );

  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...other,
        stateRoot: digestA,
      }),
    /V5 fast-forward remote image does not match its bytes\. stateRoot does not match image bytes\./
  );

  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...other,
        commitDigest: digestB,
      }),
    /V5 fast-forward remote image does not match its bytes\. commitDigest does not match image bytes\./
  );
});
