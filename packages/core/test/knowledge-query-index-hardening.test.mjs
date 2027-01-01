import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

function makeImageWithCaseCollidingMeta() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('owner metadata'),
        meta: { Owner: 'Team A', owner: 'Team A' },
      },
    ],
  });
}

test('createKnowledgeQueryIndexV5 deduplicates postings for case-colliding metadata keys', () => {
  const image = makeImageWithCaseCollidingMeta();
  const index = createKnowledgeQueryIndexV5(image);
  assert.doesNotThrow(() => verifyKnowledgeQueryIndexV5(image, index));
  const serialized = serializeKnowledgeQueryIndexV1(index);
  const decoded = deserializeKnowledgeQueryIndexV1(serialized);
  assert.deepEqual(decoded.indexRoot, index.indexRoot);
  assert.doesNotThrow(() => verifyKnowledgeQueryIndexV5(image, decoded));
});

test('verifyKnowledgeQueryIndexV5 and serializeKnowledgeQueryIndexV1 reject non-plain postings, inherited indexes, sparse prototype arrays, and getter TOCTOU', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('query index hardening'),
        meta: { tag: 'alpha' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);

  // Uint8Array / Date / Map as postings must fail closed instead of producing corrupt CBOR.
  for (const badPostings of [new Uint8Array(0), new Date(), new Map()]) {
    assert.throws(
      () => serializeKnowledgeQueryIndexV1({ ...index, kindPostings: badPostings }),
      /kind postings are malformed/i
    );
    assert.throws(
      () => verifyKnowledgeQueryIndexV5(image, { ...index, fieldPostings: badPostings }),
      /field postings are malformed/i
    );
  }

  // Prototype-inherited index must fail closed.
  assert.throws(() => verifyKnowledgeQueryIndexV5(image, Object.create(index)), /Malformed V5 query index/i);
  assert.throws(() => serializeKnowledgeQueryIndexV1(Object.create(index)), /Malformed V5 query index/i);

  // Sparse array with inherited element via Object.setPrototypeOf must fail closed.
  const sparseWithProto = new Array(1);
  Object.setPrototypeOf(sparseWithProto, Object.assign(Object.create(Array.prototype), { 0: index.objectIds[0] }));
  assert.throws(
    () => serializeKnowledgeQueryIndexV1({ ...index, objectIds: sparseWithProto }),
    /not strictly sorted/i
  );

  // Getter TOCTOU on objectIds must read once and never emit tampered CBOR.
  let reads = 0;
  const toctouIndex = { ...index };
  Object.defineProperty(toctouIndex, 'objectIds', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? index.objectIds : ['not-a-digest'];
    },
  });
  const encoded = serializeKnowledgeQueryIndexV1(toctouIndex);
  assert.equal(reads, 1);
  assert.deepEqual(deserializeKnowledgeQueryIndexV1(encoded).objectIds, index.objectIds);
});

test('deserializeKnowledgeQueryIndexV1 rejects smuggled CBOR keys and non-Uint8Array or detached bytes', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('deserialize hardening'),
        meta: {},
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const smuggled = canonicalCbor({
    version: index.version,
    stateRoot: index.stateRoot,
    objectIds: index.objectIds,
    kindPostings: index.kindPostings,
    fieldPostings: index.fieldPostings,
    indexRoot: index.indexRoot,
    smuggled: 'evil-payload',
  });
  assert.throws(() => deserializeKnowledgeQueryIndexV1(smuggled), /unexpected fields/i);

  for (const badBytes of [null, undefined, 123, 'abc', {}]) {
    assert.throws(() => deserializeKnowledgeQueryIndexV1(badBytes), /Malformed V5 query index bytes/i);
  }
  const buf = new ArrayBuffer(8);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(() => deserializeKnowledgeQueryIndexV1(detached), /Malformed V5 query index bytes/i);
});

test('candidateObjectIdsForKnowledgeQueryIndexV1 rejects malformed plan.kind, non-array postings, and malformed filters', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('candidate hardening'),
        meta: {},
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);

  assert.throws(
    () =>
      candidateObjectIdsForKnowledgeQueryIndexV1(index, {
        version: 1,
        source: 'knowledge-image-v5',
        kind: undefined,
        filters: [],
        search: null,
        limit: 5,
      }),
    /Malformed V5 query plan/i
  );

  assert.throws(
    () =>
      candidateObjectIdsForKnowledgeQueryIndexV1(
        { ...index, kindPostings: { chunk: 'abc' } },
        {
          version: 1,
          source: 'knowledge-image-v5',
          kind: 'chunk',
          filters: [],
          search: null,
          limit: 5,
        }
      ),
    /postings are malformed/i
  );

  assert.throws(
    () =>
      candidateObjectIdsForKnowledgeQueryIndexV1(index, {
        version: 1,
        source: 'knowledge-image-v5',
        kind: null,
        filters: [null],
        search: null,
        limit: 5,
      }),
    /filter/i
  );
});
