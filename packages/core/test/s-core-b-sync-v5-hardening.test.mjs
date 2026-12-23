import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  syncSummaryRootV1,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('syncSummaryRootV1 and verifyKnowledgeSyncSummaryV5 reject exotic built-ins, -0 sequence, and huge sparse parents', () => {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('v1'), meta: {} }],
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  verifyKnowledgeSyncSummaryV5(image, summary);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedError, summary);

  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, summary);

  for (const exotic of [strippedError, argsObj, new Date(), new Map(), Object.create(summary)]) {
    assert.throws(() => syncSummaryRootV1(exotic));
    assert.throws(() => verifyKnowledgeSyncSummaryV5(image, exotic));
  }

  assert.throws(() => syncSummaryRootV1({ ...summary, sequence: -0 }));
  assert.throws(() => verifyKnowledgeSyncSummaryV5(image, { ...summary, sequence: -0 }));
  assert.throws(() => syncSummaryRootV1({ ...summary, parents: new Array(10_000_000) }));
  assert.throws(() => verifyKnowledgeSyncSummaryV5(image, { ...summary, parents: new Array(10_000_000) }));
});

test('fastForwardKnowledgeImageV5 validates remote bytes via intrinsic TypedArray slots and rejects detached buffers and exotic wrappers', () => {
  const local = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('v1'), meta: {} }],
  });
  const remote = createKnowledgeImageV5({
    parents: [local.commitDigest],
    sequence: local.commit.sequence + 1,
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('v2'), meta: {} }],
  });

  // Valid fast-forward succeeds.
  const ok = fastForwardKnowledgeImageV5(local, remote);
  assert.equal(ok.image.stateRoot, remote.stateRoot);

  // Detached buffer / Uint8Array view rejected cleanly (Node 20.20.2-compatible detach).
  const ab = remote.bytes.buffer.slice(0);
  const detachedView = new Uint8Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => fastForwardKnowledgeImageV5(local, detachedView));
  assert.throws(() => fastForwardKnowledgeImageV5(local, ab));
  assert.throws(() =>
    fastForwardKnowledgeImageV5(local, { ...remote, bytes: detachedView })
  );

  // Forged Uint8Array subclass prototype without internal slot rejected.
  const fakeBytes = Object.create(Uint8Array.prototype);
  assert.throws(() =>
    fastForwardKnowledgeImageV5(local, { ...remote, bytes: fakeBytes })
  );

  // Prototype-stripped Error impersonating remote image rejected.
  const strippedRemote = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedRemote, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedRemote, remote);
  assert.throws(() => fastForwardKnowledgeImageV5(local, strippedRemote));
});
