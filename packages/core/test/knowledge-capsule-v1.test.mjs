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
  for (const [badVersion, expected] of [
    [0, /commit version/i],
    [2, /commit version/i],
    ['1', /integer/i],
    [null, /integer/i],
  ]) {
    const raw = decodeCanonicalCbor(wire);
    raw.commit.version = badVersion;
    const tampered = canonicalCbor(raw);
    assert.throws(
      () => decodeKnowledgeCapsuleV1(tampered),
      expected,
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

test('KIP-0029 rejects forged __proto__ commit views, non-plain metadata or views, sparse digest lists, and >64 selections', () => {
  // 1. Forged __proto__ entry in commit.views on the CBOR wire must be
  // preserved as an own property on decode and fail stateRoot verification
  // (rather than being silently dropped via Object.prototype.__proto__).
  for (const views of [undefined, {}]) {
    const img = createKnowledgeImageV5({
      objects: [
        {
          kind: 'metadata',
          bytes: new TextEncoder().encode('alpha'),
          meta: {},
        },
      ],
      ...(views === undefined ? {} : { views }),
    });
    const cap = createKnowledgeCapsuleV1({
      image: img,
      objectIds: [img.objects[0].id],
    });
    const wire = encodeKnowledgeCapsuleV1(cap);
    const raw = decodeCanonicalCbor(wire);
    Object.defineProperty(raw.commit.views, '__proto__', {
      value: `sha256-${'ff'.repeat(32)}`,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const decoded = decodeKnowledgeCapsuleV1(canonicalCbor(raw));
    assert.equal(Object.getPrototypeOf(decoded.commit.views), Object.prototype);
    assert.equal(
      Object.prototype.hasOwnProperty.call(decoded.commit.views, '__proto__'),
      true
    );
    assert.throws(
      () => verifyKnowledgeCapsuleV1(decoded, img.stateRoot),
      /state root mismatch/i
    );
  }

  // 2. Non-plain objects (Map, Date, Set, RegExp, custom prototype) in
  // object.meta or commit.views must fail closed instead of hashing as {}.
  const emptyMetaImage = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('plain'), meta: {} },
    ],
    views: {},
  });
  const emptyMetaCapsule = createKnowledgeCapsuleV1({
    image: emptyMetaImage,
    objectIds: [emptyMetaImage.objects[0].id],
  });
  const [plainObj] = emptyMetaCapsule.objects;

  // Valid null-prototype plain record in object.meta still passes.
  const nullProtoMeta = Object.create(null);
  assert.equal(
    verifyKnowledgeCapsuleV1(
      {
        ...emptyMetaCapsule,
        objects: [{ ...plainObj, meta: nullProtoMeta }],
      },
      emptyMetaImage.stateRoot
    ).stateRoot,
    emptyMetaImage.stateRoot
  );

  for (const nonPlain of [
    new Map([['injected', 'evil']]),
    new Date(),
    new Set(['x']),
    /abc/,
    Object.create({ inherited: 'sneaky' }),
  ]) {
    assert.throws(
      () =>
        verifyKnowledgeCapsuleV1(
          {
            ...emptyMetaCapsule,
            objects: [{ ...plainObj, meta: nonPlain }],
          },
          emptyMetaImage.stateRoot
        ),
      /map/i
    );
    assert.throws(
      () =>
        verifyKnowledgeCapsuleV1(
          {
            ...emptyMetaCapsule,
            commit: { ...emptyMetaCapsule.commit, views: nonPlain },
          },
          emptyMetaImage.stateRoot
        ),
      /map/i
    );
  }

  // Nested non-CBOR values inside object.meta must also fail closed instead of
  // silently encoding as {} in canonicalCbor().
  const nestedImage = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('nested'),
        meta: { nested: {} },
      },
    ],
  });
  const nestedCapsule = createKnowledgeCapsuleV1({
    image: nestedImage,
    objectIds: [nestedImage.objects[0].id],
  });
  const [nestedObj] = nestedCapsule.objects;
  const sparseMetaArr = new Array(1);
  for (const badNested of [
    { nested: new Map([['evil', 'data']]) },
    { nested: new Date() },
    { nested: () => 'fn' },
    { nested: Symbol('s') },
    { nested: Number.NaN },
    { nested: sparseMetaArr },
    { nested: 1n << 64n },
  ]) {
    assert.throws(
      () =>
        verifyKnowledgeCapsuleV1(
          {
            ...nestedCapsule,
            objects: [{ ...nestedObj, meta: badNested }],
          },
          nestedImage.stateRoot
        ),
      /metadata/i
    );
  }

  // 3. Sparse arrays in objectIds or commit.parents fail with a capsule error.
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...emptyMetaCapsule, objectIds: new Array(1) },
        emptyMetaImage.stateRoot
      ),
    /text/i
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...emptyMetaCapsule,
          commit: { ...emptyMetaCapsule.commit, parents: new Array(1) },
        },
        emptyMetaImage.stateRoot
      ),
    /text/i
  );

  // 4. Empty image and 64 vs 65 selected objects boundary.
  const emptyImage = createKnowledgeImageV5({ objects: [] });
  const emptyCapsule = createKnowledgeCapsuleV1({
    image: emptyImage,
    objectIds: [],
  });
  const emptyRoundTrip = verifyKnowledgeCapsuleV1(
    decodeKnowledgeCapsuleV1(encodeKnowledgeCapsuleV1(emptyCapsule)),
    emptyImage.stateRoot
  );
  assert.equal(emptyRoundTrip.objects.length, 0);
  assert.equal(emptyRoundTrip.objectIds.length, 0);

  const manyImage = createKnowledgeImageV5({
    objects: Array.from({ length: 65 }, (_, i) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(`item-${i}`),
      meta: { index: i },
    })),
  });
  const maxCapsule = createKnowledgeCapsuleV1({
    image: manyImage,
    objectIds: manyImage.objects.slice(0, 64).map((o) => o.id),
  });
  assert.equal(
    verifyKnowledgeCapsuleV1(
      decodeKnowledgeCapsuleV1(encodeKnowledgeCapsuleV1(maxCapsule)),
      manyImage.stateRoot
    ).objects.length,
    64
  );
  assert.throws(
    () =>
      createKnowledgeCapsuleV1({
        image: manyImage,
        objectIds: manyImage.objects.map((o) => o.id),
      }),
    /at most 64/i
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...maxCapsule, objects: manyImage.objects },
        manyImage.stateRoot
      ),
    /at most 64/i
  );
});

