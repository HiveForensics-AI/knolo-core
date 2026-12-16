import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeKnowledgeCapsuleV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'capsule-hardening-test',
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('capsule hardening payload'),
        meta: { path: 'docs/capsule.md' },
      },
    ],
  });
}

test('asDigest rejects non-hex, signed, whitespace-padded, and uppercase digests in capsule decode and verify', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });
  const baseHex = image.stateRoot.slice('sha256-'.length);
  const badDigests = [
    `sha256-0z${baseHex.slice(2)}`,
    `sha256--1${baseHex.slice(2)}`,
    `sha256-+1${baseHex.slice(2)}`,
    `sha256- 0${baseHex.slice(2)}`,
    `sha256-${baseHex.toUpperCase()}`,
  ];

  for (const badDigest of badDigests) {
    assert.throws(
      () =>
        verifyKnowledgeCapsuleV1(
          {
            ...capsule,
            stateRoot: badDigest,
          },
          badDigest
        ),
      /digest/i,
      `verifyKnowledgeCapsuleV1 should reject ${badDigest}`
    );

    const raw = {
      ...capsule,
      stateRoot: badDigest,
    };
    assert.throws(
      () => decodeKnowledgeCapsuleV1(canonicalCbor(raw)),
      /digest/i,
      `decodeKnowledgeCapsuleV1 should reject ${badDigest}`
    );
  }
});

test('verifyKnowledgeCapsuleV1 rejects bigint commit version and sequence on in-memory capsules', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          commit: {
            ...capsule.commit,
            version: 1n,
          },
        },
        image.stateRoot
      ),
    /integer/i
  );

  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          commit: {
            ...capsule.commit,
            sequence: BigInt(capsule.commit.sequence),
          },
        },
        image.stateRoot
      ),
    /integer/i
  );
});

test('decodeKnowledgeCapsuleV1 requires Uint8Array input', () => {
  for (const badBytes of [null, undefined, 'not-bytes', [], {}, 123]) {
    assert.throws(
      () => decodeKnowledgeCapsuleV1(badBytes),
      /Malformed V5 exchange capsule bytes/i
    );
  }
});

test('createKnowledgeCapsuleV1 validates plain records and Uint8Array object bytes before allocating', () => {
  const image = makeImage();
  const validId = image.objects[0].id;

  assert.throws(
    () =>
      createKnowledgeCapsuleV1(Object.create({ image, objectIds: [validId] })),
    /Malformed V5 exchange capsule input/i
  );

  assert.throws(
    () =>
      createKnowledgeCapsuleV1({
        image: { ...image, objects: null },
        objectIds: [validId],
      }),
    /Malformed V5 exchange capsule input/i
  );

  // Must reject non-Uint8Array object.bytes instead of passing a huge integer or null to new Uint8Array(...)
  for (const badBytes of [1e9, null, 'hello', [1, 2, 3]]) {
    const poisonedImage = {
      ...image,
      objects: image.objects.map((object) => ({
        ...object,
        bytes: badBytes,
      })),
    };
    assert.throws(
      () =>
        createKnowledgeCapsuleV1({
          image: poisonedImage,
          objectIds: [validId],
        }),
      /Malformed V5 exchange capsule object/i
    );
  }
});
