import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

test('V5 query index helpers remount bytes and reject tampered, prototype-only, or binary-aliased images', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta gamma'),
        meta: { source: 'doc.md' },
      },
    ],
  });

  const validIndex = createKnowledgeQueryIndexV5(image);
  verifyKnowledgeQueryIndexV5(image, validIndex);
  verifyKnowledgeQueryIndexV5(image.bytes, validIndex);

  // Tampered in-memory objects must not forge an index claiming the original stateRoot.
  const tamperedObjects = { ...image, objects: [] };
  assert.throws(
    () => createKnowledgeQueryIndexV5(tamperedObjects),
    /tampered|malformed/i
  );
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(tamperedObjects, validIndex),
    /tampered|malformed/i
  );

  // Tampered segments must not silently hide an embedded index.
  const tamperedSegments = { ...image, segments: [] };
  assert.throws(
    () => queryIndexFromKnowledgeImageV5(tamperedSegments),
    /tampered|malformed/i
  );

  // Prototype-only or bytes-less fake images must fail closed.
  assert.throws(
    () => createKnowledgeQueryIndexV5({ stateRoot: image.stateRoot, objects: [] }),
    /tampered|malformed/i
  );
  assert.throws(
    () => createKnowledgeQueryIndexV5(Object.create(image)),
    /tampered|malformed/i
  );

  // Raw Uint8Array with extra properties must still mount as binary bytes.
  const decoratedBytes = Object.assign(image.bytes.slice(), {
    stateRoot: 'fake',
    objects: 'fake',
  });
  const fromDecorated = createKnowledgeQueryIndexV5(decoratedBytes);
  assert.equal(fromDecorated.indexRoot, validIndex.indexRoot);
});
