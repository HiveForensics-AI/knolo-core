import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  KnowledgeImageStoreV5,
  syncSummaryRootV1,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

test('fastForwardKnowledgeImageV5 accepts cross-realm remote image bytes and copies via internal TypedArray slots', () => {
  const base = createKnowledgeImageV5({ objects: [] });
  const store = new KnowledgeImageStoreV5(base);
  const tx = store.beginTransaction({ actor: 'writer' });
  tx.addObject({
    kind: 'chunk',
    bytes: new TextEncoder().encode('hello fast-forward'),
    meta: {},
  });
  const next = tx.commit();

  // Cross-realm Uint8Array on remote.bytes must be accepted (not rejected by instanceof).
  const crossBytes = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(next.bytes),
  });
  assert.equal(crossBytes instanceof Uint8Array, false);
  const adoptedCross = fastForwardKnowledgeImageV5(base, {
    ...next,
    bytes: crossBytes,
  });
  assert.equal(adoptedCross.image.stateRoot, next.stateRoot);

  // Shadowed buffer/byteOffset/byteLength/Symbol.iterator on remote.bytes must not bypass internal slots.
  const shadowedBytes = new Uint8Array(next.bytes);
  let iteratorCalls = 0;
  Object.defineProperty(shadowedBytes, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowedBytes, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(shadowedBytes, Symbol.iterator, {
    value() {
      iteratorCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });
  const adoptedShadowed = fastForwardKnowledgeImageV5(base, {
    ...next,
    bytes: shadowedBytes,
  });
  assert.equal(iteratorCalls, 0);
  assert.equal(adoptedShadowed.image.stateRoot, next.stateRoot);
});

test('verifyKnowledgeSyncSummaryV5 and syncSummaryRootV1 reject non-plain prototypes, sparse parents, and -0 sequence', () => {
  const image = createKnowledgeImageV5({ objects: [] });
  const valid = createKnowledgeSyncSummaryV1(image);

  // Non-plain prototype carrying all own fields is rejected.
  const customProto = Object.assign(Object.create({ tag: 'custom' }), valid);
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, customProto),
    /mismatch/i
  );
  assert.throws(() => syncSummaryRootV1(customProto), /Malformed/i);

  // Sparse parents array is rejected.
  const sparseParents = new Array(1);
  assert.throws(
    () =>
      verifyKnowledgeSyncSummaryV5(image, { ...valid, parents: sparseParents }),
    /mismatch/i
  );
  assert.throws(
    () => syncSummaryRootV1({ ...valid, parents: sparseParents }),
    /Malformed/i
  );

  // Negative zero sequence is rejected.
  assert.throws(
    () => verifyKnowledgeSyncSummaryV5(image, { ...valid, sequence: -0 }),
    /mismatch/i
  );
  assert.throws(
    () => syncSummaryRootV1({ ...valid, sequence: -0 }),
    /Malformed/i
  );
});
