import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'query-index-brand-tamper',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta gamma'),
        meta: { source: 'doc.md', section: 'intro' },
      },
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('meta payload'),
        meta: { kind: 'info' },
      },
    ],
  });
}

test('V5 query index helpers reject forged binary prototypes and use intrinsic TypedArray byteOffset', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  const forgedU8 = Object.create(Uint8Array.prototype);
  const forgedAb = Object.create(ArrayBuffer.prototype);
  const forgedSab = Object.create(SharedArrayBuffer.prototype);
  assert.equal(forgedU8 instanceof Uint8Array, true);
  assert.equal(forgedAb instanceof ArrayBuffer, true);
  assert.equal(forgedSab instanceof SharedArrayBuffer, true);

  for (const forged of [forgedU8, forgedAb, forgedSab]) {
    assert.throws(
      () => createKnowledgeQueryIndexV5(forged),
      /Malformed or tampered/i
    );
    assert.throws(
      () => verifyKnowledgeQueryIndexV5(forged, baseline),
      /Malformed or tampered/i
    );
    assert.throws(
      () => queryIndexFromKnowledgeImageV5(forged),
      /Malformed or tampered/i
    );
  }

  // Out-of-slice override: backing buffer starts with valid image bytes,
  // but actual subview points to trailing garbage; spoofed byteOffset/byteLength must be ignored.
  const combined = new ArrayBuffer(image.bytes.byteLength + 16);
  new Uint8Array(combined, 0, image.bytes.byteLength).set(image.bytes);
  const garbageSlice = new Uint8Array(combined, image.bytes.byteLength, 16);
  garbageSlice.fill(0x5a);
  Object.defineProperty(garbageSlice, 'byteOffset', { value: 0 });
  Object.defineProperty(garbageSlice, 'byteLength', {
    value: image.bytes.byteLength,
  });
  assert.throws(
    () => createKnowledgeQueryIndexV5(garbageSlice),
    /Invalid V5 image|Malformed or tampered/i
  );

  // Genuine offset subview with hostile own getters on buffer/byteOffset/byteLength/length succeeds cleanly.
  const padded = new ArrayBuffer(image.bytes.byteLength + 8);
  const offsetView = new Uint8Array(padded, 4, image.bytes.byteLength);
  offsetView.set(image.bytes);
  let getterCalls = 0;
  for (const prop of ['buffer', 'byteOffset', 'byteLength', 'length']) {
    Object.defineProperty(offsetView, prop, {
      configurable: true,
      get() {
        getterCalls += 1;
        throw new Error(`hostile ${prop} getter`);
      },
    });
  }
  const idx = createKnowledgeQueryIndexV5(offsetView);
  assert.equal(getterCalls, 0);
  assert.equal(idx.indexRoot, baseline.indexRoot);
});

test('asImage rejects own undefined commitDigest/segments and missing own object/segment fields', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  // Own commitDigest === undefined and own segments === undefined must fail closed.
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, commitDigest: undefined }),
    /Malformed or tampered/i
  );
  assert.throws(
    () => queryIndexFromKnowledgeImageV5({ ...image, segments: undefined }),
    /Malformed or tampered/i
  );

  // Missing own bytes or meta on rawObjects[i] (including prototype-inherited) must fail closed.
  const objMissingBytes = {
    id: image.objects[0].id,
    kind: image.objects[0].kind,
    meta: image.objects[0].meta,
  };
  const objMissingMeta = {
    id: image.objects[0].id,
    kind: image.objects[0].kind,
    bytes: image.objects[0].bytes,
  };
  const objInheritedBytes = Object.assign(
    Object.create({ bytes: image.objects[0].bytes }),
    objMissingBytes
  );
  const objInheritedMeta = Object.assign(
    Object.create({ meta: image.objects[0].meta }),
    objMissingMeta
  );
  for (const badObj of [
    objMissingBytes,
    objMissingMeta,
    objInheritedBytes,
    objInheritedMeta,
  ]) {
    assert.throws(
      () =>
        verifyKnowledgeQueryIndexV5(
          { ...image, objects: [badObj, image.objects[1]] },
          baseline
        ),
      /Malformed or tampered/i
    );
  }

  // Missing own schema/flags/payloadLength on rawSegments[i] must fail closed.
  for (const field of ['schema', 'flags', 'payloadLength']) {
    const strippedSeg = { ...image.segments[0] };
    delete strippedSeg[field];
    assert.throws(
      () =>
        queryIndexFromKnowledgeImageV5({
          ...image,
          segments: [strippedSeg, ...image.segments.slice(1)],
        }),
      /Malformed or tampered/i
    );

    const inheritedSeg = Object.assign(
      Object.create({ [field]: image.segments[0][field] }),
      strippedSeg
    );
    assert.throws(
      () =>
        queryIndexFromKnowledgeImageV5({
          ...image,
          segments: [inheritedSeg, ...image.segments.slice(1)],
        }),
      /Malformed or tampered/i
    );
  }
});

test('asImage validates own activeSuperblock, commit, and events when present and rejects mid-loop array length mutations', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  // Minimal object omitting optional activeSuperblock/commit/events remains valid.
  const minimal = {
    bytes: image.bytes,
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
    objects: image.objects,
    segments: image.segments,
  };
  assert.equal(
    createKnowledgeQueryIndexV5(minimal).indexRoot,
    baseline.indexRoot
  );

  // Tampered activeSuperblock (wrong slot or own undefined).
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        ...image,
        activeSuperblock: image.activeSuperblock === 'A' ? 'B' : 'A',
      }),
    /Malformed or tampered/i
  );
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({ ...image, activeSuperblock: undefined }),
    /Malformed or tampered/i
  );

  // Tampered commit (mutated actor, own undefined, inherited prototype).
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        ...image,
        commit: { ...image.commit, actor: 'forged-actor' },
      }),
    /Malformed or tampered/i
  );
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, commit: undefined }),
    /Malformed or tampered/i
  );
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        ...image,
        commit: Object.create(image.commit),
      }),
    /Malformed or tampered/i
  );

  // Tampered events (mutated actor, empty array, own undefined).
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        ...image,
        events: image.events.map((ev, i) =>
          i === 0 ? { ...ev, actor: 'forged-actor' } : ev
        ),
      }),
    /Malformed or tampered/i
  );
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, events: [] }),
    /Malformed or tampered/i
  );
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, events: undefined }),
    /Malformed or tampered/i
  );

  // Mutating rawObjects.length during loop must fail closed.
  const mutatingObjects = [...image.objects];
  const lastObjIdx = mutatingObjects.length - 1;
  const lastObj = mutatingObjects[lastObjIdx];
  Object.defineProperty(mutatingObjects, lastObjIdx, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingObjects.push(lastObj);
      return lastObj;
    },
  });
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, objects: mutatingObjects }),
    /Malformed or tampered/i
  );

  // Mutating rawSegments.length during loop must fail closed.
  const mutatingSegments = [...image.segments];
  const lastSegIdx = mutatingSegments.length - 1;
  const lastSeg = mutatingSegments[lastSegIdx];
  Object.defineProperty(mutatingSegments, lastSegIdx, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingSegments.push(lastSeg);
      return lastSeg;
    },
  });
  assert.throws(
    () =>
      queryIndexFromKnowledgeImageV5({ ...image, segments: mutatingSegments }),
    /Malformed or tampered/i
  );
});
