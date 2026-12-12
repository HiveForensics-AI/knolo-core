import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  knowledgeCommitStateV1,
  knowledgeObjectIdV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';
import { runCapsuleConformance } from '../../../conformance/capsule/v1/run.mjs';

function makeTwoObjectImage() {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('alpha'), meta: {} },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('beta'),
        meta: { label: 'b' },
      },
    ],
  });
}

test('KIP-0029 exchange capsule conformance', async () => {
  await runCapsuleConformance();
});

test('KIP-0029 decodeKnowledgeCapsuleV1 rejects non-1 commit.version and duplicate commit.parents on wire', () => {
  const image = makeTwoObjectImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[1].id, image.objects[0].id],
  });
  const wire = encodeKnowledgeCapsuleV1(capsule);

  // Valid multi-object capsule round-trips cleanly.
  const roundTripped = verifyKnowledgeCapsuleV1(
    decodeKnowledgeCapsuleV1(wire),
    image.stateRoot
  );
  assert.equal(roundTripped.objects.length, 2);

  // Tampering commit.version in canonical CBOR must fail decode rather than
  // silently rewriting version to 1 and passing verification.
  for (const badVersion of [0, 2, '1', null]) {
    const raw = decodeCanonicalCbor(wire);
    raw.commit.version = badVersion;
    const tampered = canonicalCbor(raw);
    assert.throws(
      () => decodeKnowledgeCapsuleV1(tampered),
      /commit version|integer/i,
      `expected decode rejection for commit.version=${String(badVersion)}`
    );
  }

  // Duplicate commit.parents on wire must fail closed.
  const dupParent = `sha256-${'22'.repeat(32)}`;
  const rawDup = decodeCanonicalCbor(wire);
  rawDup.commit.parents = [dupParent, dupParent];
  assert.throws(
    () => decodeKnowledgeCapsuleV1(canonicalCbor(rawDup)),
    /commit parents/i
  );
});

test('KIP-0029 verifyKnowledgeCapsuleV1 rejects duplicate or unsorted selected objects and malformed commit or object fields', () => {
  const image = makeTwoObjectImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id, image.objects[1].id],
  });
  const [first, second] = capsule.objects;
  assert.ok(first.id < second.id);

  const wire = encodeKnowledgeCapsuleV1(capsule);

  // Duplicate selected objects must fail closed (direct, encode, and wire decode + verify).
  const duplicated = { ...capsule, objects: [first, first] };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(duplicated, image.stateRoot),
    /repeated/i
  );
  assert.throws(() => encodeKnowledgeCapsuleV1(duplicated), /repeated/i);
  const rawDupObjects = decodeCanonicalCbor(wire);
  rawDupObjects.objects = [rawDupObjects.objects[0], rawDupObjects.objects[0]];
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        decodeKnowledgeCapsuleV1(canonicalCbor(rawDupObjects)),
        image.stateRoot
      ),
    /repeated/i
  );

  // Unsorted selected objects must fail closed (direct, encode, and wire decode + verify).
  const unsorted = { ...capsule, objects: [second, first] };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(unsorted, image.stateRoot),
    /sorted/i
  );
  assert.throws(() => encodeKnowledgeCapsuleV1(unsorted), /sorted/i);
  const rawUnsortedObjects = decodeCanonicalCbor(wire);
  rawUnsortedObjects.objects = [
    rawUnsortedObjects.objects[1],
    rawUnsortedObjects.objects[0],
  ];
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        decodeKnowledgeCapsuleV1(canonicalCbor(rawUnsortedObjects)),
        image.stateRoot
      ),
    /sorted/i
  );

  // Malformed commit invariants must fail closed even when stateRoot matches.
  const badCommitVersion = { ...capsule.commit, version: 2 };
  const badVersionRoot = knowledgeCommitStateV1(badCommitVersion).stateRoot;
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: badCommitVersion, stateRoot: badVersionRoot },
        badVersionRoot
      ),
    /commit version/i
  );

  const dupParent = `sha256-${'33'.repeat(32)}`;
  const badCommitParents = {
    ...capsule.commit,
    parents: [dupParent, dupParent],
  };
  const badParentsRoot = knowledgeCommitStateV1(badCommitParents).stateRoot;
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: badCommitParents, stateRoot: badParentsRoot },
        badParentsRoot
      ),
    /commit parents/i
  );

  const badCommitSeq = { ...capsule.commit, sequence: 0 };
  const badSeqRoot = knowledgeCommitStateV1(badCommitSeq).stateRoot;
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: badCommitSeq, stateRoot: badSeqRoot },
        badSeqRoot
      ),
    /integer/i
  );

  const badCommitActor = { ...capsule.commit, actor: '' };
  const badActorRoot = knowledgeCommitStateV1(badCommitActor).stateRoot;
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: badCommitActor, stateRoot: badActorRoot },
        badActorRoot
      ),
    /text/i
  );

  // Non-record object.meta and non-Uint8Array object.bytes must fail closed.
  const badMetaObj = {
    kind: 'metadata',
    bytes: new TextEncoder().encode('x'),
    meta: null,
  };
  badMetaObj.id = knowledgeObjectIdV1(badMetaObj);
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objects: [badMetaObj] },
        image.stateRoot
      ),
    /map/i
  );

  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...first, bytes: 'not-bytes' }],
        },
        image.stateRoot
      ),
    /object bytes/i
  );
});
