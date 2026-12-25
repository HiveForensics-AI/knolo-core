import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { canonicalCbor, digestDomain } from '../dist/knowledge_image_v5.js';
import {
  createBoundedExcerpt,
  parseExcerpt,
  verifyBoundedExcerpt,
} from '../dist/composition/excerpt.js';

function makeImage(text = 'excerpt snapshot test') {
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

test('parseExcerpt and verifyBoundedExcerpt reject prototype-inherited excerpt, parent, and object fields', () => {
  const image = makeImage();
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  const inheritedExcerpt = Object.create(
    Object.assign(Object.create(null), excerpt)
  );
  assert.throws(
    () => parseExcerpt(inheritedExcerpt),
    (err) =>
      err.name === 'CompositionError' && err.code === 'COMPOSITION_UNSUPPORTED'
  );
  const excerptVerdict = verifyBoundedExcerpt(inheritedExcerpt, {
    imageBytes: image.bytes,
  });
  assert.equal(excerptVerdict.ok, false);
  assert.equal(excerptVerdict.code, 'COMPOSITION_UNSUPPORTED');

  const inheritedParent = Object.create(
    Object.assign(Object.create(null), excerpt.parent)
  );
  assert.throws(
    () => parseExcerpt({ ...excerpt, parent: inheritedParent }),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );

  const inheritedObject = Object.create(
    Object.assign(Object.create(null), excerpt.objects[0])
  );
  assert.throws(
    () => parseExcerpt({ ...excerpt, objects: [inheritedObject] }),
    (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
  );
});

test('parseExcerpt and verifyBoundedExcerpt snapshot getter fields once and cannot yield a zero-object or invalid excerpt', () => {
  const image = makeImage();
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  const emptyRoot = digestDomain(
    'composition-excerpt',
    canonicalCbor({
      version: 1,
      format: 'composition-excerpt-1',
      parent: excerpt.parent,
      inclusion: 'included',
      objects: [],
    })
  );

  let objectReads = 0;
  const toctouObjects = {
    format: excerpt.format,
    version: excerpt.version,
    excerptRoot: emptyRoot,
    parent: excerpt.parent,
    inclusion: 'included',
  };
  Object.defineProperty(toctouObjects, 'objects', {
    enumerable: true,
    get() {
      objectReads += 1;
      return objectReads === 1 ? excerpt.objects : [];
    },
  });

  const parsedObjects = parseExcerpt(toctouObjects);
  assert.equal(parsedObjects.objects.length, 1);

  objectReads = 0;
  const verifiedToctou = verifyBoundedExcerpt(toctouObjects, {
    imageBytes: image.bytes,
  });
  assert.equal(verifiedToctou.ok, false);
  assert.equal(verifiedToctou.code, 'EXCERPT_INCLUSION_MISMATCH');

  let inclusionReads = 0;
  const toctouInclusion = { ...excerpt };
  Object.defineProperty(toctouInclusion, 'inclusion', {
    enumerable: true,
    get() {
      inclusionReads += 1;
      return inclusionReads === 1 ? 'included' : 'forged-inclusion';
    },
  });
  assert.equal(parseExcerpt(toctouInclusion).inclusion, 'included');
  assert.equal(inclusionReads, 1);

  let kindReads = 0;
  const toctouObjectEntry = { id: excerpt.objects[0].id };
  Object.defineProperty(toctouObjectEntry, 'kind', {
    enumerable: true,
    get() {
      kindReads += 1;
      return kindReads === 1 ? 'chunk' : 'invalid-kind';
    },
  });
  const parsedEntry = parseExcerpt({
    ...excerpt,
    objects: [toctouObjectEntry],
  });
  assert.equal(parsedEntry.objects[0].kind, 'chunk');
  assert.equal(kindReads, 1);

  let parentReads = 0;
  const toctouParent = { ...excerpt };
  Object.defineProperty(toctouParent, 'parent', {
    enumerable: true,
    get() {
      parentReads += 1;
      return parentReads === 1 ? excerpt.parent : { unexpected: true };
    },
  });
  const parsedParent = parseExcerpt(toctouParent);
  assert.deepEqual(parsedParent.parent, excerpt.parent);
  assert.equal(parentReads, 1);
});