test('KIP-0029 rejects extra capsule/object keys, negative-zero metadata, and malformed create/encode inputs', () => {
  const image = makeTwoObjectImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });
  const [selected] = capsule.objects;

  // Extra top-level capsule fields must fail verification and encoding.
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, extra: 'injected' },
        image.stateRoot
      ),
    /capsule fields/i
  );
  assert.throws(
    () => encodeKnowledgeCapsuleV1({ ...capsule, extra: 'injected' }),
    /capsule fields/i
  );

  // Extra fields on selected capsule objects must also fail closed.
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...selected, injected: true }],
        },
        image.stateRoot
      ),
    /capsule fields/i
  );

  // Negative zero in object metadata must fail closed.
  const zeroImage = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('zero'),
        meta: { count: 0 },
      },
    ],
  });
  const zeroCapsule = createKnowledgeCapsuleV1({
    image: zeroImage,
    objectIds: [zeroImage.objects[0].id],
  });
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...zeroCapsule,
          objects: [{ ...zeroCapsule.objects[0], meta: { count: -0 } }],
        },
        zeroImage.stateRoot
      ),
    /metadata/i
  );

  // Malformed non-object inputs to create/encode fail with structured capsule errors.
  assert.throws(() => encodeKnowledgeCapsuleV1(null), /exchange capsule/i);
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: 'not-an-array' }),
    /exchange capsule/i
  );
});
