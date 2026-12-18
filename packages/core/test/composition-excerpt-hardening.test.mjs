import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createBoundedExcerpt,
  parseExcerpt,
  verifyBoundedExcerpt,
} from '../dist/composition/excerpt.js';

function makeImage(text = 'excerpt body') {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { source: 'doc.md' },
      },
    ],
  });
}

test('verifyBoundedExcerpt remounts options.image from canonical bytes and rejects forged or tampered in-memory images', () => {
  const imageA = makeImage('image A');
  const imageB = makeImage('image B');
  const { excerpt } = createBoundedExcerpt({
    image: imageA,
    objectIds: [imageA.objects[0].id],
  });

  // Valid mounted image and valid imageBytes succeed.
  assert.equal(verifyBoundedExcerpt(excerpt, { image: imageA }).ok, true);
  assert.equal(
    verifyBoundedExcerpt(excerpt, { imageBytes: imageA.bytes }).ok,
    true
  );

  // Forged in-memory image without bytes previously passed verifyBoundedExcerpt!
  const forgedNoBytes = {
    stateRoot: excerpt.parent.stateRoot,
    commit: { objectRoot: excerpt.parent.objectRoot },
    commitDigest: excerpt.parent.commitDigest,
    objects: excerpt.objects,
  };
  const forgedRes = verifyBoundedExcerpt(excerpt, { image: forgedNoBytes });
  assert.equal(forgedRes.ok, false);
  assert.equal(forgedRes.code, 'EXCERPT_INVALID');

  // Tampered image combining imageB bytes with imageA's roots must fail closed.
  const tamperedObj = {
    ...imageB,
    stateRoot: imageA.stateRoot,
    commit: imageA.commit,
    commitDigest: imageA.commitDigest,
    objects: imageA.objects,
  };
  const tamperedRes = verifyBoundedExcerpt(excerpt, { image: tamperedObj });
  assert.equal(tamperedRes.ok, false);
  assert.equal(tamperedRes.code, 'EXCERPT_INVALID');

  // Providing mismatched image and imageBytes must fail closed.
  const mismatchRes = verifyBoundedExcerpt(excerpt, {
    image: imageA,
    imageBytes: imageB.bytes,
  });
  assert.equal(mismatchRes.ok, false);
  assert.equal(mismatchRes.code, 'EXCERPT_INCLUSION_MISMATCH');

  // Non-object options or falsy invalid imageBytes must fail closed instead of bypassing parent checks.
  assert.equal(verifyBoundedExcerpt(excerpt, null).ok, false);
  assert.equal(
    verifyBoundedExcerpt(excerpt, { imageBytes: '' }).ok,
    false
  );
  assert.equal(
    verifyBoundedExcerpt(excerpt, Object.create({ image: imageA })).ok,
    false
  );
});

test('parseExcerpt and createBoundedExcerpt reject sparse arrays and malformed inputs cleanly with CompositionError', () => {
  const image = makeImage('sparse test');
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  // Sparse excerpt.objects previously crashed with raw TypeError instead of CompositionError.
  const sparseObjects = new Array(2);
  sparseObjects[0] = excerpt.objects[0];
  assert.throws(
    () => parseExcerpt({ ...excerpt, objects: sparseObjects }),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );

  // Malformed createBoundedExcerpt inputs and sparse objectIds throw CompositionError.
  assert.throws(
    () => createBoundedExcerpt(null),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );
  const sparseIds = new Array(2);
  sparseIds[0] = image.objects[0].id;
  assert.throws(
    () => createBoundedExcerpt({ image, objectIds: sparseIds }),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );
  assert.throws(
    () =>
      createBoundedExcerpt(
        Object.create({ image, objectIds: [image.objects[0].id] })
      ),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );
});
