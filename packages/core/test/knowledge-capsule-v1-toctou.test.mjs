import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  knowledgeCommitStateV1,
  knowledgeObjectRootV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'capsule-toctou-test',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('alpha'),
        meta: { count: 0, nested: { tag: 'a' } },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('beta'),
        meta: { count: 1 },
      },
    ],
  });
}

test('verifyKnowledgeCapsuleV1 snapshots stateRoot, commit, objectIds, and objects once to block getter TOCTOU', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id, image.objects[1].id],
  });

  // 1. stateRoot getter tries to return expectedStateRoot for digest/expected checks
  //    and a different commit's stateRoot for the commit-state comparison.
  const otherCommit = { ...capsule.commit, actor: 'other-actor' };
  const otherStateRoot = knowledgeCommitStateV1(otherCommit).stateRoot;
  let stateRootReads = 0;
  const forgedStateRootCapsule = { ...capsule, commit: otherCommit };
  Object.defineProperty(forgedStateRootCapsule, 'stateRoot', {
    enumerable: true,
    get() {
      stateRootReads += 1;
      return stateRootReads === 2 ? otherStateRoot : image.stateRoot;
    },
  });
  assert.throws(
    () => verifyKnowledgeCapsuleV1(forgedStateRootCapsule, image.stateRoot),
    /state root mismatch/i
  );
  assert.equal(stateRootReads, 1);

  // 2. commit getter tries to return a valid commit for validation and an
  //    invalid commit (sequence: 0) matching expectedStateRoot for hashing.
  const badCommit = { ...capsule.commit, sequence: 0 };
  const badRoot = knowledgeCommitStateV1(badCommit).stateRoot;
  let commitReads = 0;
  const forgedCommitCapsule = { ...capsule, stateRoot: badRoot };
  Object.defineProperty(forgedCommitCapsule, 'commit', {
    enumerable: true,
    get() {
      commitReads += 1;
      return commitReads === 1 ? capsule.commit : badCommit;
    },
  });
  assert.throws(
    () => verifyKnowledgeCapsuleV1(forgedCommitCapsule, badRoot),
    /state root mismatch/i
  );
  assert.equal(commitReads, 1);

  // 3. objectIds getter tries to swap from sorted to unsorted after sortedness check.
  const unsortedIds = [capsule.objectIds[1], capsule.objectIds[0]];
  const unsortedCommit = {
    ...capsule.commit,
    objectRoot: knowledgeObjectRootV1(unsortedIds),
  };
  const unsortedRoot = knowledgeCommitStateV1(unsortedCommit).stateRoot;
  let objectIdsReads = 0;
  const forgedIdsCapsule = {
    ...capsule,
    stateRoot: unsortedRoot,
    commit: unsortedCommit,
  };
  Object.defineProperty(forgedIdsCapsule, 'objectIds', {
    enumerable: true,
    get() {
      objectIdsReads += 1;
      return objectIdsReads <= 4 ? capsule.objectIds : unsortedIds;
    },
  });
  assert.throws(
    () => verifyKnowledgeCapsuleV1(forgedIdsCapsule, unsortedRoot),
    /object root mismatch/i
  );
  assert.equal(objectIdsReads, 1);

  // 4. object.meta getter tries to swap from 0 to -0 between validation and hashing.
  let metaReads = 0;
  const forgedMetaObj = { ...capsule.objects[0] };
  Object.defineProperty(forgedMetaObj, 'meta', {
    enumerable: true,
    get() {
      metaReads += 1;
      return metaReads === 1
        ? { count: 0, nested: { tag: 'a' } }
        : { count: -0, nested: { tag: 'a' } };
    },
  });
  const forgedMetaCapsule = {
    ...capsule,
    objects: [forgedMetaObj, capsule.objects[1]],
  };
  const verifiedFromGetter = verifyKnowledgeCapsuleV1(
    forgedMetaCapsule,
    image.stateRoot
  );
  assert.equal(metaReads, 1);
  assert.equal(Object.is(verifiedFromGetter.objects[0].meta.count, 0), true);

  // Mutating caller-owned buffers/metadata after verification must not affect
  // the returned verified snapshot.
  const inputBytes = new Uint8Array(capsule.objects[0].bytes);
  const inputMeta = { count: 0, nested: { tag: 'a' } };
  const inputIds = [...capsule.objectIds];
  const isolated = verifyKnowledgeCapsuleV1(
    {
      ...capsule,
      objectIds: inputIds,
      objects: [
        { ...capsule.objects[0], bytes: inputBytes, meta: inputMeta },
        capsule.objects[1],
      ],
    },
    image.stateRoot
  );
  inputBytes[0] ^= 0xff;
  inputMeta.nested.tag = 'mutated';
  inputIds.reverse();
  assert.deepEqual(isolated.objects[0].bytes, capsule.objects[0].bytes);
  assert.equal(isolated.objects[0].meta.nested.tag, 'a');
  assert.deepEqual(isolated.objectIds, capsule.objectIds);
});

test('encodeKnowledgeCapsuleV1 encodes the verified snapshot rather than re-reading getter-backed capsule fields', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  let stateRootReads = 0;
  let versionReads = 0;
  let nestedTagReads = 0;
  const getterObj = {
    ...capsule.objects[0],
    meta: {
      count: 0,
      nested: {
        get tag() {
          nestedTagReads += 1;
          return nestedTagReads === 1 ? 'a' : 'tampered';
        },
      },
    },
  };
  const getterCapsule = { ...capsule, objects: [getterObj] };
  Object.defineProperty(getterCapsule, 'stateRoot', {
    enumerable: true,
    get() {
      stateRootReads += 1;
      return stateRootReads === 1
        ? capsule.stateRoot
        : `sha256-${'ff'.repeat(32)}`;
    },
  });
  Object.defineProperty(getterCapsule, 'version', {
    enumerable: true,
    get() {
      versionReads += 1;
      return versionReads === 1 ? 1 : 99;
    },
  });

  const wire = encodeKnowledgeCapsuleV1(getterCapsule);
  assert.equal(stateRootReads, 1);
  assert.equal(versionReads, 1);
  assert.equal(nestedTagReads, 1);

  const decoded = decodeKnowledgeCapsuleV1(wire);
  const verified = verifyKnowledgeCapsuleV1(decoded, image.stateRoot);
  assert.equal(verified.stateRoot, image.stateRoot);
  assert.equal(verified.objects[0].meta.nested.tag, 'a');
});

test('verifyKnowledgeCapsuleV1 rejects fake or detached Uint8Array in object bytes and metadata', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  const fakeBytes = Object.create(Uint8Array.prototype);
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], bytes: fakeBytes }],
        },
        image.stateRoot
      ),
    /object bytes/i
  );

  const buf = new ArrayBuffer(4);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], bytes: detached }],
        },
        image.stateRoot
      ),
    /object bytes/i
  );

  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], meta: { raw: detached } }],
        },
        image.stateRoot
      ),
    /metadata/i
  );
});
