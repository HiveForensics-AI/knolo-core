import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  fastForwardKnowledgeImageV5,
} from '../dist/index.js';

function makeImage(text, baseImage) {
  return createKnowledgeImageV5({
    baseImage,
    actor: text,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: { text } },
    ],
  });
}

test('fastForwardKnowledgeImageV5 rejects mismatched remote bytes and tampered in-memory commit metadata', () => {
  const base = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} },
    ],
  });
  const child = makeImage('child', base);
  const unrelated = makeImage('unrelated', undefined);

  // Remote KnowledgeImageV5 claims child's stateRoot/commitDigest/commit,
  // but carries unrelated image bytes.
  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...child,
        bytes: unrelated.bytes,
      }),
    /does not match its bytes/i
  );

  // Remote KnowledgeImageV5 carries unrelated bytes and matching roots,
  // but forged in-memory commit metadata pretending to descend from base.
  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...unrelated,
        commit: child.commit,
      }),
    /direct remote-ahead/i
  );

  // Non-buffer bytes on a KnowledgeImageV5-shaped object must fail cleanly.
  assert.throws(
    () =>
      fastForwardKnowledgeImageV5(base, {
        ...child,
        bytes: 50_000_000,
      }),
    /remote knowledge image bytes/i
  );
});

test('fastForwardKnowledgeImageV5 snapshots remote bytes once against getter and buffer-mutation TOCTOU', () => {
  const base = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} },
    ],
  });
  const child = makeImage('child', base);
  const unrelated = makeImage('unrelated', undefined);

  // Getter on remote.bytes must only be read once.
  let bytesReads = 0;
  const getterRemote = {
    ...child,
    get bytes() {
      bytesReads += 1;
      return bytesReads === 1 ? child.bytes : unrelated.bytes;
    },
  };
  const fromGetter = fastForwardKnowledgeImageV5(base, getterRemote);
  assert.equal(bytesReads, 1);
  assert.equal(fromGetter.image.stateRoot, child.stateRoot);
  assert.equal(fromGetter.image.commitDigest, child.commitDigest);
  assert.equal(fromGetter.plan.remote.stateRoot, child.stateRoot);

  // Mutating a raw Uint8Array remoteInput during comparison must not alter result.image.
  const mutableRemoteBytes = child.bytes.slice();
  const mutatingLocal = {
    ...base,
    get objects() {
      mutableRemoteBytes.set(
        unrelated.bytes.subarray(0, mutableRemoteBytes.length)
      );
      return base.objects;
    },
  };
  const fromBytes = fastForwardKnowledgeImageV5(
    mutatingLocal,
    mutableRemoteBytes
  );
  assert.equal(fromBytes.image.stateRoot, child.stateRoot);
  assert.equal(fromBytes.image.commitDigest, child.commitDigest);
  assert.equal(fromBytes.plan.remote.stateRoot, child.stateRoot);
});
