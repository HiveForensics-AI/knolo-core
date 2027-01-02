import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

function makeImage() {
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

function makeCapsule(image = makeImage()) {
  return createKnowledgeCapsuleV1({
    image,
    objectIds: image.objects.map((object) => object.id),
  });
}

test('createKnowledgeCapsuleV1 names which input field or objectId failed', () => {
  const image = makeImage();
  assert.throws(
    () => createKnowledgeCapsuleV1(null),
    /Malformed V5 exchange capsule input\. Input must be an object/
  );
  assert.throws(
    () => createKnowledgeCapsuleV1({ image: null, objectIds: [] }),
    /Malformed V5 exchange capsule input\. image must be/
  );
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: 'bad' }),
    /Malformed V5 exchange capsule input\. objectIds must be an array/
  );
  assert.throws(
    () =>
      createKnowledgeCapsuleV1({
        image,
        objectIds: [image.objects[0].id, image.objects[0].id],
      }),
    /V5 exchange capsule object id is repeated\. objectIds\[1\]/
  );
  const missing = 'sha256-' + 'f'.repeat(64);
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: [missing] }),
    new RegExp(`V5 exchange capsule object is not in the image\\. ${missing}`)
  );
});

test('verifyKnowledgeCapsuleV1 names the offending field, index, and metadata path', () => {
  const image = makeImage();
  const capsule = makeCapsule(image);

  assert.throws(
    () => verifyKnowledgeCapsuleV1({ ...capsule, version: 2 }, image.stateRoot),
    /Malformed V5 exchange capsule\. version must be 1\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, kind: 'wrong-kind' },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule\. kind must be "exchange-capsule"\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1({ ...capsule, extraField: 1 }, image.stateRoot),
    /Malformed V5 exchange capsule fields\. capsule has unexpected field "extraField"\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, stateRoot: 'not-a-digest' },
        image.stateRoot
      ),
    /Invalid digest: not-a-digest\. stateRoot must be a sha256 digest\./
  );
  // Untrusted digest values containing newlines, ANSI codes, or huge payloads are sanitized.
  for (const hostile of [
    'bad\nforged-line',
    '\x1b[31mred\x1b[0m',
    'x'.repeat(50000),
  ]) {
    assert.throws(
      () =>
        verifyKnowledgeCapsuleV1(
          { ...capsule, stateRoot: hostile },
          image.stateRoot
        ),
      (err) => {
        assert.match(
          err.message,
          /Invalid digest: \(unprintable\)\. stateRoot must be a sha256 digest\./
        );
        assert.ok(!err.message.includes('\n'));
        assert.ok(!err.message.includes('\x1b'));
        assert.ok(err.message.length < 200);
        return true;
      }
    );
  }
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: { ...capsule.commit, sequence: 0 } },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule integer\. commit\.sequence must be at least 1\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, commit: { ...capsule.commit, actor: '' } },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule text\. commit\.actor must be a non-empty string\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          commit: {
            ...capsule.commit,
            parents: [image.stateRoot, image.stateRoot],
          },
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule commit parents\. commit\.parents\[1\] is duplicated\./
  );

  // Sparse object entry
  const sparseObjects = new Array(1);
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objects: sparseObjects },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule object\. objects\[0\] must not be a sparse hole\./
  );

  // Bad object kind & bad nested metadata value
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], kind: 'bogus' }],
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule object kind\. objects\[0\]\.kind must be/
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [
            {
              ...capsule.objects[0],
              meta: { nested: { score: 1.5 } },
            },
          ],
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule metadata\. objects\[0\]\.meta\.nested\.score must be a safe integer/
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [
            {
              ...capsule.objects[0],
              meta: { tags: [new Date()] },
            },
          ],
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule metadata\. objects\[0\]\.meta\.tags\[0\] must be a CBOR-compatible value\./
  );

  // State root mismatch distinguishes expectedStateRoot vs commit
  const otherDigest = 'sha256-' + '0'.repeat(64);
  assert.throws(
    () => verifyKnowledgeCapsuleV1(capsule, otherDigest),
    /V5 exchange capsule state root mismatch\. stateRoot does not match expectedStateRoot\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, stateRoot: otherDigest },
        otherDigest
      ),
    /V5 exchange capsule state root mismatch\. stateRoot does not match commit\./
  );
});

test('decodeKnowledgeCapsuleV1 names missing or malformed wire fields', () => {
  const image = makeImage();
  const wire = encodeKnowledgeCapsuleV1(makeCapsule(image));
  const raw = decodeCanonicalCbor(wire);

  const missingActor = {
    ...raw,
    commit: { ...raw.commit },
  };
  delete missingActor.commit.actor;
  assert.throws(
    () => decodeKnowledgeCapsuleV1(canonicalCbor(missingActor)),
    /Malformed V5 exchange capsule fields\. commit is missing "actor"\./
  );

  const badKind = { ...raw, kind: 'other' };
  assert.throws(
    () => decodeKnowledgeCapsuleV1(canonicalCbor(badKind)),
    /Malformed V5 exchange capsule kind\. kind must be "exchange-capsule"\./
  );

  const badObjBytes = {
    ...raw,
    objects: [{ ...raw.objects[0], bytes: 'not-bytes' }],
  };
  assert.throws(
    () => decodeKnowledgeCapsuleV1(canonicalCbor(badObjBytes)),
    /Malformed V5 exchange capsule object bytes\. objects\[0\]\.bytes must be a non-detached Uint8Array\./
  );
});

test('exchange capsule entrypoints fail closed on revoked proxies, throwing traps, and -0 array lengths', () => {
  const image = makeImage();
  const capsule = makeCapsule(image);
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });

  assert.throws(
    () => createKnowledgeCapsuleV1(revokedObj.proxy),
    /Malformed V5 exchange capsule input\. Input must be an object/
  );
  assert.throws(
    () => createKnowledgeCapsuleV1({ image: revokedObj.proxy, objectIds: [] }),
    /Malformed V5 exchange capsule input\. image must be/
  );
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: revokedArr.proxy }),
    /Malformed V5 exchange capsule input\. objectIds must be an array/
  );
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: negZeroArr }),
    /Malformed V5 exchange capsule input\. objectIds must be an array/
  );

  assert.throws(
    () => verifyKnowledgeCapsuleV1(revokedObj.proxy, image.stateRoot),
    /Malformed V5 exchange capsule\. Capsule must be a plain object\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objectIds: revokedArr.proxy },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule digest list\. objectIds must be an array\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objects: revokedArr.proxy },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule objects\. objects must be an array\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objects: negZeroArr },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule objects\. objects must be an array\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        { ...capsule, objects: [revokedObj.proxy] },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule object\. objects\[0\] must be a plain object\./
  );

  const throwingMeta = new Proxy(
    { a: 1 },
    {
      ownKeys() {
        throw new TypeError('meta-ownKeys-boom');
      },
    }
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], meta: throwingMeta }],
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule metadata\. objects\[0\]\.meta must be a CBOR-compatible value\./
  );
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [
            { ...capsule.objects[0], meta: { tags: revokedArr.proxy } },
          ],
        },
        image.stateRoot
      ),
    /Malformed V5 exchange capsule metadata\. objects\[0\]\.meta\.tags must be a CBOR-compatible value\./
  );
});
