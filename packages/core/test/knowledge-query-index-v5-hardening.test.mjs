import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'query-index-hardening',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta gamma'),
        meta: { source: 'doc.md', section: 'intro' },
      },
    ],
  });
}

test('V5 query index helpers accept cross-realm and SharedArrayBuffer binary inputs and reject detached buffers', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  const crossU8 = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length + 4); const v = new Uint8Array(b, 2, src.length); v.set(src); return v; }'
  )(image.bytes);
  assert.equal(crossU8 instanceof Uint8Array, false);
  assert.equal(createKnowledgeQueryIndexV5(crossU8).indexRoot, baseline.indexRoot);

  const crossAb = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length); new Uint8Array(b).set(src); return b; }'
  )(image.bytes);
  assert.equal(crossAb instanceof ArrayBuffer, false);
  assert.equal(createKnowledgeQueryIndexV5(crossAb).indexRoot, baseline.indexRoot);

  const sab = new SharedArrayBuffer(image.bytes.length);
  const sharedView = new Uint8Array(sab);
  sharedView.set(image.bytes);
  assert.equal(
    createKnowledgeQueryIndexV5(sharedView).indexRoot,
    baseline.indexRoot
  );
  assert.equal(createKnowledgeQueryIndexV5(sab).indexRoot, baseline.indexRoot);

  const detachedU8 = new Uint8Array(image.bytes);
  structuredClone(detachedU8.buffer, { transfer: [detachedU8.buffer] });
  assert.throws(
    () => createKnowledgeQueryIndexV5(detachedU8),
    /tampered|malformed/i
  );

  const detachedAb = new ArrayBuffer(image.bytes.length);
  new Uint8Array(detachedAb).set(image.bytes);
  structuredClone(detachedAb, { transfer: [detachedAb] });
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(detachedAb, baseline),
    /tampered|malformed/i
  );
});

test('V5 query index helpers read input.bytes/objects/segments once to block OOM and getter TOCTOU', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  let bytesReads = 0;
  let objectsReads = 0;
  let segmentsReads = 0;
  const guarded = {
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
  };
  Object.defineProperty(guarded, 'bytes', {
    enumerable: true,
    get() {
      bytesReads += 1;
      // Second read tries to inject 1e9 OOM numeric value.
      return bytesReads === 1 ? image.bytes : 1e9;
    },
  });
  Object.defineProperty(guarded, 'objects', {
    enumerable: true,
    get() {
      objectsReads += 1;
      return objectsReads === 1 ? image.objects : [];
    },
  });
  Object.defineProperty(guarded, 'segments', {
    enumerable: true,
    get() {
      segmentsReads += 1;
      return segmentsReads === 1 ? image.segments : [];
    },
  });

  const idx = createKnowledgeQueryIndexV5(guarded);
  assert.equal(idx.indexRoot, baseline.indexRoot);
  assert.equal(bytesReads, 1);
  assert.equal(objectsReads, 1);
  assert.equal(segmentsReads, 1);
});

test('V5 query index helpers reject tampered object bytes/meta, segment metadata, commitDigest, inherited fields, and sparse arrays', () => {
  const image = makeImage();
  const baseline = createKnowledgeQueryIndexV5(image);

  // Tampered object bytes while keeping id/kind intact.
  const tamperedObjBytes = {
    ...image,
    objects: image.objects.map((o, i) =>
      i === 0 ? { ...o, bytes: new TextEncoder().encode('tampered content') } : o
    ),
  };
  assert.throws(
    () => createKnowledgeQueryIndexV5(tamperedObjBytes),
    /tampered|malformed/i
  );

  // Tampered object meta while keeping id/kind/bytes intact.
  const tamperedObjMeta = {
    ...image,
    objects: image.objects.map((o, i) =>
      i === 0 ? { ...o, meta: { source: 'evil.md' } } : o
    ),
  };
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(tamperedObjMeta, baseline),
    /tampered|malformed/i
  );

  // Inherited object id/kind must fail closed.
  const inheritedObj = {
    ...image,
    objects: image.objects.map((o, i) => (i === 0 ? Object.create(o) : o)),
  };
  assert.throws(
    () => createKnowledgeQueryIndexV5(inheritedObj),
    /tampered|malformed/i
  );

  // Tampered commitDigest must fail closed.
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        ...image,
        commitDigest: `sha256-${'0'.repeat(64)}`,
      }),
    /tampered|malformed/i
  );

  // Tampered segment schema/flags/payloadLength and inherited segment fields must fail closed.
  for (const field of ['schema', 'flags', 'payloadLength']) {
    const tamperedSeg = {
      ...image,
      segments: image.segments.map((s, i) =>
        i === 0 ? { ...s, [field]: s[field] + 1 } : s
      ),
    };
    assert.throws(
      () => queryIndexFromKnowledgeImageV5(tamperedSeg),
      /tampered|malformed/i
    );
  }
  const inheritedSeg = {
    ...image,
    segments: image.segments.map((s, i) => (i === 0 ? Object.create(s) : s)),
  };
  assert.throws(
    () => queryIndexFromKnowledgeImageV5(inheritedSeg),
    /tampered|malformed/i
  );

  // Sparse objects array must fail closed.
  const sparseObjects = new Array(image.objects.length);
  assert.throws(
    () => createKnowledgeQueryIndexV5({ ...image, objects: sparseObjects }),
    /tampered|malformed/i
  );
});
