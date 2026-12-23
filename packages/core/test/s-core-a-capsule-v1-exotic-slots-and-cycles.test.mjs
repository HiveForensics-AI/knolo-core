import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  encodeKnowledgeCapsuleV1,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'capsule-hardening',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('alpha'),
        meta: { count: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('beta'),
        meta: { count: 2 },
      },
    ],
  });
}

test('knowledge_capsule_v1 rejects exotic built-ins, cyclic metadata, sparse/mutating arrays, and single-reads createKnowledgeCapsuleV1 input', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  // Single-read input.objectIds & input.image in createKnowledgeCapsuleV1
  let idsReads = 0;
  let imageReads = 0;
  const fromGetters = createKnowledgeCapsuleV1({
    get image() {
      imageReads += 1;
      return imageReads === 1 ? image : null;
    },
    get objectIds() {
      idsReads += 1;
      return idsReads === 1 ? [image.objects[0].id] : [];
    },
  });
  assert.equal(idsReads, 1);
  assert.equal(imageReads, 1);
  assert.equal(fromGetters.objects.length, 1);

  // Sparse objectIds in createKnowledgeCapsuleV1 rejected
  const sparseIds = [image.objects[0].id, ,];
  assert.throws(
    () => createKnowledgeCapsuleV1({ image, objectIds: sparseIds }),
    /Malformed V5 exchange capsule input/i,
  );

  // Prototype-stripped / tag-spoofed Errors, arguments, WeakRef rejected (#2041)
  const strippedError = Object.assign(new Error('x'), capsule);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), capsule);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign((function () { return arguments; })(), capsule);
  const weakRefObj = Object.assign(new WeakRef({}), capsule);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(
      () => verifyKnowledgeCapsuleV1(exotic, image.stateRoot),
      /Malformed V5 exchange capsule/i,
    );
    assert.throws(
      () => encodeKnowledgeCapsuleV1(exotic),
      /Malformed V5 exchange capsule/i,
    );
  }

  // Circular metadata rejected cleanly
  const cyclicMeta = { count: 1 };
  cyclicMeta.self = cyclicMeta;
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], meta: cyclicMeta }],
        },
        image.stateRoot,
      ),
    /Malformed V5 exchange capsule metadata/i,
  );

  // Mid-loop objects.length mutation rejected
  const mutObjs = [capsule.objects[0], capsule.objects[0]];
  Object.defineProperty(mutObjs, 0, {
    enumerable: true,
    get() {
      mutObjs.length = 1;
      return capsule.objects[0];
    },
  });
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1({ ...capsule, objects: mutObjs }, image.stateRoot),
    /Malformed V5 exchange capsule object/i,
  );
});

test('knowledge_capsule_v1 copies bytes via intrinsic TypedArray slots, accepts cross-realm Uint8Array, and rejects zero-length detached buffers', () => {
  const image = makeImage();
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });

  // Shadowed Symbol.iterator and buffer/byteOffset/byteLength ignored via intrinsic slots
  const origBytes = capsule.objects[0].bytes;
  const padded = new Uint8Array(origBytes.length + 4);
  padded.set(origBytes, 2);
  const sub = padded.subarray(2, 2 + origBytes.length);
  Object.defineProperty(sub, Symbol.iterator, {
    value() {
      throw new Error('iterator must not be invoked');
    },
    configurable: true,
  });
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });

  const verified = verifyKnowledgeCapsuleV1(
    {
      ...capsule,
      objects: [{ ...capsule.objects[0], bytes: sub }],
    },
    image.stateRoot,
  );
  assert.deepEqual([...verified.objects[0].bytes], [...origBytes]);

  // Cross-realm Uint8Array accepted
  const crossBytes = vm.runInNewContext(`new Uint8Array(${JSON.stringify([...origBytes])})`);
  const crossVerified = verifyKnowledgeCapsuleV1(
    {
      ...capsule,
      objects: [{ ...capsule.objects[0], bytes: crossBytes }],
    },
    image.stateRoot,
  );
  assert.deepEqual([...crossVerified.objects[0].bytes], [...origBytes]);

  // Zero-length detached ArrayBuffer rejected cleanly (Node 20 & 22 safe)
  const zeroAb = new ArrayBuffer(0);
  const detachedZero = new Uint8Array(zeroAb);
  structuredClone(zeroAb, { transfer: [zeroAb] });
  assert.throws(
    () =>
      verifyKnowledgeCapsuleV1(
        {
          ...capsule,
          objects: [{ ...capsule.objects[0], bytes: detachedZero }],
        },
        image.stateRoot,
      ),
    /object bytes/i,
  );
});
