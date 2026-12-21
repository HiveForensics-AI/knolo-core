import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

test('V5 exchange capsule accepts cross-realm Uint8Array and copies via internal slots without invoking Symbol.iterator', () => {
  const image = createKnowledgeImageV5({
    actor: 'capsule-slot-test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello capsule slots'),
        meta: { tag: Uint8Array.from([1, 2, 3]) },
      },
    ],
  });
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  // Cross-realm Uint8Array in wire bytes, object.bytes, and metadata must work cleanly.
  const encoded = encodeKnowledgeCapsuleV1(capsule);
  const crossWire = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(encoded),
  });
  assert.equal(crossWire instanceof Uint8Array, false);
  const decoded = decodeKnowledgeCapsuleV1(crossWire);
  assert.equal(decoded.stateRoot, image.stateRoot);

  const crossObjBytes = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(capsule.objects[0].bytes),
  });
  const crossMetaBytes = vm.runInNewContext('Uint8Array.from(src)', {
    src: [1, 2, 3],
  });
  const verifiedCross = verifyKnowledgeCapsuleV1(
    {
      ...capsule,
      objects: [
        {
          ...capsule.objects[0],
          bytes: crossObjBytes,
          meta: { tag: crossMetaBytes },
        },
      ],
    },
    image.stateRoot
  );
  assert.deepEqual(verifiedCross.objects[0].bytes, capsule.objects[0].bytes);

  // Shadowed buffer/byteLength/Symbol.iterator on object.bytes and meta bytes must not break or hijack copying.
  const shadowedObj = new Uint8Array(capsule.objects[0].bytes);
  const shadowedMeta = Uint8Array.from([1, 2, 3]);
  let iterCalls = 0;
  for (const buf of [shadowedObj, shadowedMeta]) {
    Object.defineProperty(buf, 'buffer', {
      get() {
        return new ArrayBuffer(0);
      },
    });
    Object.defineProperty(buf, 'byteLength', {
      get() {
        return 0;
      },
    });
    Object.defineProperty(buf, Symbol.iterator, {
      value() {
        iterCalls += 1;
        throw new Error('custom iterator should not be called');
      },
    });
  }
  const verifiedShadowed = verifyKnowledgeCapsuleV1(
    {
      ...capsule,
      objects: [
        {
          ...capsule.objects[0],
          bytes: shadowedObj,
          meta: { tag: shadowedMeta },
        },
      ],
    },
    image.stateRoot
  );
  assert.equal(iterCalls, 0);
  assert.deepEqual(verifiedShadowed.objects[0].bytes, capsule.objects[0].bytes);

  // Non-binary / forged / detached inputs to decodeKnowledgeCapsuleV1 must fail closed.
  assert.throws(
    () => decodeKnowledgeCapsuleV1(Object.create(Uint8Array.prototype)),
    /capsule bytes/i
  );
  const ab = encoded.buffer.slice(0);
  const detachedWire = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => decodeKnowledgeCapsuleV1(detachedWire), /capsule bytes/i);
});
