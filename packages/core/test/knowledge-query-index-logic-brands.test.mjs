import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';

function makeIndexFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('query-index-logic'),
        meta: { source: 'doc.md' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const bytes = serializeKnowledgeQueryIndexV1(index);
  return { image, index, bytes };
}

test('deserializeKnowledgeQueryIndexV1 copies bytes via intrinsic TypedArray slots and rejects forged or detached buffers', () => {
  const { index, bytes } = makeIndexFixture();

  // Poisoned .buffer/.byteOffset/.byteLength getters and Symbol.iterator must be ignored.
  let getterOrIterCalls = 0;
  const spoofed = new Uint8Array(bytes);
  Object.defineProperties(spoofed, {
    buffer: {
      configurable: true,
      get() {
        getterOrIterCalls += 1;
        return new ArrayBuffer(0);
      },
    },
    byteOffset: {
      configurable: true,
      get() {
        getterOrIterCalls += 1;
        return 999;
      },
    },
    byteLength: {
      configurable: true,
      get() {
        getterOrIterCalls += 1;
        return 0;
      },
    },
    [Symbol.iterator]: {
      configurable: true,
      value() {
        getterOrIterCalls += 1;
        return [0, 0, 0][Symbol.iterator]();
      },
    },
  });
  const decoded = deserializeKnowledgeQueryIndexV1(spoofed);
  assert.equal(decoded.indexRoot, index.indexRoot);
  assert.equal(getterOrIterCalls, 0);

  // Cross-realm Uint8Array must be accepted cleanly.
  const crossRealm = vm.runInNewContext(
    `new Uint8Array([${Array.from(bytes).join(',')}])`
  );
  assert.equal(
    deserializeKnowledgeQueryIndexV1(crossRealm).indexRoot,
    index.indexRoot
  );

  // Forged Object.create(Uint8Array.prototype) has no TypedArray slot and must fail closed.
  assert.throws(
    () => deserializeKnowledgeQueryIndexV1(Object.create(Uint8Array.prototype)),
    /Malformed V5 query index bytes/
  );

  // Detached Uint8Array with spoofed live .buffer must fail closed.
  const backing = bytes.slice().buffer;
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });
  Object.defineProperty(detached, 'buffer', {
    configurable: true,
    get() {
      return bytes.slice().buffer;
    },
  });
  assert.throws(
    () => deserializeKnowledgeQueryIndexV1(detached),
    /Malformed V5 query index bytes/
  );
});

test('candidateObjectIdsForKnowledgeQueryIndexV1 reads postings, objectIds, and filter fields once and rejects exotic brands', () => {
  const { index } = makeIndexFixture();
  const realId = index.objectIds[0];

  // Posting entry getter must only be read once (blocks string-then-non-string TOCTOU).
  let postingReads = 0;
  const postingList = ['placeholder'];
  Object.defineProperty(postingList, 0, {
    enumerable: true,
    get() {
      postingReads += 1;
      return postingReads === 1 ? realId : 12345;
    },
  });
  const candidates = candidateObjectIdsForKnowledgeQueryIndexV1(
    {
      ...index,
      kindPostings: { chunk: postingList },
    },
    { kind: 'chunk', filters: [] }
  );
  assert.equal(postingReads, 1);
  assert.deepEqual([...candidates], [realId]);

  // Filter field getter must only be read once.
  let filterFieldReads = 0;
  const filter = { value: 'chunk' };
  Object.defineProperty(filter, 'field', {
    enumerable: true,
    get() {
      filterFieldReads += 1;
      return filterFieldReads === 1 ? 'kind' : 'meta.other';
    },
  });
  const filtered = candidateObjectIdsForKnowledgeQueryIndexV1(index, {
    kind: null,
    filters: [filter],
  });
  assert.equal(filterFieldReads, 1);
  assert.deepEqual([...filtered], [realId]);

  // Fallback objectIds[0] getter must only be read once.
  let objectIdReads = 0;
  const objIds = ['placeholder'];
  Object.defineProperty(objIds, 0, {
    enumerable: true,
    get() {
      objectIdReads += 1;
      return objectIdReads === 1 ? realId : null;
    },
  });
  const fallback = candidateObjectIdsForKnowledgeQueryIndexV1(
    { ...index, objectIds: objIds },
    { kind: null, filters: [] }
  );
  assert.equal(objectIdReads, 1);
  assert.deepEqual([...fallback], [realId]);

  // Prototype-stripped Map/Error, arguments, and own Symbol.toStringTag spoofing must fail closed.
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  Object.assign(strippedMap, index);
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.assign(strippedError, index);
  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, index);
  const taggedObj = Object.assign({ [Symbol.toStringTag]: 'Object' }, index);

  for (const bad of [strippedMap, strippedError, argsObj, taggedObj]) {
    assert.throws(
      () =>
        candidateObjectIdsForKnowledgeQueryIndexV1(bad, {
          kind: null,
          filters: [],
        }),
      /Malformed V5 query index candidate inputs/
    );
  }
});
